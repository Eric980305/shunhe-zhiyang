"""Minimal A2A 1.0 server and client adapters for the learning framework."""

import asyncio
import importlib.util
import re
from collections.abc import Awaitable, Callable, Collection
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlparse

A2A_AVAILABLE = importlib.util.find_spec("a2a") is not None
IDENTIFIER_PATTERN = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
SkillHandler = Callable[[str], str]


def _require_sdk() -> None:
    if not A2A_AVAILABLE:
        raise RuntimeError(
            "A2A SDK is not installed. Install the pinned dependency: "
            "python -m pip install 'a2a-sdk[http-server]==1.1.2'"
        )


def _run_async(factory: Callable[[], Awaitable[Any]]) -> Any:
    """Bridge the async SDK into the framework's synchronous public API."""
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return asyncio.run(factory())

    with ThreadPoolExecutor(max_workers=1) as executor:
        return executor.submit(lambda: asyncio.run(factory())).result()


def _normalize_text(value: str, field: str) -> str:
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{field} must be a non-empty string.")
    return value.strip()


def _normalize_strings(
    values: Collection[str] | None,
    field: str,
) -> tuple[str, ...]:
    if values is None:
        return ()
    if isinstance(values, (str, bytes)):
        raise TypeError(f"{field} must be a collection of strings.")
    normalized = tuple(_normalize_text(value, field) for value in values)
    return tuple(dict.fromkeys(normalized))


@dataclass(frozen=True)
class _RegisteredSkill:
    skill_id: str
    name: str
    description: str
    tags: tuple[str, ...]
    examples: tuple[str, ...]
    handler: SkillHandler


class A2AServer:
    """Publish deterministic local skills through the official A2A HTTP stack."""

    def __init__(
        self,
        name: str,
        description: str,
        version: str = "1.0.0",
    ) -> None:
        _require_sdk()
        self.name = _normalize_text(name, "name")
        self.description = _normalize_text(description, "description")
        self.version = _normalize_text(version, "version")
        self._skills: dict[str, _RegisteredSkill] = {}

    @property
    def skills(self) -> dict[str, SkillHandler]:
        """Return a copy of the locally registered handler map."""
        return {skill_id: skill.handler for skill_id, skill in self._skills.items()}

    def skill(
        self,
        skill_id: str,
        *,
        name: str | None = None,
        description: str | None = None,
        tags: Collection[str] | None = None,
        examples: Collection[str] | None = None,
    ) -> Callable[[SkillHandler], SkillHandler]:
        """Register one skill and advertise its metadata on the Agent Card."""
        normalized_id = _normalize_text(skill_id, "skill_id")
        if not IDENTIFIER_PATTERN.fullmatch(normalized_id):
            raise ValueError("skill_id must contain only letters, digits, '_' or '-'.")
        if normalized_id in self._skills:
            raise ValueError(f"skill '{normalized_id}' is already registered.")

        def decorator(handler: SkillHandler) -> SkillHandler:
            if not callable(handler):
                raise TypeError("skill handler must be callable.")
            skill_description = description or handler.__doc__
            if not skill_description or not skill_description.strip():
                raise ValueError("skill description or handler docstring is required.")
            self._skills[normalized_id] = _RegisteredSkill(
                skill_id=normalized_id,
                name=_normalize_text(name or normalized_id, "skill name"),
                description=skill_description.strip(),
                tags=_normalize_strings(tags, "tags") or ("local-demo",),
                examples=_normalize_strings(examples, "examples"),
                handler=handler,
            )
            return handler

        return decorator

    def dispatch(self, message: str) -> str:
        """Route `<skill_id> <payload>` to one registered deterministic handler."""
        normalized_message = _normalize_text(message, "message")
        skill_id, _, payload = normalized_message.partition(" ")
        skill = self._skills.get(skill_id)
        if skill is None:
            available = ", ".join(self._skills) or "none"
            return f"Unknown skill '{skill_id}'. Available skills: {available}."
        try:
            result = skill.handler(payload.strip())
        except Exception:
            return f"Skill '{skill_id}' failed."
        if not isinstance(result, str) or not result.strip():
            return f"Skill '{skill_id}' returned an invalid response."
        return result.strip()

    def build_agent_card(self, public_url: str) -> Any:
        """Build the official protobuf Agent Card for this server."""
        _require_sdk()
        if not self._skills:
            raise RuntimeError("register at least one skill before starting the server.")
        normalized_url = _validate_agent_url(public_url)

        from a2a.types import (  # noqa: PLC0415
            AgentCapabilities,
            AgentCard,
            AgentInterface,
            AgentSkill,
        )

        return AgentCard(
            name=self.name,
            description=self.description,
            version=self.version,
            supported_interfaces=[
                AgentInterface(
                    url=f"{normalized_url}/",
                    protocol_binding="JSONRPC",
                    protocol_version="1.0",
                )
            ],
            capabilities=AgentCapabilities(streaming=False),
            default_input_modes=["text/plain"],
            default_output_modes=["text/plain"],
            skills=[
                AgentSkill(
                    id=skill.skill_id,
                    name=skill.name,
                    description=skill.description,
                    tags=list(skill.tags),
                    examples=list(skill.examples),
                )
                for skill in self._skills.values()
            ],
        )

    def build_app(self, public_url: str) -> Any:
        """Compose Agent Card and JSON-RPC routes into one Starlette app."""
        _require_sdk()
        from a2a.helpers import new_text_message  # noqa: PLC0415
        from a2a.server.agent_execution import AgentExecutor  # noqa: PLC0415
        from a2a.server.request_handlers import DefaultRequestHandler  # noqa: PLC0415
        from a2a.server.routes import (  # noqa: PLC0415
            create_agent_card_routes,
            create_jsonrpc_routes,
        )
        from a2a.server.tasks import InMemoryTaskStore  # noqa: PLC0415
        from starlette.applications import Starlette  # noqa: PLC0415

        owner = self

        class _SkillExecutor(AgentExecutor):
            async def execute(self, context: Any, event_queue: Any) -> None:
                result = owner.dispatch(context.get_user_input())
                await event_queue.enqueue_event(new_text_message(result))

            async def cancel(self, context: Any, event_queue: Any) -> None:
                raise NotImplementedError("Immediate A2A messages cannot be cancelled.")

        agent_card = self.build_agent_card(public_url)
        request_handler = DefaultRequestHandler(
            agent_executor=_SkillExecutor(),
            task_store=InMemoryTaskStore(),
            agent_card=agent_card,
        )
        routes = [
            *create_agent_card_routes(agent_card),
            *create_jsonrpc_routes(request_handler, rpc_url="/"),
        ]
        return Starlette(routes=routes)

    def run(self, host: str = "127.0.0.1", port: int = 5000) -> None:
        """Run the local server in the foreground until the process is stopped."""
        if host not in {"127.0.0.1", "localhost"}:
            raise ValueError("the learning server may bind only to localhost.")
        if (
            not isinstance(port, int)
            or isinstance(port, bool)
            or not 1 <= port <= 65535
        ):
            raise ValueError("port must be an integer between 1 and 65535.")
        import uvicorn  # noqa: PLC0415

        public_url = f"http://{host}:{port}"
        uvicorn.run(self.build_app(public_url), host=host, port=port, log_level="info")


class A2AClient:
    """Discover one A2A Agent and exchange immediate text messages with it."""

    def __init__(self, agent_url: str, timeout: float = 15.0) -> None:
        _require_sdk()
        self.agent_url = _validate_agent_url(agent_url)
        if isinstance(timeout, bool) or not isinstance(timeout, (int, float)):
            raise TypeError("timeout must be a number.")
        if not 0 < float(timeout) <= 120:
            raise ValueError("timeout must be between 0 and 120 seconds.")
        self.timeout = float(timeout)

    def discover_agent(self) -> dict[str, Any]:
        """Fetch and normalize the public Agent Card."""
        return _run_async(self._discover_agent)

    def send_message(self, message: str) -> str:
        """Send one text message and wait for one immediate text response."""
        normalized_message = _normalize_text(message, "message")
        return _run_async(lambda: self._send_message(normalized_message))

    async def _discover_agent(self) -> dict[str, Any]:
        import httpx  # noqa: PLC0415
        from a2a.client.card_resolver import A2ACardResolver  # noqa: PLC0415

        async with httpx.AsyncClient(timeout=self.timeout, trust_env=False) as http_client:
            card = await A2ACardResolver(http_client, self.agent_url).get_agent_card()
        return {
            "name": card.name,
            "description": card.description,
            "version": card.version,
            "interfaces": [
                {
                    "url": interface.url,
                    "protocol_binding": interface.protocol_binding,
                    "protocol_version": interface.protocol_version,
                }
                for interface in card.supported_interfaces
            ],
            "skills": [
                {
                    "id": skill.id,
                    "name": skill.name,
                    "description": skill.description,
                    "tags": list(skill.tags),
                    "examples": list(skill.examples),
                }
                for skill in card.skills
            ],
        }

    async def _send_message(self, message: str) -> str:
        import httpx  # noqa: PLC0415
        from a2a.client import ClientConfig, create_client  # noqa: PLC0415
        from a2a.helpers import get_message_text, new_text_message  # noqa: PLC0415
        from a2a.types import Role, SendMessageRequest  # noqa: PLC0415

        async with httpx.AsyncClient(timeout=self.timeout, trust_env=False) as http_client:
            client = await create_client(
                self.agent_url,
                client_config=ClientConfig(
                    streaming=False,
                    httpx_client=http_client,
                ),
            )
            async with client:
                request = SendMessageRequest(
                    message=new_text_message(message, role=Role.ROLE_USER)
                )
                async for event in client.send_message(request):
                    payload = event.WhichOneof("payload")
                    if payload == "message":
                        response = get_message_text(event.message).strip()
                        if not response:
                            raise RuntimeError("A2A Agent returned an empty message.")
                        return response
                    if payload == "task":
                        raise RuntimeError(
                            "A2A Agent returned a long-running Task; Stage 4 supports "
                            "immediate Message responses only."
                        )
        raise RuntimeError("A2A Agent returned no response.")


def _validate_agent_url(value: str) -> str:
    normalized = _normalize_text(value, "agent_url").rstrip("/")
    parsed = urlparse(normalized)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise ValueError("agent_url must be an absolute HTTP(S) URL.")
    if parsed.username or parsed.password or parsed.query or parsed.fragment:
        raise ValueError("agent_url must not contain credentials, query, or fragment.")
    return normalized
