"""Context-aware agent from the Chapter 9 textbook example."""

import os
from datetime import datetime, timezone
from pathlib import Path

from ..context import ContextBuilder, ContextConfig
from ..core.llm import HelloAgentsLLM
from ..core.message import Message
from ..memory import (
    EpisodicMemory,
    MemoryConfig,
    MemoryManager,
    OpenAICompatibleEmbedding,
    QdrantVectorStore,
    RAGPipeline,
    SQLiteDocumentStore,
    SQLiteKnowledgeStore,
    WorkingMemory,
)
from ..tools import MemoryTool, RAGTool
from .simple_agent import SimpleAgent


_RAG_NAMESPACE = "chapter9_context_aware"


def _build_context_tools(
    *,
    user_id: str,
    knowledge_base_path: str | Path,
    namespace: str = _RAG_NAMESPACE,
) -> tuple[MemoryTool, RAGTool]:
    knowledge_path = Path(knowledge_base_path).expanduser().resolve()
    knowledge_path.mkdir(parents=True, exist_ok=True)
    embedder = OpenAICompatibleEmbedding.from_env()
    vector_options = {
        "vector_size": embedder.dimension,
        "url": os.getenv("QDRANT_URL", "http://localhost:6333"),
        "api_key": os.getenv("QDRANT_API_KEY") or None,
        "timeout": float(os.getenv("QDRANT_TIMEOUT", "30")),
    }
    rag_vectors = QdrantVectorStore(
        collection_name=os.getenv("CHAPTER9_RAG_QDRANT_COLLECTION")
        or f"hello_agents_chapter9_rag_{embedder.dimension}",
        **vector_options,
    )
    episodic_vectors = QdrantVectorStore(
        collection_name=os.getenv("CHAPTER9_EPISODIC_QDRANT_COLLECTION")
        or f"hello_agents_chapter9_episodic_{embedder.dimension}",
        **vector_options,
    )
    rag_tool = RAGTool(
        knowledge_base_path=str(knowledge_path),
        rag_namespace=namespace,
        pipeline=RAGPipeline(
            namespace=namespace,
            document_store=SQLiteKnowledgeStore(knowledge_path / "knowledge.db"),
            vector_store=rag_vectors,
            embedder=embedder,
        ),
    )
    memory_config = MemoryConfig()
    memory_tool = MemoryTool(
        user_id=user_id,
        manager=MemoryManager(
            config=memory_config,
            stores={
                "working": WorkingMemory(memory_config),
                "episodic": EpisodicMemory(
                    document_store=SQLiteDocumentStore(
                        knowledge_path / "memory.db"
                    ),
                    vector_store=episodic_vectors,
                    embedder=embedder,
                    config=memory_config,
                ),
            },
        ),
    )
    return memory_tool, rag_tool


class ContextAwareAgent(SimpleAgent):
    """Build optimized context before each language-model call."""

    def __init__(self, name: str, llm: HelloAgentsLLM, **kwargs):
        super().__init__(
            name=name,
            llm=llm,
            system_prompt=kwargs.get("system_prompt", ""),
        )

        memory_tool = kwargs.get("memory_tool")
        rag_tool = kwargs.get("rag_tool")
        if (memory_tool is None) != (rag_tool is None):
            raise ValueError("memory_tool and rag_tool must be provided together.")
        if memory_tool is None:
            memory_tool, rag_tool = _build_context_tools(
                user_id=kwargs.get("user_id", "default"),
                knowledge_base_path=kwargs.get("knowledge_base_path", "./kb"),
            )
        self.memory_tool = memory_tool
        self.rag_tool = rag_tool
        self.context_builder = ContextBuilder(
            memory_tool=self.memory_tool,
            rag_tool=self.rag_tool,
            config=ContextConfig(max_tokens=4000),
        )
        self.conversation_history: list[Message] = []

    def run(self, user_input: str) -> str:
        """Build optimized context, call the model, and record the interaction."""
        optimized_context = self.context_builder.build(
            user_query=user_input,
            conversation_history=self.conversation_history,
            system_instructions=self.system_prompt,
        )

        messages = [
            {"role": "system", "content": optimized_context},
            {"role": "user", "content": user_input},
        ]
        response = self.llm.invoke(messages)

        now = datetime.now(timezone.utc)
        self.conversation_history.append(
            Message(content=user_input, role="user", timestamp=now)
        )
        self.conversation_history.append(
            Message(content=response, role="assistant", timestamp=now)
        )

        self.memory_tool.run(
            {
                "action": "add",
                "content": f"Q: {user_input}\nA: {response[:200]}...",
                "memory_type": "episodic",
                "importance": 0.6,
            }
        )
        return response
