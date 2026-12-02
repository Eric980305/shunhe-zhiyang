"""Minimal asynchronous MCP client for in-process and Stdio servers."""

from collections.abc import Mapping, Sequence
from types import TracebackType
from typing import Any, Self, TypedDict


class MCPToolInfo(TypedDict):
    """Serializable metadata discovered from one MCP server tool."""

    name: str
    description: str
    input_schema: dict[str, Any]


class MCPClient:
    """Adapt one FastMCP server source to a small stable client contract."""

    def __init__(
        self,
        server: Any | None = None,
        *,
        server_command: Sequence[str] | None = None,
        server_env: Mapping[str, str] | None = None,
    ) -> None:
        if (server is None) == (server_command is None):
            raise ValueError("provide exactly one of server or server_command.")
        self.server = server
        self.server_command = self._validate_server_command(server_command)
        self.server_env = self._validate_server_env(server_env)
        self._client: Any = None

    async def __aenter__(self) -> Self:
        try:
            from fastmcp import Client
            from fastmcp.client.transports import StdioTransport
        except ImportError as error:
            raise RuntimeError("fastmcp>=2.12.5,<2.15 is required for MCP support.") from error

        source = self.server
        if self.server_command is not None:
            source = StdioTransport(
                command=self.server_command[0],
                args=list(self.server_command[1:]),
                env=self.server_env,
            )
        self._client = Client(source)
        await self._client.__aenter__()
        return self

    async def __aexit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        traceback: TracebackType | None,
    ) -> None:
        if self._client is not None:
            await self._client.__aexit__(exc_type, exc, traceback)
            self._client = None

    async def list_tools(self) -> list[MCPToolInfo]:
        client = self._require_connected()
        tools = await client.list_tools()
        return [
            {
                "name": tool.name,
                "description": tool.description or "",
                "input_schema": dict(tool.inputSchema),
            }
            for tool in tools
        ]

    async def call_tool(self, name: str, arguments: dict[str, Any]) -> Any:
        client = self._require_connected()
        result = await client.call_tool(name, arguments)
        if getattr(result, "is_error", False):
            raise RuntimeError(f"MCP tool '{name}' failed.")
        if getattr(result, "data", None) is not None:
            return self._normalize_data(result.data)
        if getattr(result, "structured_content", None) is not None:
            return result.structured_content

        content = []
        for item in getattr(result, "content", []) or []:
            value = getattr(item, "text", None)
            if value is None:
                value = getattr(item, "data", str(item))
            content.append(value)
        if len(content) == 1:
            return content[0]
        return content

    def _require_connected(self) -> Any:
        if self._client is None:
            raise RuntimeError("MCPClient must be used inside 'async with'.")
        return self._client

    @staticmethod
    def _normalize_data(data: Any) -> Any:
        model_dump = getattr(data, "model_dump", None)
        if not callable(model_dump):
            return data
        dumped = model_dump(mode="json")
        if isinstance(dumped, dict) and set(dumped) == {"content"}:
            return dumped["content"]
        return dumped

    @staticmethod
    def _validate_server_command(
        server_command: Sequence[str] | None,
    ) -> tuple[str, ...] | None:
        if server_command is None:
            return None
        if isinstance(server_command, (str, bytes)):
            raise TypeError("server_command must be an argv sequence, not a shell string.")
        command = tuple(server_command)
        if not command or any(not isinstance(part, str) or not part for part in command):
            raise ValueError("server_command must contain non-empty string arguments.")
        return command

    @staticmethod
    def _validate_server_env(
        server_env: Mapping[str, str] | None,
    ) -> dict[str, str] | None:
        if server_env is None:
            return None
        if not isinstance(server_env, Mapping):
            raise TypeError("server_env must be a mapping.")
        normalized = dict(server_env)
        if any(
            not isinstance(name, str)
            or not name
            or not isinstance(value, str)
            for name, value in normalized.items()
        ):
            raise ValueError("server_env must contain non-empty string names and values.")
        return normalized
