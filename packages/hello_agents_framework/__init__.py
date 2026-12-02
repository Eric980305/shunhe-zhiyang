"""Public HelloAgents API with optional subsystems loaded on demand."""

from __future__ import annotations

from importlib import import_module
from typing import Any

_EXPORTS: dict[str, str] = {}


def _register(module: str, *names: str) -> None:
    _EXPORTS.update(dict.fromkeys(names, module))


_register(
    ".agents",
    "CodebaseMaintainer",
    "ContextAwareAgent",
    "FunctionCallAgent",
    "PlanAndSolveAgent",
    "ProjectAssistant",
    "ReActAgent",
    "ReflectionAgent",
    "SimpleAgent",
)
_register(
    ".context", "ContextBuilder", "ContextConfig", "ContextPacket", "count_tokens"
)
_register(".core.agent", "Agent")
_register(".core.config", "Config")
_register(".core.llm", "HelloAgentsLLM")
_register(".core.message", "Message")
_register(
    ".evaluation",
    "GAIA_SYSTEM_PROMPT",
    "AIMEDataset",
    "AIMEGenerator",
    "AIMESample",
    "BFCLDataset",
    "BFCLEvaluator",
    "BFCLNormalizedDataset",
    "BFCLNormalizedEvaluator",
    "BFCLSample",
    "GAIADataset",
    "GAIAEvaluator",
    "GAIASample",
    "HumanReview",
    "HumanReviewStore",
    "LLMJudgeEvaluator",
    "WinRateEvaluator",
)
_register(
    ".memory",
    "EpisodicMemory",
    "LLMQueryExpander",
    "MemoryConfig",
    "MemoryItem",
    "MemoryManager",
    "OpenAICompatibleEmbedding",
    "QdrantVectorStore",
    "QueryExpander",
    "RAGPipeline",
    "RAGSearchResult",
    "SQLiteDocumentStore",
    "SQLiteKnowledgeStore",
    "WorkingMemory",
)
_register(
    ".tools",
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
    "SearchTool",
    "TerminalTool",
    "Tool",
    "ToolChain",
    "ToolChainManager",
    "ToolChainStep",
    "ToolRegistry",
    "ToolTask",
    "WinRateTool",
)

__all__ = [
    "GAIA_SYSTEM_PROMPT",
    "A2ATool",
    "AIMEDataset",
    "AIMEGenerator",
    "AIMESample",
    "ANPTool",
    "Agent",
    "AsyncToolExecutor",
    "BFCLDataset",
    "BFCLEvaluationTool",
    "BFCLEvaluator",
    "BFCLNormalizedDataset",
    "BFCLNormalizedEvaluator",
    "BFCLSample",
    "CalculatorTool",
    "CodebaseMaintainer",
    "Config",
    "ContextAwareAgent",
    "ContextBuilder",
    "ContextConfig",
    "ContextPacket",
    "EpisodicMemory",
    "FunctionCallAgent",
    "FunctionTool",
    "GAIADataset",
    "GAIAEvaluationTool",
    "GAIAEvaluator",
    "GAIASample",
    "HelloAgentsLLM",
    "HumanReview",
    "HumanReviewStore",
    "LLMJudgeEvaluator",
    "LLMJudgeTool",
    "LLMQueryExpander",
    "MCPTool",
    "MCPWrappedTool",
    "MemoryConfig",
    "MemoryItem",
    "MemoryManager",
    "MemoryTool",
    "Message",
    "NoteTool",
    "OpenAICompatibleEmbedding",
    "PlanAndSolveAgent",
    "ProjectAssistant",
    "QdrantVectorStore",
    "QueryExpander",
    "RAGPipeline",
    "RAGSearchResult",
    "RAGTool",
    "ReActAgent",
    "ReflectionAgent",
    "SQLiteDocumentStore",
    "SQLiteKnowledgeStore",
    "SearchTool",
    "SimpleAgent",
    "TerminalTool",
    "Tool",
    "ToolChain",
    "ToolChainManager",
    "ToolChainStep",
    "ToolRegistry",
    "ToolTask",
    "WinRateEvaluator",
    "WinRateTool",
    "WorkingMemory",
    "count_tokens",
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
