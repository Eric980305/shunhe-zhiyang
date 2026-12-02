"""MCP protocol boundary."""

from .client import MCPClient, MCPToolInfo
from .server import MCPServer

__all__ = ["MCPClient", "MCPServer", "MCPToolInfo"]
