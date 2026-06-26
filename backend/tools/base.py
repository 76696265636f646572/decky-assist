"""Small tool registry for model-callable assistant tools."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class ToolParameter:
    name: str
    type: str
    description: str
    required: bool = False
    default: Any | None = None


@dataclass(frozen=True)
class ToolMetadata:
    name: str
    description: str
    category: str = "general"
    icon: str = "tool"


class BaseTool:
    metadata: ToolMetadata
    parameters: list[ToolParameter]

    def get_definition(self) -> dict[str, Any]:
        properties: dict[str, Any] = {}
        required: list[str] = []

        for parameter in self.parameters:
            schema: dict[str, Any] = {
                "type": parameter.type,
                "description": parameter.description,
            }
            if parameter.default is not None:
                schema["default"] = parameter.default
            properties[parameter.name] = schema
            if parameter.required:
                required.append(parameter.name)

        return {
            "type": "function",
            "function": {
                "name": self.metadata.name,
                "description": self.metadata.description,
                "parameters": {
                    "type": "object",
                    "properties": properties,
                    "required": required,
                },
            },
        }

    def status_label(self, arguments: dict[str, Any]) -> str:
        return self.metadata.description

    def execute(self, arguments: dict[str, Any]) -> str:
        raise NotImplementedError


class ToolRegistry:
    def __init__(self):
        self._tools: dict[str, BaseTool] = {}

    def register(self, tool: BaseTool) -> None:
        self._tools[tool.metadata.name] = tool

    def get(self, name: str) -> BaseTool | None:
        return self._tools.get(name)

    def definitions(self) -> list[dict[str, Any]]:
        return [tool.get_definition() for tool in self._tools.values()]

    def execute(self, name: str, arguments: dict[str, Any]) -> str:
        tool = self.get(name)
        if not tool:
            raise ValueError(f"Unknown tool: {name}")
        return tool.execute(arguments)

    def status_label(self, name: str, arguments: dict[str, Any]) -> str:
        tool = self.get(name)
        if not tool:
            return name
        return tool.status_label(arguments)
