"""Built-in tools loaded only when their public name is accessed."""

from __future__ import annotations

from importlib import import_module
from typing import Any

_EXPORTS = {
    "A2ATool": ".protocol_tools",
    "ANPTool": ".protocol_tools",
    "BFCLEvaluationTool": ".bfcl_evaluation_tool",
    "CalculatorTool": ".calculator",
    "GAIAEvaluationTool": ".gaia_evaluation_tool",
    "LLMJudgeTool": ".llm_judge_tool",
    "MCPTool": ".protocol_tools",
    "MCPWrappedTool": ".protocol_tools",
    "MemoryTool": ".memory_tool",
    "NoteTool": ".note_tool",
    "RAGTool": ".rag_tool",
    "RLTrainingTool": ".rl_training_tool",
    "SearchTool": ".search",
    "TerminalTool": ".terminal_tool",
    "WinRateTool": ".win_rate_tool",
}

__all__ = [
    "A2ATool",
    "ANPTool",
    "BFCLEvaluationTool",
    "CalculatorTool",
    "GAIAEvaluationTool",
    "LLMJudgeTool",
    "MCPTool",
    "MCPWrappedTool",
    "MemoryTool",
    "NoteTool",
    "RAGTool",
    "RLTrainingTool",
    "SearchTool",
    "TerminalTool",
    "WinRateTool",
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
