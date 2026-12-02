"""Small FastMCP server wrapper used by local teaching applications."""

import inspect
import re
from collections.abc import Callable
from typing import Any

TOOL_NAME_PATTERN = re.compile(r"^[A-Za-z_][A-Za-z0-9_-]{0,63}$")


class MCPServer:
    """Register annotated Python callables and serve them over MCP Stdio."""

    def __init__(self, name: str, description: str = "") -> None:
        normalized_name = self._validate_text(name, "name", 128)
        normalized_description = description.strip()
        if len(normalized_description) > 1000:
            raise ValueError("description must not exceed 1000 characters.")
        try:
            from fastmcp import FastMCP
        except ImportError as error:
            raise RuntimeError(
                "fastmcp>=2.12.5,<2.15 is required for MCP support."
            ) from error

        self.name = normalized_name
        self.description = normalized_description
        self._app = FastMCP(
            name=normalized_name,
            instructions=normalized_description or None,
        )
        self._tool_names: set[str] = set()

    @property
    def app(self) -> Any:
        """Return the underlying FastMCP app for in-process clients and tests."""
        return self._app

    @property
    def tool_names(self) -> tuple[str, ...]:
        return tuple(self._tool_names)

    def add_tool(self, function: Callable[..., Any]) -> Callable[..., Any]:
        """Validate and register one ordinary Python function as an MCP tool."""
        if not callable(function):
            raise TypeError("function must be callable.")
        name = getattr(function, "__name__", "")
        if not TOOL_NAME_PATTERN.fullmatch(name):
            raise ValueError("tool function must have a valid public name.")
        if name in self._tool_names:
            raise ValueError(f"MCP tool '{name}' is already registered.")
        if not inspect.getdoc(function):
            raise ValueError(f"MCP tool '{name}' must have a docstring.")

        signature = inspect.signature(function)
        for parameter in signature.parameters.values():
            if parameter.kind in {
                inspect.Parameter.VAR_POSITIONAL,
                inspect.Parameter.VAR_KEYWORD,
            }:
                raise TypeError("MCP tool functions must not use variadic parameters.")
            if parameter.annotation is inspect.Parameter.empty:
                raise TypeError(
                    f"MCP tool parameter '{parameter.name}' must have a type annotation."
                )
        if signature.return_annotation is inspect.Signature.empty:
            raise TypeError(f"MCP tool '{name}' must have a return type annotation.")

        self._app.tool(function)
        self._tool_names.add(name)
        return function

    def run(self) -> None:
        """Run until the owning MCP client closes the Stdio session."""
        self._app.run(transport="stdio", show_banner=False)

    @staticmethod
    def _validate_text(value: str, field_name: str, max_length: int) -> str:
        if not isinstance(value, str) or not value.strip():
            raise ValueError(f"{field_name} must not be empty.")
        normalized = value.strip()
        if len(normalized) > max_length:
            raise ValueError(f"{field_name} must not exceed {max_length} characters.")
        return normalized


__all__ = ["MCPServer"]
