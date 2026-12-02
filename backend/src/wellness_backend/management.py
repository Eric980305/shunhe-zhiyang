"""Owner-only account management and separate, human support conversations."""

from pathlib import Path
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, Response
from fastapi.responses import FileResponse
from pydantic import Field, field_validator
from starlette.concurrency import run_in_threadpool

from .auth import SESSION_SECONDS
from .management_store import ManagementStore, MessageConflict, StaleProfile
from .schemas import ApiModel, BirthDateInput, ProfileUpdate
from .support_events import SupportEvents
from .yunqi import birth_profile

ADMIN_COOKIE = "wellness_admin_session"
ADMIN_COOKIE_PATH = "/api/v1/admin"


def console_request(request: Request) -> None:
    """Require same-origin browser writes, including login and logout."""
    origin = request.headers.get("origin")
    expected = f"{request.url.scheme}://{request.url.netloc}"
    if origin is not None and origin != expected:
        raise HTTPException(403, detail="请从管理后台页面操作。")
    if request.headers.get("sec-fetch-site") == "cross-site" or (
        request.method not in ("GET", "HEAD", "OPTIONS")
        and request.headers.get("x-wellness-console") != "1"
    ):
        raise HTTPException(403, detail="请从管理后台页面操作。")


def cookie_options(request: Request) -> dict:
    return {
        "path": ADMIN_COOKIE_PATH,
        "httponly": True,
        "samesite": "strict",
        "secure": request.url.scheme == "https"
        or request.url.hostname not in ("127.0.0.1", "localhost", "::1"),
    }


def cookie_token(request: Request) -> str | None:
    value = request.cookies.get(ADMIN_COOKIE, "")
    return value if 20 <= len(value) <= 128 and value.isascii() else None


def clean_text(value: str) -> str:
    if any(ord(char) < 32 and char not in "\n\t" or ord(char) == 127 for char in value):
        raise ValueError("内容含有不支持的控制字符。")
    return value.strip()


def normalize_phone(value: str) -> str:
    import re

    value = re.sub(r"[ ()-]", "", clean_text(value))
    if value and not re.fullmatch(r"\+?[0-9]{5,20}", value):
        raise ValueError("电话号码需为 5–20 位数字，可带国际区号。")
    return value


class SupportMessage(ApiModel):
    client_message_id: UUID = Field(alias="clientMessageId")
    text: str = Field(strict=True, min_length=1, max_length=2000)

    @field_validator("text")
    @classmethod
    def validate_text(cls, value):
        value = clean_text(value)
        if not value:
            raise ValueError("消息不能为空。")
        return value


class ReadMarker(ApiModel):
    sequence: int = Field(default=0, strict=True, ge=0)
    sequences: list[Annotated[int, Field(strict=True, ge=1)]] | None = Field(
        default=None, min_length=1, max_length=50
    )


class SupportSettings(ApiModel):
    phone_number: str = Field(alias="phoneNumber", strict=True, max_length=40)
    name: str = Field(strict=True, min_length=1, max_length=32)

    _phone = field_validator("phone_number")(normalize_phone)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value):
        value = clean_text(value)
        if not value or "\n" in value or "\t" in value:
            raise ValueError("请输入客服名称。")
        return value


class ProfileVersion(ApiModel):
    profile_version: str = Field(
        alias="profileVersion", strict=True, pattern=r"^[a-f0-9]{64}$"
    )


class DeleteAccount(ProfileVersion):
    confirm_username: str = Field(
        alias="confirmUsername", strict=True, min_length=2, max_length=64
    )


class AccountStatus(ProfileVersion):
    disabled: bool = Field(strict=True)


class AdminBirthDate(ApiModel):
    calendar: Literal["solar", "lunar"]
    year: int = Field(strict=True, ge=1900, le=2100)
    month: int = Field(strict=True, ge=1, le=12)
    day: int = Field(strict=True, ge=1, le=31)
    is_leap_month: bool = Field(alias="isLeapMonth", strict=True)


class AdminProfile(ProfileVersion):
    nickname: str | None = Field(default=None, strict=True, max_length=32)
    contact_phone: str | None = Field(
        default=None, alias="contactPhone", strict=True, max_length=40
    )
    note: str | None = Field(default=None, strict=True, max_length=2000)
    gender: Literal["male", "female", "unspecified"] | None = None
    birth_date: AdminBirthDate | None = Field(default=None, alias="birthDate")

    @field_validator("nickname", "contact_phone", "note", "gender")
    @classmethod
    def not_null(cls, value, info):
        if value is None:
            raise ValueError("该字段不能为 null。")
        if info.field_name == "nickname":
            return ProfileUpdate(nickname=value).nickname
        if info.field_name == "contact_phone":
            return normalize_phone(value)
        return clean_text(value)


def register_management(app, settings, accounts, current_user, *, library=None):
    store = ManagementStore(accounts.path)
    app.state.management = store
    events = SupportEvents()
    app.state.support_events = events

    def no_store(response: Response):
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"

    router = APIRouter(prefix="/api/v1", dependencies=[Depends(no_store)])

    def require_admin(user):
        if not settings.admin_user_id or user["id"] != settings.admin_user_id:
            raise HTTPException(403, detail="仅管理员可访问。")
        return user

    def admin(request: Request, authorization: str | None = Header(default=None)):
        if authorization is not None:
            return require_admin(current_user(authorization=authorization))
        console_request(request)
        user = accounts.resolve(cookie_token(request))
        if user is None:
            raise HTTPException(401, detail="登录已失效，请重新登录。")
        return require_admin(user)

    @router.post("/admin/session")
    def browser_session(
        request: Request, response: Response, user: dict = Depends(current_user)
    ):
        console_request(request)
        require_admin(user)
        token = request.headers["authorization"][7:]
        previous = cookie_token(request)
        if previous and previous != token:
            accounts.delete_session(previous)
        response.set_cookie(
            ADMIN_COOKIE, token, max_age=SESSION_SECONDS, **cookie_options(request)
        )
        return {"user": user, "expiresIn": SESSION_SECONDS}

    @router.delete("/admin/session", status_code=204)
    def end_browser_session(request: Request):
        console_request(request)
        accounts.delete_session(cookie_token(request))
        response = Response(status_code=204)
        no_store(response)
        response.delete_cookie(ADMIN_COOKIE, **cookie_options(request))
        return response

    def available():
        if not store.enabled(settings.admin_user_id):
            raise HTTPException(503, detail="人工客服暂未开通，请稍后再试。")

    def execute(function, *args, **kwargs):
        try:
            return function(*args, **kwargs)
        except LookupError as error:
            raise HTTPException(404, detail=str(error)) from None
        except (StaleProfile, MessageConflict) as error:
            raise HTTPException(409, detail=str(error)) from None
        except PermissionError as error:
            raise HTTPException(403, detail=str(error)) from None
        except ValueError as error:
            raise HTTPException(422, detail=str(error)) from None

    @router.get("/support/changes")
    async def user_changes(
        request: Request,
        after: int | None = Query(default=None, ge=0, le=9007199254740991),
        wait: int = Query(default=25, ge=0, le=25),
        user: dict = Depends(current_user),
    ):
        def read():
            verified = current_user(authorization=request.headers.get("authorization"))
            if verified["id"] != user["id"]:
                raise HTTPException(401, detail="请重新登录。")
            return store.message_cursor(user["id"])

        return await events.changes(read, after, wait, request)

    @router.get("/admin/support/changes")
    async def admin_changes(
        request: Request,
        after: int | None = Query(default=None, ge=0, le=9007199254740991),
        wait: int = Query(default=25, ge=0, le=25),
        user: dict = Depends(admin),
    ):
        def read():
            verified = admin(
                request, authorization=request.headers.get("authorization")
            )
            if verified["id"] != user["id"]:
                raise HTTPException(401, detail="请重新登录。")
            return store.message_cursor()

        return await events.changes(read, after, wait, request)

    @router.get("/support/info")
    def support_info():
        return {**store.settings(), "enabled": store.enabled(settings.admin_user_id)}

    @router.get("/support/status")
    def support_status(user: dict = Depends(current_user)):
        return {"unreadCount": store.unread(user["id"])}

    @router.get("/support/messages")
    def support_messages(
        before: int | None = Query(default=None, ge=1),
        after: int | None = Query(default=None, ge=0),
        limit: int = Query(default=50, ge=1, le=50),
        receipts_after: int | None = Query(
            default=None, alias="receiptsAfter", ge=0, le=9007199254740991
        ),
        user: dict = Depends(current_user),
    ):
        return execute(
            store.messages,
            user["id"],
            before=before,
            after=after,
            limit=limit,
            user_view=True,
            receipts_after=receipts_after,
        )

    @router.post("/support/messages")
    async def send_support(payload: SupportMessage, user: dict = Depends(current_user)):
        await run_in_threadpool(available)
        result = await run_in_threadpool(
            execute,
            store.send,
            user["id"],
            user["id"],
            "user",
            str(payload.client_message_id),
            payload.text,
        )
        await events.publish()
        return result

    @router.post("/support/read")
    async def read_support(payload: ReadMarker, user: dict = Depends(current_user)):
        result = await run_in_threadpool(
            execute,
            store.mark_read,
            user["id"],
            "user",
            payload.sequence,
            payload.sequences,
        )
        if result["changed"]:
            await events.publish()
        return result

    @router.get("/admin/me")
    def admin_me(user: dict = Depends(admin)):
        return {"user": user}

    @router.get("/admin/users")
    def users(
        query: str = Query(default="", max_length=80),
        offset: int = Query(default=0, ge=0, le=1000000),
        limit: int = Query(default=40, ge=1, le=100),
        user: dict = Depends(admin),
    ):
        return store.users(query, offset, limit)

    @router.get("/admin/users/{user_id}")
    def user_detail(user_id: UUID, user: dict = Depends(admin)):
        return execute(store.user, str(user_id))

    @router.get("/admin/users/{user_id}/health-profile")
    def health_detail(user_id: UUID, user: dict = Depends(admin)):
        target = str(user_id)
        profile = execute(store.user, target)
        value = accounts.birth_input(target) if profile["saveConsultations"] else None
        birth = None
        if value and "calendar" in value:
            birth = execute(birth_profile, BirthDateInput.model_validate(value))
        health = accounts.health_profile(target)
        latest = execute(store.user, target)
        if latest["profileVersion"] != profile["profileVersion"]:
            raise HTTPException(409, detail="资料已变化，请刷新后查看。")
        execute(store.record_health_access, target, user["id"])
        return {
            "birthProfile": birth,
            "saveConsultations": profile["saveConsultations"],
            **health,
        }

    @router.delete("/admin/users/{user_id}")
    async def delete_account(
        user_id: UUID, payload: DeleteAccount, user: dict = Depends(admin)
    ):
        target = str(user_id)
        protected = (settings.admin_user_id, settings.library_admin_user_id)

        def remove():
            if target == user["id"] or target in protected:
                raise HTTPException(403, detail="不能删除当前管理员或系统管理员账号。")
            execute(store.user, target)
            if library is not None and any(
                item.owner_user_id == target for item in library.list()
            ):
                raise HTTPException(
                    409, detail="该用户有关联的个人知识库，请先清理后再删除账号。"
                )
            return execute(
                store.delete_user,
                target,
                user["id"],
                payload.profile_version,
                payload.confirm_username,
                protected,
            )

        result = await run_in_threadpool(remove)
        app.state.translations.discard(target)
        await events.publish()
        return result

    @router.get("/admin/users/{user_id}/avatar")
    def user_avatar(user_id: UUID, user: dict = Depends(admin)):
        execute(store.user, str(user_id))
        data = accounts.avatar(str(user_id))
        if data is None:
            raise HTTPException(404, detail="用户尚未设置头像。")
        return Response(
            data, media_type="image/jpeg", headers={"Cache-Control": "no-store"}
        )

    @router.patch("/admin/users/{user_id}")
    def update_user(user_id: UUID, payload: AdminProfile, user: dict = Depends(admin)):
        changes = payload.model_dump(by_alias=True, exclude_unset=True)
        changes.pop("profileVersion")
        if not changes:
            raise HTTPException(422, detail="请提供要修改的字段。")
        profile = None
        if payload.birth_date is not None:
            profile = execute(
                birth_profile,
                BirthDateInput(**payload.birth_date.model_dump(by_alias=True)),
            )
        return execute(
            store.patch_profile,
            str(user_id),
            user["id"],
            payload.profile_version,
            changes,
            birth_profile=profile,
        )

    @router.put("/admin/users/{user_id}/status")
    def status(user_id: UUID, payload: AccountStatus, user: dict = Depends(admin)):
        return execute(
            store.set_disabled,
            str(user_id),
            user["id"],
            payload.profile_version,
            payload.disabled,
        )

    @router.get("/admin/users/{user_id}/support/messages")
    def admin_messages(
        user_id: UUID,
        before: int | None = Query(default=None, ge=1),
        after: int | None = Query(default=None, ge=0),
        limit: int = Query(default=50, ge=1, le=50),
        receipts_after: int | None = Query(
            default=None, alias="receiptsAfter", ge=0, le=9007199254740991
        ),
        user: dict = Depends(admin),
    ):
        return execute(
            store.messages,
            str(user_id),
            before=before,
            after=after,
            limit=limit,
            receipts_after=receipts_after,
        )

    @router.post("/admin/users/{user_id}/support/messages")
    async def admin_send(
        user_id: UUID, payload: SupportMessage, user: dict = Depends(admin)
    ):
        result = await run_in_threadpool(
            execute,
            store.send,
            str(user_id),
            user["id"],
            "support",
            str(payload.client_message_id),
            payload.text,
        )
        await events.publish()
        return result

    @router.post("/admin/users/{user_id}/support/read")
    async def admin_read(
        user_id: UUID, payload: ReadMarker, user: dict = Depends(admin)
    ):
        result = await run_in_threadpool(
            execute,
            store.mark_read,
            str(user_id),
            "support",
            payload.sequence,
            payload.sequences,
        )
        if result["changed"]:
            await events.publish()
        return result

    @router.get("/admin/settings")
    def get_settings(user: dict = Depends(admin)):
        return store.settings()

    @router.put("/admin/settings")
    def put_settings(payload: SupportSettings, user: dict = Depends(admin)):
        return store.save_settings(user["id"], payload.phone_number, payload.name)

    @router.get("/admin/audit")
    def audit(
        offset: int = Query(default=0, ge=0, le=1000000), user: dict = Depends(admin)
    ):
        return store.audit_log(offset)

    source_assets = Path(__file__).resolve().parents[2] / "admin-console" / "web"
    asset_root = (
        source_assets if source_assets.is_dir() else Path(__file__).parent / "admin"
    )

    def asset(name, media_type):
        return FileResponse(
            asset_root / name,
            media_type=media_type,
            headers={
                "Cache-Control": "no-store",
                "X-Content-Type-Options": "nosniff",
                "Referrer-Policy": "no-referrer",
                "Content-Security-Policy": (
                    "default-src 'none'; script-src 'self'; style-src 'self'; "
                    "connect-src 'self'; img-src 'self' blob:; base-uri 'none'; "
                    "form-action 'none'; frame-ancestors 'none'"
                ),
            },
        )

    @router.get("/admin/console", include_in_schema=False)
    @router.get("/admin/console/", include_in_schema=False)
    def console():
        return asset("console.html", "text/html")

    @router.get("/admin/console/app.js", include_in_schema=False)
    def javascript():
        return asset("app.js", "text/javascript")

    @router.get("/admin/console/updates.js", include_in_schema=False)
    def update_script():
        return asset("updates.js", "text/javascript")

    @router.get("/admin/console/style.css", include_in_schema=False)
    def stylesheet():
        return asset("style.css", "text/css")

    @router.get("/admin/console/version.json", include_in_schema=False)
    def console_version():
        return asset("version.json", "application/json")

    app.include_router(router)
