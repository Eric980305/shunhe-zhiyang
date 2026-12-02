"""Agent implementations loaded only when their public name is accessed."""

from __future__ import annotations

from importlib import import_module
from typing import Any

_EXPORTS = {
    "CodebaseMaintainer": ".codebase_maintainer",
    "ContextAwareAgent": ".context_aware_agent",
    "FunctionCallAgent": ".function_call_agent",
    "PlanAndSolveAgent": ".plan_solve_agent",
    "ProjectAssistant": ".project_assistant",
    "ReActAgent": ".react_agent",
    "ReflectionAgent": ".reflection_agent",
    "SimpleAgent": ".simple_agent",
}

__all__ = [
    "CodebaseMaintainer",
    "ContextAwareAgent",
    "FunctionCallAgent",
    "PlanAndSolveAgent",
    "ProjectAssistant",
    "ReActAgent",
    "ReflectionAgent",
    "SimpleAgent",
]


def __getattr__(name: str) -> Any:
    module_name = _EXPORTS.get(name)
    if module_name is None:
        raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
    value = getattr(import_module(module_name, __name__), name)
    globals()[name] = value
    return value


def __dir__() -> list[str]:
    return sorted({*globals(), *__all__})
