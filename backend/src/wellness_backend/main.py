from __future__ import annotations

import logging
import os
import re
import tempfile
import time
from collections.abc import Iterator
from contextlib import asynccontextmanager, contextmanager
from pathlib import Path
from threading import Lock
from typing import Any
from uuid import UUID, uuid4

from fastapi import (
    BackgroundTasks,
    Depends,
    FastAPI,
    File,
    Form,
    Header,
    HTTPException,
    Query,
    Request,
    UploadFile,
)
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from starlette.concurrency import run_in_threadpool

from . import __version__
from .answer_pool import FAILED_NOTICE, AnswerCapacityError, AnswerPool
from .answering import generate_answer, plan_retrieval, validate_answer_citations
from .auth import SESSION_SECONDS, AccountStore
from .chat_images import MAX_IMAGES, ChatImageStore, ImageProcessingBusy
from .chat_images import MAX_UPLOAD_BYTES as MAX_CHAT_IMAGE_BYTES
from .config import ConfigurationError, Settings, load_settings
from .contracts import (
    ConsultationRequest,
    ConsultationResponse,
    ExpertListResponse,
    Locale,
)
from .conversations import ConversationStore, question_with_quote
from .experts import EXPERTS, build_placeholder_reply, expert_catalog
from .herb_garden import install as install_herb_garden
from .learning_proxy import learning_router
from .library import (
    DEFAULT_EXPERT_LIBRARIES,
    MAX_UPLOAD_BYTES,
    KnowledgeBase,
    Library,
    document_path,
)
from .management import register_management
from .profile import MAX_AVATAR_BYTES, normalize_avatar
from .profile_updates import ProfileUpdates
from .providers import OpenAICompatibleProvider, ProviderError
from .rag import QdrantKnowledgeStore, SearchResult, document_text
from .safety import emergency_notice, safety_level
from .schemas import (
    BirthDateInput,
    ChatRequest,
    CreateKnowledgeBase,
    Credentials,
    GenderUpdate,
    HealthMemoryUpdate,
    PrivacyConsent,
    ProfileUpdate,
    TranslationRequest,
    WeChatCode,
)
from .skills import SkillDefinition, build_skill_registry
from .translation import (
    TranslationJobs,
    Translator,
    source_fingerprint,
    translate_texts,
)
from .wechat import WeChatLoginError, WeChatMiniLogin
from .yunqi import birth_profile, current_yunqi

logger = logging.getLogger(__name__)


def _source_payload(result: SearchResult, kind: str) -> dict[str, Any]:
    excerpt = result.text.replace("\n", " ").strip()
    if len(excerpt) > 280:
        excerpt = f"{excerpt[:277]}…"
    return {
        "id": result.id,
        "kind": kind,
        "source": result.source,
        "title": result.title,
        "section": result.section,
        "score": round(result.score, 4),
        "excerpt": excerpt,
        "knowledgeBaseId": result.knowledge_base_id,
    }


def _safe_http_error(
    error: Exception, fallback: str, *, stage: str = "external"
) -> HTTPException:
    if isinstance(error, HTTPException):
        return error
    if isinstance(error, ValueError):
        return HTTPException(
            status_code=400, detail="Invalid or unreadable document input."
        )
    if isinstance(error, ProviderError):
        logger.warning(
            "Provider unavailable: stage=%s code=%s cause=%s status=%s",
            stage,
            error.code,
            type(error.__cause__ or error).__name__,
            error.status_code,
        )
        return HTTPException(status_code=503, detail=str(error))
    if isinstance(error, ConfigurationError):
        return HTTPException(status_code=503, detail=str(error))
    logger.error("External service failure: %s", type(error).__name__)
    return HTTPException(status_code=503, detail=fallback)


def create_app(
    settings: Settings | None = None,
    *,
    provider: OpenAICompatibleProvider | None = None,
    store: QdrantKnowledgeStore | None = None,
    skills: dict[str, SkillDefinition] | None = None,
    translator: Translator = translate_texts,
    wechat_login: WeChatMiniLogin | None = None,
) -> FastAPI:
    settings = settings or load_settings()
    provider = provider or OpenAICompatibleProvider(settings)
    store = store or QdrantKnowledgeStore(settings, provider)
    accounts = AccountStore(settings.project_root / "data" / "auth.sqlite3")
    wechat_login = wechat_login or WeChatMiniLogin(settings)
    conversations = ConversationStore(accounts.path)
    chat_images = ChatImageStore(accounts.path)
    translations = TranslationJobs(translator)
    answer_pool = AnswerPool(
        settings.max_answer_tasks,
        settings.max_pending_answer_tasks,
        settings.answer_queue_timeout_seconds,
    )
    profile_updates = ProfileUpdates(
        accounts,
        provider,
        settings.max_pending_answer_tasks,
        settings.answer_queue_timeout_seconds,
    )
    failed_logins: dict[str, list[float]] = {}
    library = Library(settings.project_root / "data" / "knowledge_bases")
    library.ensure_expert_defaults()
    mutation_lock = Lock()
    sync_jobs: dict[str, dict[str, Any]] = {}
    active_sync_id: str | None = None

    @contextmanager
    def mutation():
        if not mutation_lock.acquire(blocking=False):
            raise HTTPException(
                status_code=409, detail="知识库正在处理中，请稍后重试。"
            )
        try:
            yield
        finally:
            mutation_lock.release()

    skills = build_skill_registry() if skills is None else skills

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        await run_in_threadpool(conversations.recover)
        await run_in_threadpool(chat_images.expire)
        await run_in_threadpool(accounts.recover_health_updates)
        try:
            yield
        finally:
            await translations.close()
            await run_in_threadpool(answer_pool.close)
            await run_in_threadpool(profile_updates.close)
            close = getattr(provider, "close", None)
            if close:
                close()
            store.client.close()

    app = FastAPI(title="Wellness Backend API", version=__version__, lifespan=lifespan)
    app.include_router(learning_router)
    app.state.accounts = accounts
    app.state.conversations = conversations
    app.state.chat_images = chat_images
    app.state.translations = translations
    app.state.store = store
    app.state.answer_pool = answer_pool
    app.state.profile_updates = profile_updates
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.allowed_origins),
        allow_credentials=False,
        allow_methods=["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=[
            "Content-Type",
            "Authorization",
            "Range",
            "If-Range",
            "If-None-Match",
            "If-Modified-Since",
        ],
        expose_headers=[
            "Content-Disposition",
            "Content-Range",
            "Accept-Ranges",
            "Content-Length",
        ],
    )

    @app.middleware("http")
    async def security_headers(request: Request, call_next):
        image_upload = bool(
            re.fullmatch(
                r"/api/v1/conversations/[0-9a-f-]{36}/images", request.url.path
            )
        )
        if request.method == "POST" and (
            request.url.path == "/api/v1/auth/avatar" or image_upload
        ):
            upload_limit = MAX_CHAT_IMAGE_BYTES if image_upload else MAX_AVATAR_BYTES
            body = bytearray()
            async for chunk in request.stream():
                if len(body) + len(chunk) > upload_limit + 65536:
                    return JSONResponse(
                        status_code=413, content={"detail": "Image is too large."}
                    )
                body.extend(chunk)
            request._body = bytes(body)
        limit = 8192 if request.url.path.startswith("/api/v1/auth/") else 1048576
        if request.url.path == "/api/v1/auth/health-memory":
            limit = 16_384
        if request.headers.get("content-type", "").startswith("application/json"):
            try:
                size = int(request.headers.get("content-length", "0"))
            except ValueError:
                size = limit + 1
            if size > limit:
                return JSONResponse(
                    status_code=413, content={"detail": "Request is too large."}
                )
        origin = request.headers.get("origin")
        own_origin = str(request.base_url).rstrip("/")
        if (
            request.method not in {"GET", "HEAD", "OPTIONS"}
            and origin
            and origin
            not in {
                own_origin,
                *settings.allowed_origins,
            }
        ):
            return JSONResponse(status_code=403, content={"detail": "请求来源无效。"})
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "same-origin"
        if request.url.path.startswith("/api/v1/"):
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.exception_handler(RequestValidationError)
    async def validation_error(_: Request, error: RequestValidationError):
        # FastAPI's default validation body echoes credentials and health input.
        return JSONResponse(
            status_code=422,
            content={
                "detail": [
                    {key: item[key] for key in ("loc", "msg", "type")}
                    for item in error.errors()
                ]
            },
        )

    def bearer(authorization: str | None) -> str | None:
        if authorization and authorization.startswith("Bearer "):
            token = authorization[7:]
            if 20 <= len(token) <= 128 and " " not in token:
                return token
        return None

    def current_user(
        authorization: str | None = Header(default=None),
    ) -> dict[str, Any]:
        user = accounts.resolve(bearer(authorization))
        if user is None:
            raise HTTPException(
                status_code=401,
                detail="Please sign in.",
                headers={"WWW-Authenticate": "Bearer"},
            )
        return user

    register_management(app, settings, accounts, current_user, library=library)
    install_herb_garden(app, current_user, settings)

    def session_for(user_id: str) -> str:
        try:
            return accounts.create_session(user_id)
        except PermissionError:
            raise HTTPException(401, detail="Account unavailable.") from None

    def can_view(knowledge_base: KnowledgeBase, user: dict[str, str]) -> bool:
        if knowledge_base.owner_user_id is None and knowledge_base.expert_ids:
            return True
        if knowledge_base.owner_user_id is None:
            return (
                bool(settings.library_admin_user_id)
                and user["id"] == settings.library_admin_user_id
            )
        return knowledge_base.owner_user_id == user["id"]

    def can_edit(knowledge_base: KnowledgeBase, user: dict[str, str]) -> bool:
        return (
            bool(settings.library_admin_user_id)
            and user["id"] == settings.library_admin_user_id
            and can_view(knowledge_base, user)
        )

    def visible_library(knowledge_base_id: str, user: dict[str, str]) -> KnowledgeBase:
        item = library.get(knowledge_base_id)
        if item is None or not can_view(item, user):
            raise HTTPException(status_code=404, detail="找不到该知识库。")
        return item

    def require_edit(knowledge_base: KnowledgeBase, user: dict[str, str]) -> None:
        if not can_edit(knowledge_base, user):
            raise HTTPException(
                status_code=403, detail="只有知识库管理者可以修改资料。"
            )

    @app.get("/api/v1/health")
    def health() -> dict[str, Any]:
        return {
            "status": "ok",
            "service": "wellness-backend",
            "version": __version__,
            "skillPolicyVersion": skills["nihaixia"].version
            if "nihaixia" in skills
            else "unavailable",
        }

    @app.get("/api/v1/experts", response_model=ExpertListResponse)
    def list_experts(locale: Locale = Locale.ZH_CN) -> ExpertListResponse:
        return ExpertListResponse(experts=expert_catalog(locale))

    @app.post("/api/v1/consultations", response_model=ConsultationResponse)
    def placeholder(payload: ConsultationRequest) -> ConsultationResponse:
        reply, disclaimer = build_placeholder_reply(payload.expert_id, payload.locale)
        return ConsultationResponse(
            consultation_id=uuid4(),
            expert_id=payload.expert_id,
            reply=reply,
            disclaimer=disclaimer,
            mode="placeholder",
        )

    rate_lock = Lock()

    def throttle(request: Request, action: str) -> None:
        client = request.client.host if request.client else "local"
        key = f"{action}:{client}"
        now = time.monotonic()
        with rate_lock:
            expired = [
                identifier
                for identifier, values in failed_logins.items()
                if not values or now - values[-1] >= 60
            ]
            for identifier in expired:
                failed_logins.pop(identifier, None)
            attempts = [
                value for value in failed_logins.get(key, []) if now - value < 60
            ]
            if len(attempts) >= 10 or (
                key not in failed_logins and len(failed_logins) >= 1024
            ):
                raise HTTPException(
                    status_code=429,
                    detail="Too many account requests; try again later.",
                )
            failed_logins[key] = [*attempts, now]

    @app.post("/api/v1/auth/register", status_code=201)
    def register(payload: Credentials, request: Request) -> dict[str, Any]:
        throttle(request, "register")
        try:
            return {"user": accounts.register(payload.username, payload.password)}
        except ValueError as error:
            status = 409 if "已被使用" in str(error) else 422
            raise HTTPException(status_code=status, detail=str(error)) from error

    @app.post("/api/v1/auth/login")
    def login(payload: Credentials, request: Request) -> dict[str, Any]:
        throttle(request, "login")
        user = accounts.authenticate(payload.username, payload.password)
        if user is None:
            raise HTTPException(status_code=401, detail="Invalid username or password.")
        return {
            "user": user,
            "accessToken": session_for(user["id"]),
            "tokenType": "Bearer",
            "expiresIn": SESSION_SECONDS,
        }

    @app.get("/api/v1/auth/me")
    def me(user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
        return {"user": user}

    def wechat_identity(payload: WeChatCode, request: Request) -> str:
        throttle(request, "wechat")
        try:
            return wechat_login.exchange(payload.code)
        except WeChatLoginError as error:
            raise HTTPException(error.status_code, detail=str(error)) from None

    @app.post("/api/v1/auth/wechat/mini")
    def wechat_sign_in(payload: WeChatCode, request: Request) -> dict[str, Any]:
        open_id = wechat_identity(payload, request)
        try:
            user = accounts.wechat_account(wechat_login.app_id, open_id, payload.code)
        except ValueError as error:
            raise HTTPException(400, detail=str(error)) from None
        return {
            "user": user,
            "accessToken": session_for(user["id"]),
            "tokenType": "Bearer",
            "expiresIn": SESSION_SECONDS,
        }

    @app.post("/api/v1/auth/wechat/mini/link")
    def wechat_link(
        payload: WeChatCode,
        request: Request,
        user: dict[str, Any] = Depends(current_user),
    ) -> dict[str, Any]:
        open_id = wechat_identity(payload, request)
        try:
            return {
                "user": accounts.wechat_account(
                    wechat_login.app_id, open_id, payload.code, link_user_id=user["id"]
                )
            }
        except ValueError as error:
            raise HTTPException(400, detail=str(error)) from None
        except RuntimeError as error:
            raise HTTPException(409, detail=str(error)) from None

    @app.post("/api/v1/auth/wechat/mini/phone")
    def wechat_phone(
        payload: WeChatCode,
        request: Request,
        user: dict[str, Any] = Depends(current_user),
    ) -> dict[str, Any]:
        throttle(request, "wechat-phone")
        if not user["wechatLinked"]:
            raise HTTPException(
                403, detail="Link WeChat before authorizing a phone number."
            )
        try:
            number = wechat_login.phone(payload.code)
            return {
                "user": accounts.set_phone(
                    user["id"], wechat_login.app_id, number, payload.code
                )
            }
        except WeChatLoginError as error:
            raise HTTPException(error.status_code, detail=str(error)) from None
        except ValueError as error:
            raise HTTPException(400, detail=str(error)) from None

    @app.delete("/api/v1/auth/phone")
    def remove_phone(user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
        return {"user": accounts.clear_phone(user["id"])}

    @app.patch("/api/v1/auth/profile")
    def profile(
        payload: ProfileUpdate, user: dict[str, Any] = Depends(current_user)
    ) -> dict[str, Any]:
        return {"user": accounts.update_profile(user["id"], payload.nickname)}

    def owner_birth(user_id: str) -> dict | None:
        value = accounts.birth_input(user_id)
        if value and "calendar" in value:
            return birth_profile(BirthDateInput.model_validate(value))
        if value and value.get("gender") in ("male", "female"):
            return {"input": {"gender": value["gender"]}}
        return None

    def owner_birth_envelope(user_id: str) -> dict:
        value = accounts.birth_input(user_id)
        return {
            "birthProfile": (
                birth_profile(BirthDateInput.model_validate(value))
                if value and "calendar" in value
                else None
            ),
            "gender": value.get("gender", "unspecified") if value else "unspecified",
            "currentYunqi": current_yunqi(),
        }

    def checked_birth(payload: BirthDateInput) -> dict:
        try:
            return birth_profile(payload)
        except ValueError as error:
            raise HTTPException(422, detail=str(error)) from None

    @app.get("/api/v1/auth/birth-profile")
    def get_birth(user: dict[str, Any] = Depends(current_user)) -> dict:
        return owner_birth_envelope(user["id"])

    @app.patch("/api/v1/auth/birth-profile")
    def patch_gender(
        payload: GenderUpdate, user: dict[str, Any] = Depends(current_user)
    ) -> dict:
        try:
            accounts.save_gender(user["id"], payload.gender)
        except PermissionError as error:
            raise HTTPException(403, detail=str(error)) from None
        return owner_birth_envelope(user["id"])

    @app.post("/api/v1/auth/birth-profile/preview")
    def preview_birth(
        payload: BirthDateInput, user: dict[str, Any] = Depends(current_user)
    ) -> dict:
        return {"birthProfile": checked_birth(payload)}

    @app.put("/api/v1/auth/birth-profile")
    def put_birth(
        payload: BirthDateInput, user: dict[str, Any] = Depends(current_user)
    ) -> dict:
        profile = checked_birth(payload)
        try:
            profile = accounts.save_birth(
                user["id"],
                profile,
                preserve_gender="gender" not in payload.model_fields_set,
            )
        except PermissionError as error:
            raise HTTPException(403, detail=str(error)) from None
        return {
            "birthProfile": profile,
            "gender": profile["input"]["gender"],
            "currentYunqi": current_yunqi(),
        }

    @app.delete("/api/v1/auth/birth-profile")
    def delete_birth(user: dict[str, Any] = Depends(current_user)) -> dict:
        accounts.clear_birth(user["id"])
        return {
            "birthProfile": None,
            "gender": "unspecified",
            "currentYunqi": current_yunqi(),
        }

    @app.post("/api/v1/auth/avatar")
    async def upload_avatar(
        request: Request,
        file: UploadFile = File(),
        user: dict[str, Any] = Depends(current_user),
    ) -> dict[str, Any]:
        throttle(request, "avatar")
        try:
            data = await file.read(MAX_AVATAR_BYTES + 1)
        finally:
            await file.close()
        if len(data) > MAX_AVATAR_BYTES:
            raise HTTPException(413, detail="Avatar must be at most 1 MiB.")
        try:
            data = await run_in_threadpool(normalize_avatar, data)
        except ValueError as error:
            raise HTTPException(422, detail=str(error)) from None
        return {"user": await run_in_threadpool(accounts.set_avatar, user["id"], data)}

    @app.get("/api/v1/auth/avatar")
    def avatar(user: dict[str, Any] = Depends(current_user)) -> Response:
        data = accounts.avatar(user["id"])
        if data is None:
            raise HTTPException(404, detail="No avatar has been set.")
        return Response(
            data, media_type="image/png", headers={"Cache-Control": "no-store"}
        )

    @app.post("/api/v1/auth/logout", status_code=204)
    async def logout(authorization: str | None = Header(default=None)) -> None:
        token = bearer(authorization)
        user = await run_in_threadpool(accounts.resolve, token)
        await run_in_threadpool(accounts.delete_session, token)
        if user:
            translations.discard(user["id"])

    @app.get("/api/v1/auth/health-memory")
    def health_memory(user: dict[str, Any] = Depends(current_user)) -> dict[str, Any]:
        return accounts.health_profile(user["id"])

    @app.put("/api/v1/auth/health-memory", status_code=202)
    def save_health_memory(
        payload: HealthMemoryUpdate, user: dict[str, Any] = Depends(current_user)
    ) -> dict[str, Any]:
        try:
            profile_updates.submit(
                user["id"],
                {
                    "instruction": payload.instruction,
                    "userStatements": [],
                    "answerContext": "",
                    "locale": payload.locale.value,
                },
                payload.revision,
            )
            return health_memory(user)
        except AnswerCapacityError as error:
            raise HTTPException(
                error.status_code,
                detail="Profile service is busy. Retry later.",
                headers={"Retry-After": "5"},
            ) from error
        except PermissionError as error:
            raise HTTPException(403, detail="Saving consent is required.") from error
        except RuntimeError as error:
            raise HTTPException(
                409, detail="Health notes changed; reload first."
            ) from error

    @app.delete("/api/v1/auth/health-memory")
    def clear_health_memory(
        user: dict[str, Any] = Depends(current_user),
    ) -> dict[str, Any]:
        accounts.clear_health_memory(user["id"])
        return accounts.health_profile(user["id"])

    @app.patch("/api/v1/auth/privacy")
    async def privacy(
        payload: PrivacyConsent, user: dict[str, Any] = Depends(current_user)
    ) -> dict[str, Any]:
        try:
            await run_in_threadpool(
                accounts.set_consent, user["id"], payload.save_consultations
            )
        except RuntimeError as error:
            raise HTTPException(status_code=409, detail=str(error)) from error
        if not payload.save_consultations:
            translations.discard(user["id"])
        return {"user": {**user, "saveConsultations": payload.save_consultations}}

    @app.post("/api/v1/conversations", status_code=201)
    def create_conversation(
        user: dict[str, str] = Depends(current_user),
    ) -> dict[str, Any]:
        if not user["saveConsultations"]:
            raise HTTPException(
                status_code=403, detail="Explicit history consent is required."
            )
        return {"conversation": conversations.create(user["id"])}

    @app.post("/api/v1/conversations/{conversation_id}/images", status_code=201)
    async def upload_chat_image(
        conversation_id: UUID,
        request: Request,
        file: UploadFile = File(),
        user: dict[str, Any] = Depends(current_user),
    ) -> dict[str, Any]:
        if not user["saveConsultations"]:
            raise HTTPException(403, detail="History consent is required.")
        throttle(request, "chat-image")
        try:
            data = await file.read(MAX_CHAT_IMAGE_BYTES + 1)
        finally:
            await file.close()
        if len(data) > MAX_CHAT_IMAGE_BYTES:
            raise HTTPException(413, detail="图片需小于8MiB / Image limit:8MiB.")
        try:
            image = await run_in_threadpool(
                chat_images.put, user["id"], str(conversation_id), data
            )
        except LookupError:
            raise HTTPException(404, detail="Conversation not found.") from None
        except OverflowError as error:
            raise HTTPException(413, detail=str(error)) from None
        except ImageProcessingBusy as error:
            raise HTTPException(429, detail=str(error)) from None
        except ValueError as error:
            raise HTTPException(422, detail=str(error)) from None
        return {"image": image}

    @app.get("/api/v1/conversations/{conversation_id}/images/{image_id}")
    def download_chat_image(
        conversation_id: UUID,
        image_id: UUID,
        user: dict[str, Any] = Depends(current_user),
    ) -> Response:
        try:
            _, data = chat_images.get(user["id"], str(conversation_id), str(image_id))
        except LookupError:
            raise HTTPException(404, detail="Image not found.") from None
        return Response(
            data,
            media_type="image/jpeg",
            headers={
                "Cache-Control": "no-store",
                "Content-Disposition": "inline",
            },
        )

    @app.delete(
        "/api/v1/conversations/{conversation_id}/images/{image_id}", status_code=204
    )
    def remove_chat_image(
        conversation_id: UUID,
        image_id: UUID,
        user: dict[str, Any] = Depends(current_user),
    ) -> None:
        try:
            chat_images.remove(user["id"], str(conversation_id), str(image_id))
        except LookupError:
            raise HTTPException(404, detail="Image not found.") from None
        except RuntimeError as error:
            raise HTTPException(409, detail=str(error)) from None

    @app.get("/api/v1/conversations")
    def list_conversations(
        offset: int = Query(default=0, ge=0),
        user: dict[str, str] = Depends(current_user),
    ) -> dict[str, Any]:
        return conversations.list(user["id"], offset)

    @app.get("/api/v1/conversations/{conversation_id}")
    async def get_conversation(
        conversation_id: str,
        user: dict[str, str] = Depends(current_user),
        wait_ms: int = Query(default=0, alias="waitMs", ge=0, le=10_000),
        authorization: str | None = Header(default=None),
    ) -> dict[str, Any]:
        try:
            conversation = await run_in_threadpool(
                conversations.get, conversation_id, user["id"]
            )
            waited = False
            if wait_ms and conversation["pending"]:
                waited = await answer_pool.wait_for_completion(
                    conversation["pending"]["turnId"], wait_ms / 1000
                )
                # A session or saved conversation can be removed during the wait.
                await run_in_threadpool(current_user, authorization)
                conversation = await run_in_threadpool(
                    conversations.get, conversation_id, user["id"]
                )
            if pending := conversation["pending"]:
                queued = pending["stage"] == "queued"
                pending["pollAfterMs"] = 1000 if waited else 5000 if queued else 1500
                if queued:
                    pending["queuePosition"] = answer_pool.position(pending["turnId"])
            return {"conversation": conversation}
        except LookupError as error:
            raise HTTPException(status_code=404, detail="找不到该对话。") from error

    @app.delete("/api/v1/conversations/{conversation_id}", status_code=204)
    async def delete_conversation(
        conversation_id: str, user: dict[str, Any] = Depends(current_user)
    ) -> None:
        try:
            await run_in_threadpool(conversations.delete, conversation_id, user["id"])
            translations.discard(user["id"], conversation_id)
            translations.discard(user["id"], "history")
        except LookupError as error:
            raise HTTPException(
                status_code=404, detail="Conversation not found."
            ) from error
        except RuntimeError as error:
            raise HTTPException(status_code=409, detail=str(error)) from error

    @app.post("/api/v1/conversations/{conversation_id}/turns/{turn_id}/cancel")
    async def cancel_answer(
        conversation_id: str,
        turn_id: UUID,
        user: dict[str, Any] = Depends(current_user),
    ) -> dict[str, Any]:
        try:
            existing = await run_in_threadpool(
                conversations.cancel, conversation_id, user["id"], str(turn_id)
            )
        except LookupError as error:
            raise HTTPException(404, detail="Turn not found.") from error
        except RuntimeError as error:
            raise HTTPException(429, detail=str(error)) from error
        if existing:
            answer_pool.cancel(str(turn_id))
        translations.discard(user["id"], conversation_id)
        return await get_conversation(conversation_id, user, wait_ms=0)

    @app.delete("/api/v1/conversations/{conversation_id}/messages/{message_id}")
    async def delete_message(
        conversation_id: str,
        message_id: str,
        user: dict[str, Any] = Depends(current_user),
    ) -> dict[str, Any]:
        try:
            await run_in_threadpool(
                conversations.delete_message, conversation_id, user["id"], message_id
            )
        except LookupError as error:
            raise HTTPException(404, detail="Message not found.") from error
        except RuntimeError as error:
            raise HTTPException(409, detail=str(error)) from error
        translations.discard(user["id"], conversation_id)
        translations.discard(user["id"], "history")
        return await get_conversation(conversation_id, user, wait_ms=0)

    async def translation_source(identifier: str, user: dict[str, Any]):
        if not user["saveConsultations"]:
            raise HTTPException(status_code=403, detail="History consent is required.")
        if identifier == "history":
            # Conversation IDs are UUIDs; reserve this scope for one title batch.
            history = await run_in_threadpool(conversations.list, user["id"], 0)
            return {
                "pending": None,
                "messages": [
                    {"id": item["id"], "content": item["title"]}
                    for item in history["conversations"]
                ],
            }
        try:
            return await run_in_threadpool(conversations.get, identifier, user["id"])
        except LookupError as error:
            raise HTTPException(
                status_code=404, detail="Conversation not found."
            ) from error

    @app.post("/api/v1/conversations/{conversation_id}/translation", status_code=202)
    async def start_translation(
        conversation_id: str,
        payload: TranslationRequest,
        authorization: str | None = Header(default=None),
        user: dict[str, Any] = Depends(current_user),
    ) -> dict[str, Any]:
        conversation = await translation_source(conversation_id, user)
        if conversation["pending"]:
            raise HTTPException(status_code=409, detail="Wait for the current answer.")
        messages = conversation["messages"]
        source = source_fingerprint(messages)
        token = bearer(authorization)

        async def checkpoint():
            current = await run_in_threadpool(accounts.resolve, token)
            if not current or current["id"] != user["id"]:
                raise HTTPException(status_code=401, detail="Please sign in.")
            latest = await translation_source(conversation_id, current)
            if source_fingerprint(latest["messages"]) != source:
                raise HTTPException(status_code=409, detail="Conversation changed.")

        try:
            job = await translations.start(
                user["id"], conversation_id, payload.locale.value, messages, checkpoint
            )
        except OverflowError as error:
            raise HTTPException(status_code=413, detail=str(error)) from error
        except BlockingIOError as error:
            raise HTTPException(status_code=429, detail=str(error)) from error
        return {"translation": job.payload()}

    @app.get("/api/v1/conversations/{conversation_id}/translation/{job_id}")
    async def get_translation(
        conversation_id: str,
        job_id: str,
        user: dict[str, Any] = Depends(current_user),
    ) -> dict[str, Any]:
        conversation = await translation_source(conversation_id, user)
        try:
            job = translations.get(
                job_id,
                user["id"],
                conversation_id,
                source_fingerprint(conversation["messages"]),
            )
        except LookupError as error:
            raise HTTPException(
                status_code=404, detail="Translation not found."
            ) from error
        return {"translation": job.payload()}

    @app.get("/api/v1/bootstrap")
    def bootstrap(
        locale: Locale = Locale.ZH_CN, user: dict[str, str] = Depends(current_user)
    ) -> dict[str, Any]:
        items = []
        try:
            connected = store.connected()
        except Exception as error:
            logger.warning("Qdrant status unavailable: %s", type(error).__name__)
            connected = False
        message = "已连接" if connected else "连接不可用"
        for knowledge_base in library.list():
            if not can_view(knowledge_base, user):
                continue
            if not knowledge_base.expert_ids and not can_edit(knowledge_base, user):
                continue
            try:
                status = store.status(knowledge_base)
            except Exception as error:
                logger.warning("Qdrant status unavailable: %s", type(error).__name__)
                status = {"connected": False, "pointCount": 0, "ready": False}
                connected = False
                message = "连接不可用"
            items.append(
                {
                    "id": knowledge_base.id,
                    "name": knowledge_base.name,
                    "ready": bool(status["ready"]),
                    "pointCount": int(status["pointCount"]),
                    "documentCount": len(library.documents(knowledge_base)),
                    "canEdit": can_edit(knowledge_base, user),
                    "expertIds": list(knowledge_base.expert_ids),
                    "canDelete": knowledge_base.id not in DEFAULT_EXPERT_LIBRARIES
                    and can_edit(knowledge_base, user),
                }
            )
        return {
            "chatImages": {
                "enabled": True,
                "maxImages": MAX_IMAGES,
                "maxUploadBytes": MAX_CHAT_IMAGE_BYTES,
                "formats": ["jpeg", "png", "webp"],
            },
            "experts": [
                {
                    **expert.model_dump(by_alias=True),
                    "knowledgeBaseIds": [
                        item["id"]
                        for item in items
                        if expert.id.value in item["expertIds"]
                    ],
                }
                for expert in expert_catalog(locale)
            ],
            "knowledgeBases": items,
            "processing": mutation_lock.locked(),
            "syncingKnowledgeBaseId": active_sync_id
            if any(item["id"] == active_sync_id and item["canEdit"] for item in items)
            else None,
            "skills": [
                {
                    "id": skill.id,
                    "name": skill.name,
                    "description": skill.description,
                }
                for skill in skills.values()
            ],
            "qdrant": {
                "connected": connected,
                "message": message,
                "collection": settings.qdrant_collection,
            },
        }

    @app.post("/api/v1/knowledge-bases", status_code=201)
    def create_knowledge_base(
        payload: CreateKnowledgeBase, user: dict[str, str] = Depends(current_user)
    ) -> dict[str, Any]:
        if (
            not settings.library_admin_user_id
            or user["id"] != settings.library_admin_user_id
        ):
            raise HTTPException(
                status_code=403,
                detail="Only the library operator can create libraries.",
            )
        try:
            bindings = tuple(dict.fromkeys(item.value for item in payload.expert_ids))
            item = library.create(
                payload.name, None if bindings else user["id"], bindings
            )
        except ValueError as error:
            status = 409 if "已存在" in str(error) else 422
            raise HTTPException(status_code=status, detail=str(error)) from error
        return {
            "knowledgeBase": {
                "id": item.id,
                "name": item.name,
                "expertIds": list(item.expert_ids),
            }
        }

    @app.delete("/api/v1/knowledge-bases/{knowledge_base_id}", status_code=204)
    def delete_knowledge_base(
        knowledge_base_id: str, user: dict[str, str] = Depends(current_user)
    ) -> None:
        item = visible_library(knowledge_base_id, user)
        if item.id in DEFAULT_EXPERT_LIBRARIES:
            raise HTTPException(
                status_code=403, detail="Default expert libraries cannot be deleted."
            )
        require_edit(item, user)
        try:
            with mutation():
                store.delete_points(item.id)
                library.delete(item)
        except Exception as error:
            raise _safe_http_error(
                error, "知识库删除失败，请检查 Qdrant 与本机存储。"
            ) from error

    @app.get("/api/v1/knowledge-bases/{knowledge_base_id}/documents")
    def list_documents(
        knowledge_base_id: str, user: dict[str, str] = Depends(current_user)
    ) -> dict[str, Any]:
        item = visible_library(knowledge_base_id, user)
        return {
            "documents": [
                {
                    "name": name,
                    "sizeBytes": document_path(item.root, name).stat().st_size,
                    "format": Path(name).suffix.lower()[1:],
                }
                for name in library.documents(item)
            ]
        }

    @app.get("/api/v1/knowledge-bases/{knowledge_base_id}/preview")
    def preview_document(
        knowledge_base_id: str,
        filename: str,
        user: dict[str, str] = Depends(current_user),
    ) -> dict[str, Any]:
        item = visible_library(knowledge_base_id, user)
        if mutation_lock.locked():
            raise HTTPException(
                status_code=409, detail="Library processing is in progress."
            )
        try:
            path = document_path(item.root, filename)
        except ValueError as error:
            raise HTTPException(status_code=422, detail=str(error)) from error
        if not path.is_file() or path.is_symlink():
            raise HTTPException(status_code=404, detail="Document not found.")
        try:
            text = document_text(path)
        except ValueError as error:
            raise _safe_http_error(error, "Document preview unavailable.") from error
        return {
            "document": {
                "name": filename,
                "format": path.suffix.lower()[1:],
                "text": text[:100_000],
                "truncated": len(text) > 100_000,
            }
        }

    @app.get("/api/v1/knowledge-bases/{knowledge_base_id}/download")
    def download_document(
        knowledge_base_id: str,
        filename: str,
        user: dict[str, str] = Depends(current_user),
    ) -> FileResponse:
        item = visible_library(knowledge_base_id, user)
        if mutation_lock.locked():
            raise HTTPException(
                status_code=409, detail="知识库正在处理中，请稍后重试。"
            )
        try:
            path = document_path(item.root, filename)
        except ValueError as error:
            raise HTTPException(status_code=422, detail=str(error)) from error
        if not path.is_file() or path.is_symlink():
            raise HTTPException(status_code=404, detail="找不到该文档。")
        return FileResponse(
            path, media_type="application/octet-stream", filename=path.name
        )

    @app.post("/api/v1/knowledge-bases/{knowledge_base_id}/documents", status_code=201)
    async def upload_document(
        knowledge_base_id: str,
        filename: str,
        request: Request,
        user: dict[str, str] = Depends(current_user),
    ) -> dict[str, Any]:
        item = visible_library(knowledge_base_id, user)
        require_edit(item, user)
        try:
            destination = document_path(item.root, filename, create_parents=True)
        except ValueError as error:
            raise HTTPException(status_code=422, detail=str(error)) from error
        if destination.exists():
            raise HTTPException(status_code=409, detail="同名文档已存在。")
        temporary: Path | None = None
        try:
            descriptor, name = tempfile.mkstemp(dir=item.root, prefix=".upload-")
            temporary = Path(name)
            size = 0
            with os.fdopen(descriptor, "wb") as output:
                async for chunk in request.stream():
                    size += len(chunk)
                    if size > MAX_UPLOAD_BYTES:
                        raise HTTPException(
                            status_code=413, detail="文件不能超过 20 MiB。"
                        )
                    output.write(chunk)
            if size == 0:
                raise HTTPException(status_code=422, detail="文件不能为空。")

            def index_upload() -> dict[str, Any]:
                with mutation():
                    os.link(temporary, destination)
                    try:
                        return store.sync(item, source=filename)
                    except ValueError:
                        destination.unlink()
                        raise

            try:
                result = await run_in_threadpool(index_upload)
            except FileExistsError as error:
                raise HTTPException(
                    status_code=409, detail="同名文档已存在。"
                ) from error
            except Exception as error:
                raise _safe_http_error(
                    error, "文档索引中断，文件已保留；请在知识库状态中补录未入库资料。"
                ) from error
        finally:
            if temporary is not None:
                temporary.unlink(missing_ok=True)
        return {"document": {"name": filename}, "result": result}

    @app.post("/api/v1/knowledge-bases/{knowledge_base_id}/upload", status_code=201)
    async def multipart_upload(
        knowledge_base_id: str,
        file: UploadFile = File(),
        filename: str | None = Form(default=None),
        user: dict[str, Any] = Depends(current_user),
    ) -> dict[str, Any]:
        # Native upload shares raw-upload authorization and indexing.
        async def body():
            while chunk := await file.read(65536):
                yield chunk

        class UploadRequest:
            def stream(self):
                return body()

        try:
            return await upload_document(
                knowledge_base_id,
                filename or file.filename or "",
                UploadRequest(),
                user,
            )
        finally:
            await file.close()

    @app.delete(
        "/api/v1/knowledge-bases/{knowledge_base_id}/documents/{filename:path}",
        status_code=204,
    )
    def delete_document(
        knowledge_base_id: str,
        filename: str,
        user: dict[str, str] = Depends(current_user),
    ) -> None:
        item = visible_library(knowledge_base_id, user)
        require_edit(item, user)
        try:
            path = document_path(item.root, filename)
        except ValueError as error:
            raise HTTPException(status_code=422, detail=str(error)) from error
        if not path.is_file() or path.is_symlink():
            raise HTTPException(status_code=404, detail="找不到该文档。")
        try:
            with mutation():
                store.delete_points(item.id, filename)
                path.unlink()
        except Exception as error:
            raise _safe_http_error(
                error, "文档删除失败，请检查 Qdrant 与本机存储。"
            ) from error

    @app.post("/api/v1/knowledge-bases/{knowledge_base_id}/sync", status_code=202)
    def sync_knowledge_base(
        knowledge_base_id: str,
        background_tasks: BackgroundTasks,
        user: dict[str, str] = Depends(current_user),
    ) -> dict[str, Any]:
        nonlocal active_sync_id
        knowledge_base = visible_library(knowledge_base_id, user)
        require_edit(knowledge_base, user)
        if not mutation_lock.acquire(blocking=False):
            raise HTTPException(
                status_code=409, detail="知识库正在处理中，请稍后重试。"
            )
        active_sync_id = knowledge_base.id
        sync_jobs[knowledge_base.id] = {"state": "running"}

        def run_sync() -> None:
            nonlocal active_sync_id
            final_state: dict[str, Any] = {
                "state": "failed",
                "error": "知识库补录失败，请检查 Qdrant 与向量模型。",
            }
            try:
                result = store.sync(knowledge_base)
                final_state = {"state": "complete", "result": result}
            except Exception as error:
                safe = _safe_http_error(
                    error, "知识库补录失败，请检查 Qdrant 与向量模型。"
                )
                final_state = {"state": "failed", "error": safe.detail}
            finally:
                sync_jobs[knowledge_base.id] = final_state
                active_sync_id = None
                mutation_lock.release()

        try:
            background_tasks.add_task(run_sync)
        except Exception as error:
            active_sync_id = None
            mutation_lock.release()
            raise _safe_http_error(error, "无法开始知识库补录。") from error
        return {"state": "running"}

    @app.get("/api/v1/knowledge-bases/{knowledge_base_id}/sync/status")
    def sync_knowledge_base_status(
        knowledge_base_id: str, user: dict[str, str] = Depends(current_user)
    ) -> dict[str, Any]:
        knowledge_base = visible_library(knowledge_base_id, user)
        require_edit(knowledge_base, user)
        return sync_jobs.get(knowledge_base.id, {"state": "idle"})

    def chat_context(
        payload: ChatRequest, user: dict[str, Any]
    ) -> tuple[
        list[KnowledgeBase],
        SkillDefinition,
        str,
        list[dict[str, str]],
        dict[str, str | int | None],
        dict | None,
        dict | None,
        int,
    ]:
        try:
            if payload.quoted_message_id and not payload.conversation_id:
                raise HTTPException(422, detail="A quote requires its conversation.")
            if payload.image_ids and not payload.conversation_id:
                raise HTTPException(422, detail="Images require their conversation.")
            context = (
                conversations.context(
                    str(payload.conversation_id), user["id"], payload.expert_id.value
                )
                if payload.conversation_id
                else []
            )
            quote = (
                conversations.quote(
                    str(payload.conversation_id), user["id"], payload.quoted_message_id
                )
                if payload.quoted_message_id
                else None
            )
            if payload.image_ids:
                image_ids = chat_images.context_ids(
                    user["id"],
                    str(payload.conversation_id),
                    [str(value) for value in payload.image_ids],
                    str(payload.turn_id) if payload.turn_id else None,
                )
            else:
                # Reuse the already authorized, bounded text-context selection.
                # Text-only conversations add no image-table read or writer lock.
                image_ids = list(
                    dict.fromkeys(
                        image_id
                        for message in reversed(context)
                        for image_id in message.get("imageIds", [])
                    )
                )[:MAX_IMAGES]
            image_context = (
                {
                    "owner": user["id"],
                    "conversation": str(payload.conversation_id),
                    "ids": image_ids,
                }
                if image_ids
                else None
            )
        except LookupError as error:
            raise HTTPException(404, detail="Conversation not found.") from error
        except PermissionError as error:
            raise HTTPException(403, detail="History consent is required.") from error
        except RuntimeError as error:
            raise HTTPException(409, detail="Conversation expert mismatch.") from error
        selected = (
            visible_library(payload.knowledge_base_id, user)
            if payload.knowledge_base_id
            else None
        )
        expert = next(item for item in EXPERTS if item.id == payload.expert_id)
        knowledge_bases = [
            item
            for item in library.list()
            if can_view(item, user) and expert.id.value in item.expert_ids
        ]
        if selected and selected.id not in {item.id for item in knowledge_bases}:
            raise HTTPException(
                status_code=422, detail="Library is not bound to this expert."
            )
        payload.knowledge_base_id = knowledge_bases[0].id if knowledge_bases else None
        if payload.skill_id is not None and payload.skill_id != expert.skill_id:
            raise HTTPException(
                status_code=422,
                detail="The selected policy does not belong to this expert.",
            )
        payload.skill_id = expert.skill_id
        skill = skills.get(expert.skill_id)
        if skill is None:
            raise HTTPException(
                status_code=503, detail="Reviewed expert policy is unavailable."
            )
        memory, generation = accounts.health_snapshot(user["id"])
        return (
            knowledge_bases,
            skill,
            question_with_quote(payload.question, quote),
            context,
            memory,
            owner_birth(user["id"]),
            image_context,
            generation,
        )

    def chat_events(
        payload: ChatRequest,
        knowledge_bases: list[KnowledgeBase],
        skill: SkillDefinition,
        question: str,
        conversation_context: list[dict[str, str]],
        health_memory: dict[str, str | int | None],
        birth_context: dict | None,
        image_context: dict | None,
        health_generation: int,
    ) -> Iterator[dict[str, Any]]:
        started = time.monotonic()
        timings: dict[str, int] = {}
        notice = emergency_notice(question, payload.locale)
        urgent = safety_level(question) == "emergency"
        active_stage = "skill"

        def progress(stage: str) -> dict[str, Any]:
            nonlocal active_stage
            active_stage = stage
            return {
                "type": "progress",
                "stage": stage,
                "elapsedMs": round((time.monotonic() - started) * 1000),
                "safetyNotice": notice,
            }

        plan = None
        fallback = False
        results: list[SearchResult] = []
        evidence_status = "not_selected"
        stages = ["skill"]
        try:
            yield progress("skill")
            if knowledge_bases and not urgent:
                statuses = [store.status(item) for item in knowledge_bases]
                if not all(status["connected"] for status in statuses):
                    raise ProviderError("所选知识库暂不可用，请检查 Qdrant 连接。")
                evidence_status = "empty"
                if any(status["ready"] for status in statuses):
                    yield progress("plan")
                    stage_started = time.monotonic()
                    plan, fallback = plan_retrieval(
                        provider,
                        skill,
                        question,
                        payload.deep_search,
                        conversation_context=conversation_context,
                        health_memory=health_memory,
                        birth_context=birth_context,
                    )
                    timings["plan"] = round((time.monotonic() - stage_started) * 1000)
                    stages.append("plan")
                    yield progress("retrieve")
                    stage_started = time.monotonic()
                    results = store.search_queries(
                        [item.id for item in knowledge_bases],
                        plan.queries,
                        payload.deep_search,
                    )
                    timings["retrieve"] = round(
                        (time.monotonic() - stage_started) * 1000
                    )
                    stages.append("retrieve")
                    evidence_status = "retrieved" if results else "no_hits"
            yield progress("answer")
            stage_started = time.monotonic()
            answer = (
                notice
                if urgent
                else generate_answer(
                    provider,
                    skill,
                    question,
                    plan,
                    results,
                    evidence_status,
                    payload.locale,
                    conversation_context=conversation_context,
                    health_memory=health_memory,
                    birth_context=birth_context,
                    safety_notice=notice,
                    **(
                        {
                            "image_parts": chat_images.model_parts(
                                image_context["owner"],
                                image_context["conversation"],
                                image_context["ids"],
                            )
                        }
                        if image_context and image_context["ids"]
                        else {}
                    ),
                )
            )
            if notice and not urgent:
                answer = f"{notice}\n\n{answer}"
            timings["answer"] = round((time.monotonic() - stage_started) * 1000)
            yield progress("citations")
            stage_started = time.monotonic()
            evidence_status = "emergency" if urgent else evidence_status
            answer = validate_answer_citations(
                answer, len(results), evidence_status, payload.locale
            )
            timings["citations"] = round((time.monotonic() - stage_started) * 1000)
            stages.extend(["answer", "citations"])
        except HTTPException:
            raise
        except Exception as error:
            raise _safe_http_error(
                error, "检索或回答暂不可用，请检查本地服务配置。", stage=active_stage
            ) from error
        result = {
            "answer": answer,
            "sources": [
                _source_payload(result, "knowledge_base") for result in results
            ],
            "safetyNotice": notice,
            "processing": {
                "expertId": payload.expert_id.value,
                "skillId": skill.id,
                "skillVersion": skill.version,
                "knowledgeBaseId": knowledge_bases[0].id if knowledge_bases else None,
                "knowledgeBaseIds": [item.id for item in knowledge_bases],
                "evidenceStatus": evidence_status,
                "deepSearch": payload.deep_search,
                "queryCount": len(plan.queries) if plan else 0,
                "passageCount": len(results),
                "plannerFallback": fallback,
                "plan": plan.model_dump() if plan else None,
                "stages": stages,
                "timingsMs": timings,
                "durationMs": round((time.monotonic() - started) * 1000),
            },
        }
        yield {"type": "result", "result": result}

    def reserve_turn(
        payload: ChatRequest, user: dict[str, Any], *, queued: bool = False
    ) -> str | None:
        if not payload.conversation_id:
            return None
        try:
            request = payload.model_dump(by_alias=True, mode="json")
            return conversations.begin(
                str(payload.conversation_id),
                user["id"],
                request,
                emergency_notice(payload.question, payload.locale),
                queued=queued,
            )
        except LookupError as error:
            raise HTTPException(
                status_code=404, detail="Conversation not found."
            ) from error
        except PermissionError as error:
            raise HTTPException(
                status_code=403, detail="Explicit history consent is required."
            ) from error
        except RuntimeError as error:
            raise HTTPException(
                status_code=409,
                detail="Conversation is busy or belongs to a different expert.",
            ) from error

    def execute_chat(
        payload: ChatRequest,
        context: tuple,
        turn_id: str | None,
        user_id: str,
        *,
        queued: bool = False,
    ) -> dict[str, Any]:
        try:
            events = chat_events(payload, *context)
            while True:
                if turn_id and (
                    answer_pool.is_cancelled(turn_id)
                    if queued
                    else not conversations.running(turn_id)
                ):
                    return {"cancelled": True}
                event = next(events, None)
                if event is None:
                    break
                if turn_id and (
                    answer_pool.is_cancelled(turn_id)
                    if queued
                    else not conversations.running(turn_id)
                ):
                    return {"cancelled": True}
                if event["type"] == "result":
                    if turn_id and not conversations.finish(
                        turn_id, result=event["result"]
                    ):
                        return {"cancelled": True}
                    # Answer persistence is complete before optional profile processing.
                    try:
                        if safety_level(payload.question) != "emergency":
                            profile_updates.submit(
                                user_id,
                                {
                                    "userStatements": [payload.question],
                                    "conversationContext": context[3],
                                    "answerContext": event["result"]["answer"][:8000],
                                    "locale": payload.locale.value,
                                    **({"sourceTurnId": turn_id} if turn_id else {}),
                                },
                                generation=context[-1],
                            )
                    except PermissionError:
                        pass
                    except Exception as error:
                        logger.warning(
                            "Profile scheduling unavailable: %s", type(error).__name__
                        )
                    return event["result"]
                if turn_id:
                    conversations.progress(turn_id, event)
        except Exception as error:
            failure = _safe_http_error(
                error, "Answer unavailable; check server configuration."
            )
            if turn_id:
                conversations.finish(turn_id, error=failure.detail)
            raise failure from error
        raise HTTPException(status_code=503, detail="Answer incomplete.")

    @app.post("/api/v1/chat")
    def chat(
        payload: ChatRequest, user: dict[str, Any] = Depends(current_user)
    ) -> dict[str, Any]:
        context = chat_context(payload, user)
        acquire_answer_slot(user["id"])
        try:
            return execute_chat(
                payload, context, reserve_turn(payload, user), user["id"]
            )
        finally:
            answer_pool.release(user["id"], synchronous=True)

    def acquire_answer_slot(user_id: str) -> None:
        try:
            answer_pool.reserve(user_id, synchronous=True)
        except AnswerCapacityError as error:
            raise HTTPException(
                status_code=error.status_code,
                detail=str(error),
                headers={"Retry-After": "5"},
            ) from error

    def accept_chat(payload: ChatRequest, user: dict[str, Any]) -> dict[str, Any]:
        # Persistence and submission stay together even if the HTTP client disconnects.
        selected_library = payload.knowledge_base_id
        chat_context(payload, user)
        answer_pool.reserve(user["id"])
        try:
            turn_id = reserve_turn(payload, user, queued=True)
        except Exception:
            answer_pool.release(user["id"])
            raise
        assert turn_id is not None
        payload.turn_id = UUID(turn_id)
        if not conversations.running(turn_id):
            answer_pool.release(user["id"])
            return {
                "state": "running",
                "conversationId": str(payload.conversation_id),
                "turnId": turn_id,
                "safetyNotice": emergency_notice(payload.question, payload.locale),
            }

        def produce() -> None:
            if not conversations.running(turn_id):
                return
            # Operator bindings may change while this question waits in the queue.
            payload.knowledge_base_id = selected_library
            context = chat_context(payload, user)
            execute_chat(payload, context, turn_id, user["id"], queued=True)

        def fail(notice: str) -> None:
            conversations.finish(turn_id, error=notice)

        try:
            answer_pool.submit(user["id"], turn_id, produce, fail)
        except Exception:
            try:
                fail(FAILED_NOTICE)
            finally:
                answer_pool.release(user["id"])
            raise
        return {
            "state": "running",
            "conversationId": str(payload.conversation_id),
            "turnId": turn_id,
            "safetyNotice": emergency_notice(payload.question, payload.locale),
        }

    @app.post("/api/v1/chat/tasks", status_code=202)
    async def chat_task(
        payload: ChatRequest, user: dict[str, Any] = Depends(current_user)
    ) -> dict[str, Any]:
        if payload.conversation_id is None:
            raise HTTPException(
                status_code=422, detail="conversationId is required for a saved task."
            )
        try:
            return await run_in_threadpool(accept_chat, payload, user)
        except AnswerCapacityError as error:
            notice = emergency_notice(payload.question, payload.locale)
            raise HTTPException(
                status_code=error.status_code,
                detail=f"{notice}\n{error}" if notice else str(error),
                headers={"Retry-After": "5"},
            ) from error

    return app


app = create_app()
