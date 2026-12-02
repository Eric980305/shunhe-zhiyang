"""MCP tools exposed through the local framework Tool contract."""

import asyncio
import atexit
import os
import platform
import re
import sys
from collections.abc import Awaitable, Callable, Collection, Mapping, Sequence
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FutureTimeoutError
from copy import deepcopy
from threading import Event, Lock, Thread
from typing import Any

from ...protocols import A2AClient, ANPDiscovery, MCPClient, MCPToolInfo
from ..base import Tool

TOOL_NAME_PATTERN = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
ENV_NAME_PATTERN = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")


def _run_async(factory: Callable[[], Awaitable[Any]]) -> Any:
    """Run one async MCP operation from the framework's synchronous Tool API."""
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return asyncio.run(factory())

    with ThreadPoolExecutor(max_workers=1) as executor:
        return executor.submit(lambda: asyncio.run(factory())).result()


class _PersistentMCPClient:
    """Own one MCP client and its event loop for repeated synchronous calls."""

    def __init__(
        self,
        client_factory: Callable[[], MCPClient],
        operation_timeout_seconds: float,
    ) -> None:
        self._client_factory = client_factory
        self._operation_timeout_seconds = operation_timeout_seconds
        self._loop = asyncio.new_event_loop()
        self._ready = Event()
        self._close_lock = Lock()
        self._closed = False
        self._client: MCPClient | None = None
        self._thread = Thread(
            target=self._run_loop,
            name="hello-agents-mcp",
            daemon=True,
        )
        self._thread.start()
        self._ready.wait(timeout=operation_timeout_seconds)
        if not self._ready.is_set():
            raise TimeoutError("MCP event loop did not start before the timeout.")
        try:
            self._submit(self._connect())
        except Exception:
            self.close()
            raise
        atexit.register(self.close)

    def list_tools(self) -> list[MCPToolInfo]:
        client = self._require_client()
        return self._submit(client.list_tools())

    def call_tool(self, name: str, arguments: dict[str, Any]) -> Any:
        client = self._require_client()
        return self._submit(client.call_tool(name, arguments))

    def close(self) -> None:
        with self._close_lock:
            if self._closed:
                return
            self._closed = True
            client = self._client
            if client is not None and self._loop.is_running():
                future = asyncio.run_coroutine_threadsafe(
                    client.__aexit__(None, None, None), self._loop
                )
                try:
                    future.result(timeout=self._operation_timeout_seconds)
                except (FutureTimeoutError, RuntimeError):
                    future.cancel()
            if self._loop.is_running():
                self._loop.call_soon_threadsafe(self._loop.stop)
            if self._thread.is_alive():
                self._thread.join(timeout=self._operation_timeout_seconds)

    async def _connect(self) -> None:
        self._client = self._client_factory()
        await self._client.__aenter__()

    def _submit(self, awaitable: Awaitable[Any]) -> Any:
        if self._closed:
            raise RuntimeError("persistent MCP client is closed.")
        future = asyncio.run_coroutine_threadsafe(awaitable, self._loop)
        try:
            return future.result(timeout=self._operation_timeout_seconds)
        except FutureTimeoutError as error:
            future.cancel()
            raise TimeoutError("MCP operation exceeded its timeout.") from error

    def _require_client(self) -> MCPClient:
        if self._client is None:
            raise RuntimeError("persistent MCP client is not connected.")
        return self._client

    def _run_loop(self) -> None:
        asyncio.set_event_loop(self._loop)
        self._ready.set()
        self._loop.run_forever()
        pending = asyncio.all_tasks(self._loop)
        for task in pending:
            task.cancel()
        if pending:
            self._loop.run_until_complete(
                asyncio.gather(*pending, return_exceptions=True)
            )
        self._loop.close()


class MCPWrappedTool(Tool):
    """Expose one discovered MCP server tool as an ordinary local Tool."""

    def __init__(self, parent: "MCPTool", tool_info: MCPToolInfo, prefix: str) -> None:
        self.parent = parent
        self.mcp_tool_name = tool_info["name"]
        self.name = f"{prefix}{self.mcp_tool_name}"
        if not TOOL_NAME_PATTERN.fullmatch(self.name):
            raise ValueError(f"expanded MCP tool name '{self.name}' is invalid.")
        self._parameters = deepcopy(tool_info["input_schema"])
        if self._parameters.get("type") != "object" or not isinstance(
            self._parameters.get("properties"), dict
        ):
            raise ValueError(f"MCP tool '{self.mcp_tool_name}' has an invalid schema.")
        base_description = tool_info["description"] or f"MCP tool: {self.mcp_tool_name}"
        self.description = f"{base_description} Parameters: {self._parameter_summary()}."

    @property
    def parameters(self) -> dict[str, Any]:
        return deepcopy(self._parameters)

    def run(self, parameters: Mapping[str, Any]) -> Any:
        if not isinstance(parameters, Mapping):
            raise TypeError("parameters must be a mapping.")
        arguments = self._convert_parameters(dict(parameters))
        return self.parent.call_tool(self.mcp_tool_name, arguments)

    def _convert_parameters(self, parameters: dict[str, Any]) -> dict[str, Any]:
        properties = self._parameters["properties"]
        required = self._parameters.get("required", [])
        missing = [name for name in required if name not in parameters]
        if missing:
            raise ValueError(f"missing required parameters: {', '.join(missing)}.")
        if self._parameters.get("additionalProperties") is False:
            unexpected = set(parameters) - set(properties)
            if unexpected:
                raise ValueError(
                    "unexpected parameters: " + ", ".join(sorted(unexpected)) + "."
                )

        converted: dict[str, Any] = {}
        for name, value in parameters.items():
            expected_type = properties.get(name, {}).get("type")
            if expected_type == "number":
                if isinstance(value, bool):
                    raise ValueError(f"parameter '{name}' must be a number.")
                converted[name] = float(value)
            elif expected_type == "integer":
                if isinstance(value, bool):
                    raise ValueError(f"parameter '{name}' must be an integer.")
                converted[name] = int(value)
            elif expected_type == "boolean":
                if isinstance(value, bool):
                    converted[name] = value
                elif isinstance(value, str) and value.lower() in {"true", "false"}:
                    converted[name] = value.lower() == "true"
                else:
                    raise ValueError(f"parameter '{name}' must be a boolean.")
            elif expected_type == "string":
                if isinstance(value, (dict, list)):
                    raise ValueError(f"parameter '{name}' must be a string.")
                converted[name] = str(value)
            else:
                converted[name] = value
        return converted

    def _parameter_summary(self) -> str:
        properties = self._parameters["properties"]
        required = set(self._parameters.get("required", []))
        if not properties:
            return "none"
        return ", ".join(
            f"{name} ({schema.get('type', 'any')}"
            f"{', required' if name in required else ', optional'})"
            for name, schema in properties.items()
        )


class MCPTool(Tool):
    """Discover and call authorized tools from one MCP server."""

    def __init__(
        self,
        name: str = "mcp",
        *,
        description: str | None = None,
        server: Any | None = None,
        server_command: Sequence[str] | None = None,
        env_keys: Collection[str] | None = None,
        allowed_tools: Collection[str] | None = None,
        auto_expand: bool = True,
        persistent: bool = False,
        operation_timeout_seconds: float = 30,
    ) -> None:
        normalized_name = name.strip()
        if not normalized_name or not TOOL_NAME_PATTERN.fullmatch(normalized_name):
            raise ValueError("name must be a valid tool identifier.")
        self.name = normalized_name
        self.auto_expand = auto_expand
        if server is not None and server_command is not None:
            raise ValueError("provide either server or server_command, not both.")
        self._server = (
            server
            if server is not None
            else (None if server_command is not None else self._create_builtin_server())
        )
        self._server_command = MCPClient._validate_server_command(server_command)
        self._env_keys = self._validate_env_keys(env_keys)
        if self._env_keys and self._server_command is None:
            raise ValueError("env_keys requires server_command.")
        self._allowed_tools = self._validate_allowed_tools(allowed_tools)
        if operation_timeout_seconds <= 0:
            raise ValueError("operation_timeout_seconds must be positive.")
        self._persistent_client = (
            _PersistentMCPClient(self._create_client, operation_timeout_seconds)
            if persistent
            else None
        )
        discovered_tools = (
            self._persistent_client.list_tools()
            if self._persistent_client is not None
            else _run_async(self._discover_tools)
        )
        self._available_tools = self._filter_allowed_tools(discovered_tools)
        normalized_description = description.strip() if description is not None else ""
        self.description = normalized_description or (
            f"MCP server exposing {len(self._available_tools)} authorized tools."
        )

    @property
    def parameters(self) -> dict[str, Any]:
        return {
            "type": "object",
            "properties": {
                "action": {"type": "string", "enum": ["list_tools", "call_tool"]},
                "tool_name": {"type": "string"},
                "arguments": {"type": "object"},
            },
            "required": ["action"],
            "additionalProperties": False,
        }

    @property
    def available_tools(self) -> list[MCPToolInfo]:
        return deepcopy(self._available_tools)

    def get_expanded_tools(self) -> list[MCPWrappedTool]:
        if not self.auto_expand:
            return []
        prefix = f"{self.name}_"
        return [MCPWrappedTool(self, info, prefix) for info in self._available_tools]

    def run(self, parameters: Mapping[str, Any]) -> Any:
        if not isinstance(parameters, Mapping):
            raise TypeError("parameters must be a mapping.")
        action = parameters.get("action")
        if action == "list_tools":
            return self.available_tools
        if action == "call_tool":
            tool_name = parameters.get("tool_name")
            arguments = parameters.get("arguments", {})
            if not isinstance(tool_name, str) or not tool_name:
                raise ValueError("tool_name is required for call_tool.")
            if not isinstance(arguments, Mapping):
                raise TypeError("arguments must be a mapping.")
            return self.call_tool(tool_name, dict(arguments))
        raise ValueError("action must be 'list_tools' or 'call_tool'.")

    def call_tool(self, name: str, arguments: dict[str, Any]) -> Any:
        if name not in {tool["name"] for tool in self._available_tools}:
            raise KeyError(f"MCP tool '{name}' was not discovered.")

        if self._persistent_client is not None:
            return self._persistent_client.call_tool(name, arguments)

        async def call() -> Any:
            async with self._create_client() as client:
                return await client.call_tool(name, arguments)

        return _run_async(call)

    def close(self) -> None:
        """Release an optional persistent transport; safe to call repeatedly."""

        if self._persistent_client is not None:
            self._persistent_client.close()

    async def _discover_tools(self) -> list[MCPToolInfo]:
        async with self._create_client() as client:
            return await client.list_tools()

    def _create_client(self) -> MCPClient:
        if self._server_command is not None:
            return MCPClient(
                server_command=self._server_command,
                server_env=self._resolve_server_env(),
            )
        return MCPClient(server=self._server)

    @staticmethod
    def _validate_env_keys(env_keys: Collection[str] | None) -> frozenset[str]:
        if env_keys is None:
            return frozenset()
        if isinstance(env_keys, (str, bytes)):
            raise TypeError("env_keys must be a collection of environment names.")
        normalized = frozenset(env_keys)
        if any(
            not isinstance(name, str) or not ENV_NAME_PATTERN.fullmatch(name)
            for name in normalized
        ):
            raise ValueError("env_keys contains an invalid environment name.")
        return normalized

    def _resolve_server_env(self) -> dict[str, str] | None:
        if not self._env_keys:
            return None
        missing = [name for name in sorted(self._env_keys) if not os.environ.get(name)]
        if missing:
            raise RuntimeError(
                "missing required MCP server environment variables: "
                + ", ".join(missing)
                + "."
            )
        return {name: os.environ[name] for name in self._env_keys}

    @staticmethod
    def _validate_allowed_tools(
        allowed_tools: Collection[str] | None,
    ) -> frozenset[str] | None:
        if allowed_tools is None:
            return None
        if isinstance(allowed_tools, (str, bytes)):
            raise TypeError("allowed_tools must be a collection of tool names.")
        normalized = frozenset(allowed_tools)
        if not normalized or any(
            not isinstance(name, str) or not name for name in normalized
        ):
            raise ValueError("allowed_tools must contain non-empty tool names.")
        return normalized

    def _filter_allowed_tools(
        self,
        discovered_tools: list[MCPToolInfo],
    ) -> list[MCPToolInfo]:
        if self._allowed_tools is None:
            return discovered_tools
        discovered_names = {tool["name"] for tool in discovered_tools}
        unknown = self._allowed_tools - discovered_names
        if unknown:
            raise ValueError(
                "allowed_tools contains tools not exposed by the MCP server: "
                + ", ".join(sorted(unknown))
                + "."
            )
        return [
            tool for tool in discovered_tools if tool["name"] in self._allowed_tools
        ]

    @staticmethod
    def _create_builtin_server() -> Any:
        try:
            from fastmcp import FastMCP
        except ImportError as error:
            raise RuntimeError("fastmcp>=2.12.5,<2.15 is required for MCP support.") from error

        server = FastMCP("HelloAgentsFrameworkCalculator")

        @server.tool()
        def add(a: float, b: float) -> float:
            """Add two numbers."""
            return a + b

        @server.tool()
        def subtract(a: float, b: float) -> float:
            """Subtract the second number from the first."""
            return a - b

        @server.tool()
        def multiply(a: float, b: float) -> float:
            """Multiply two numbers."""
            return a * b

        @server.tool()
        def divide(a: float, b: float) -> float:
            """Divide the first number by the second."""
            if b == 0:
                raise ValueError("division by zero is not allowed.")
            return a / b

        @server.tool()
        def greet(name: str = "World") -> str:
            """Return a greeting."""
            return f"Hello, {name}!"

        @server.tool()
        def get_system_info() -> dict[str, str]:
            """Return basic local runtime information."""
            return {
                "platform": platform.system(),
                "python_version": sys.version.split()[0],
            }

        return server


class A2ATool(Tool):
    """Delegate one text message to a remote A2A Agent."""

    def __init__(
        self,
        agent_url: str,
        *,
        name: str = "a2a_agent",
        description: str = "Delegate a task to a remote A2A Agent.",
        timeout: float = 15.0,
    ) -> None:
        normalized_name = name.strip()
        if not normalized_name or not TOOL_NAME_PATTERN.fullmatch(normalized_name):
            raise ValueError("name must be a valid tool identifier.")
        self.name = normalized_name
        self.description = description.strip()
        if not self.description:
            raise ValueError("description must not be empty.")
        self._client = A2AClient(agent_url, timeout=timeout)

    @property
    def parameters(self) -> dict[str, Any]:
        return {
            "type": "object",
            "properties": {
                "message": {
                    "type": "string",
                    "description": "Complete text request sent to the remote Agent.",
                }
            },
            "required": ["message"],
            "additionalProperties": False,
        }

    def run(self, parameters: Mapping[str, Any]) -> str:
        if not isinstance(parameters, Mapping):
            raise TypeError("parameters must be a mapping.")
        unexpected = set(parameters) - {"message"}
        if unexpected:
            raise ValueError(
                "unexpected parameters: " + ", ".join(sorted(unexpected))
            )
        message = parameters.get("message")
        if not isinstance(message, str) or not message.strip():
            raise ValueError("message must be a non-empty string.")
        return self._client.send_message(message.strip())


class ANPTool(Tool):
    """Expose one process-local ANP discovery registry to an Agent."""

    def __init__(
        self,
        *,
        discovery: ANPDiscovery,
        name: str = "service_discovery",
        description: str = "Discover registered service descriptions.",
    ) -> None:
        normalized_name = name.strip()
        if not normalized_name or not TOOL_NAME_PATTERN.fullmatch(normalized_name):
            raise ValueError("name must be a valid tool identifier.")
        if not isinstance(discovery, ANPDiscovery):
            raise TypeError("discovery must be an ANPDiscovery instance.")
        self.name = normalized_name
        self.description = description.strip()
        if not self.description:
            raise ValueError("description must not be empty.")
        self._discovery = discovery

    @property
    def parameters(self) -> dict[str, Any]:
        return {
            "type": "object",
            "properties": {
                "action": {
                    "type": "string",
                    "enum": [
                        "discover_services",
                        "list_all_services",
                        "get_service",
                    ],
                },
                "service_type": {"type": "string"},
                "capability": {"type": "string"},
                "service_id": {"type": "string"},
            },
            "required": ["action"],
            "additionalProperties": False,
        }

    def run(self, parameters: Mapping[str, Any]) -> Any:
        if not isinstance(parameters, Mapping):
            raise TypeError("parameters must be a mapping.")
        allowed = {"action", "service_type", "capability", "service_id"}
        unexpected = set(parameters) - allowed
        if unexpected:
            raise ValueError(
                "unexpected parameters: " + ", ".join(sorted(unexpected))
            )

        action = parameters.get("action")
        if action == "list_all_services":
            self._reject_filters(parameters)
            services = self._discovery.list_all_services()
            return [service.to_dict() for service in services]
        if action == "discover_services":
            if "service_id" in parameters:
                raise ValueError("service_id is not valid for discover_services.")
            service_type = parameters.get("service_type")
            capability = parameters.get("capability")
            if service_type is not None and not isinstance(service_type, str):
                raise TypeError("service_type must be a string.")
            if capability is not None and not isinstance(capability, str):
                raise TypeError("capability must be a string.")
            services = self._discovery.discover_services(
                service_type=service_type,
                capability=capability,
            )
            return [service.to_dict() for service in services]
        if action == "get_service":
            if "service_type" in parameters or "capability" in parameters:
                raise ValueError("filters are not valid for get_service.")
            service_id = parameters.get("service_id")
            if not isinstance(service_id, str) or not service_id:
                raise ValueError("service_id is required for get_service.")
            service = self._discovery.get_service(service_id)
            return None if service is None else service.to_dict()
        raise ValueError(
            "action must be 'discover_services', 'list_all_services', or "
            "'get_service'."
        )

    @staticmethod
    def _reject_filters(parameters: Mapping[str, Any]) -> None:
        filters = {"service_type", "capability", "service_id"} & set(parameters)
        if filters:
            raise ValueError(
                "filters are not valid for list_all_services: "
                + ", ".join(sorted(filters))
            )


__all__ = ["A2ATool", "ANPTool", "MCPTool", "MCPWrappedTool"]
