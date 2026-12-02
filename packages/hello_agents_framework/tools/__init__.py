"""Tool contracts and adapters loaded on demand."""

from __future__ import annotations

from importlib import import_module
from typing import Any

_EXPORTS = {
    "A2ATool": ".builtin.protocol_tools",
    "ANPTool": ".builtin.protocol_tools",
    "AsyncToolExecutor": ".async_executor",
    "BFCLEvaluationTool": ".builtin.bfcl_evaluation_tool",
    "CalculatorTool": ".builtin.calculator",
    "FunctionTool": ".function",
    "GAIAEvaluationTool": ".builtin.gaia_evaluation_tool",
    "LLMJudgeTool": ".builtin.llm_judge_tool",
    "MCPTool": ".builtin.protocol_tools",
    "MCPWrappedTool": ".builtin.protocol_tools",
    "MemoryTool": ".builtin.memory_tool",
    "NoteTool": ".builtin.note_tool",
    "RAGTool": ".builtin.rag_tool",
    "RLTrainingTool": ".builtin.rl_training_tool",
    "SearchTool": ".builtin.search",
    "TerminalTool": ".builtin.terminal_tool",
    "Tool": ".base",
    "ToolChain": ".chain",
    "ToolChainManager": ".chain",
    "ToolChainStep": ".chain",
    "ToolRegistry": ".registry",
    "ToolTask": ".async_executor",
    "WinRateTool": ".builtin.win_rate_tool",
}

__all__ = [
    "A2ATool",
    "ANPTool",
    "AsyncToolExecutor",
    "BFCLEvaluationTool",
    "CalculatorTool",
    "FunctionTool",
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
    "Tool",
    "ToolChain",
    "ToolChainManager",
    "ToolChainStep",
    "ToolRegistry",
    "ToolTask",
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
