"""Model-callable assistant tools."""

from __future__ import annotations

from .base import BaseTool, ToolParameter, ToolMetadata, ToolRegistry
from .web_fetch import WebFetchTool
from .web_search import WebSearchTool


def create_web_tool_registry(searxng_base_url: str | None = None) -> ToolRegistry:
    registry = ToolRegistry()
    registry.register(WebSearchTool(searxng_base_url=searxng_base_url))
    registry.register(WebFetchTool())
    return registry


__all__ = [
    "BaseTool",
    "ToolMetadata",
    "ToolParameter",
    "ToolRegistry",
    "WebFetchTool",
    "WebSearchTool",
    "create_web_tool_registry",
]
