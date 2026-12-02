"""Long-running project assistant with NoteTool-backed context."""

from __future__ import annotations

import hashlib
import logging
import re
import unicodedata
from datetime import datetime, timezone
from typing import Any

from ..context import ContextBuilder, ContextConfig, ContextPacket, count_tokens
from ..core.llm import create_llm_client_from_env
from ..core.message import Message
from ..tools import MemoryTool, NoteTool, RAGTool
from .context_aware_agent import _build_context_tools
from .simple_agent import SimpleAgent


logger = logging.getLogger(__name__)

PROJECT_NAME_PATTERN = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
NOTE_TYPES_FOR_PRIORITY = ("blocker", "task_state", "action")
MAX_RETRIEVED_NOTES = 20
MAX_CONVERSATION_MESSAGES = 10


class ProjectAssistant(SimpleAgent):
    """Build each project turn from notes, memory, RAG, and recent history."""

    def __init__(self, name: str, project_name: str, **kwargs: Any) -> None:
        normalized_project = self._project_name(project_name)
        llm = kwargs.get("llm") or create_llm_client_from_env()
        super().__init__(name=name, llm=llm, system_prompt="")

        memory_supplied = "memory_tool" in kwargs
        rag_supplied = "rag_tool" in kwargs
        memory_tool = kwargs.get("memory_tool")
        rag_tool = kwargs.get("rag_tool")
        if rag_supplied and not memory_supplied:
            raise ValueError("rag_tool requires an explicit memory_tool.")
        if not memory_supplied:
            memory_tool, rag_tool = _build_context_tools(
                user_id=normalized_project,
                knowledge_base_path=kwargs.get(
                    "knowledge_base_path",
                    f"./{normalized_project}_kb",
                ),
                namespace=f"chapter9_project_{normalized_project}",
            )
        elif memory_tool is None:
            raise ValueError("memory_tool must not be None when supplied.")

        self.project_name = normalized_project
        self.memory_tool: MemoryTool = memory_tool
        self.rag_tool: RAGTool | None = rag_tool
        self.note_tool = kwargs.get("note_tool") or NoteTool(
            workspace=kwargs.get(
                "note_workspace",
                f"./{normalized_project}_notes",
            )
        )
        self.context_builder = ContextBuilder(
            memory_tool=self.memory_tool,
            rag_tool=self.rag_tool,
            config=kwargs.get("context_config") or ContextConfig(max_tokens=4000),
        )
        self.conversation_history: list[Message] = []
        self.last_note_write: dict[str, str] | None = None

    def run(self, user_input: str, note_as_action: bool = False) -> str:
        """Retrieve project state, call the model, and optionally persist the turn."""
        query = self._required_text(user_input, "user_input")
        if not isinstance(note_as_action, bool):
            raise TypeError("note_as_action must be a boolean.")

        relevant_notes = self._retrieve_relevant_notes(query)
        note_packets = self._notes_to_packets(relevant_notes)
        context = self.context_builder.build(
            user_query=query,
            conversation_history=self.conversation_history,
            system_instructions=self._build_system_instructions(),
            additional_packets=note_packets,
        )
        response = self.llm.invoke(
            [
                {"role": "system", "content": context},
                {"role": "user", "content": query},
            ]
        )

        self.last_note_write = None
        if note_as_action:
            try:
                self.last_note_write = self._save_as_note(query, response)
            except Exception as error:
                logger.warning("project note persistence failed: %s", type(error).__name__)
                self.last_note_write = {"action": "failed", "note_id": ""}

        self._update_history(query, response)
        return response

    def _retrieve_relevant_notes(
        self,
        query: str,
        limit: int = 3,
    ) -> list[dict[str, Any]]:
        if isinstance(limit, bool) or not isinstance(limit, int):
            raise TypeError("limit must be an integer.")
        if not 1 <= limit <= MAX_RETRIEVED_NOTES:
            raise ValueError(
                f"limit must be between 1 and {MAX_RETRIEVED_NOTES}."
            )

        try:
            candidates: list[dict[str, Any]] = []
            for note_type in NOTE_TYPES_FOR_PRIORITY:
                listed = self.note_tool.run(
                    {
                        "action": "list",
                        "note_type": note_type,
                        "limit": 2 if note_type != "task_state" else 1,
                    }
                )
                if not isinstance(listed, list):
                    raise TypeError("NoteTool list must return a list.")
                for metadata in listed:
                    note_id = self._required_text(metadata.get("id"), "note_id")
                    candidates.append(self._read_note_record(note_id))

            searched = self.note_tool.run(
                {"action": "search", "query": query, "limit": limit}
            )
            if not isinstance(searched, list):
                raise TypeError("NoteTool search must return a list.")
            candidates.extend(searched)

            deduplicated: dict[str, dict[str, Any]] = {}
            for note in candidates:
                note_id = self._required_text(note.get("note_id"), "note_id")
                deduplicated.setdefault(note_id, note)
            return list(deduplicated.values())[:limit]
        except Exception as error:
            logger.warning("project note retrieval failed: %s", type(error).__name__)
            return []

    def _read_note_record(self, note_id: str) -> dict[str, Any]:
        record = self.note_tool.run({"action": "read", "note_id": note_id})
        if not isinstance(record, dict):
            raise TypeError("NoteTool read must return a dictionary.")
        metadata = record.get("metadata")
        content = record.get("content")
        if not isinstance(metadata, dict) or not isinstance(content, str):
            raise TypeError("NoteTool read returned an invalid record.")
        return {
            "note_id": note_id,
            "title": metadata.get("title", ""),
            "type": metadata.get("type", "general"),
            "tags": list(metadata.get("tags", [])),
            "content": content,
            "updated_at": metadata.get("updated_at", ""),
        }

    def _notes_to_packets(
        self,
        notes: list[dict[str, Any]],
    ) -> list[ContextPacket]:
        packets: list[ContextPacket] = []
        for note in notes:
            note_id = self._required_text(note.get("note_id"), "note_id")
            title = self._required_text(note.get("title"), "title")
            content = self._required_text(note.get("content"), "content")
            note_type = self._required_text(note.get("type"), "type")
            timestamp = datetime.fromisoformat(
                self._required_text(note.get("updated_at"), "updated_at")
            )
            if timestamp.tzinfo is None or timestamp.utcoffset() is None:
                raise ValueError("note updated_at must include timezone information.")
            packet_content = f"[Note {note_id}: {title}]\n{content}"
            relevance = 1.0 if note_type == "blocker" else 0.85
            packets.append(
                ContextPacket(
                    content=packet_content,
                    timestamp=timestamp,
                    token_count=count_tokens(packet_content),
                    relevance_score=relevance,
                    metadata={
                        "type": "note",
                        "note_type": note_type,
                        "note_id": note_id,
                    },
                )
            )
        return packets

    def _save_as_note(
        self,
        user_input: str,
        response: str,
        note_type: str | None = None,
    ) -> dict[str, str]:
        note_type = note_type or self._classify_note_type(user_input)
        interaction_tag = self._interaction_tag(user_input)
        tags = [self.project_name, "auto_generated", interaction_tag]
        title = user_input[:30] + ("..." if len(user_input) > 30 else "")
        content = f"## Question\n{user_input}\n\n## Analysis\n{response}"

        listed = self.note_tool.run(
            {"action": "list", "note_type": note_type, "limit": 100}
        )
        if not isinstance(listed, list):
            raise TypeError("NoteTool list must return a list.")
        existing = next(
            (
                metadata
                for metadata in listed
                if interaction_tag in metadata.get("tags", [])
            ),
            None,
        )
        if existing is None:
            note_id = self.note_tool.run(
                {
                    "action": "create",
                    "title": title,
                    "content": content,
                    "note_type": note_type,
                    "tags": tags,
                }
            )
            if not isinstance(note_id, str):
                raise TypeError("NoteTool create must return a note ID.")
            return {"action": "created", "note_id": note_id}

        note_id = self._required_text(existing.get("id"), "note_id")
        record = self._read_note_record(note_id)
        existing_content = self._required_text(record.get("content"), "content")
        if self._normalize_text(response) in self._normalize_text(existing_content):
            return {"action": "ignored", "note_id": note_id}

        revision_time = datetime.now(timezone.utc).isoformat()
        merged_content = (
            f"{existing_content.rstrip()}\n\n---\n\n"
            f"## Revision {revision_time}\n{response}"
        )
        self.note_tool.run(
            {
                "action": "update",
                "note_id": note_id,
                "title": title,
                "content": merged_content,
                "note_type": note_type,
                "tags": tags,
            }
        )
        return {"action": "merged", "note_id": note_id}

    def _build_system_instructions(self) -> str:
        return f"""你是 {self.project_name} 项目的长期助手。

你的职责:
1. 基于历史笔记提供连贯的建议
2. 追踪项目进展和待解决问题
3. 在回答时引用相关的历史笔记
4. 提供具体、可操作的下一步建议

注意:
- 优先关注标记为 blocker 的问题
- 在建议中说明依据来源(笔记、记忆或知识库)
- 保持对项目整体进度的认识"""

    def _update_history(self, user_input: str, response: str) -> None:
        now = datetime.now(timezone.utc)
        self.conversation_history.append(
            Message(content=user_input, role="user", timestamp=now)
        )
        self.conversation_history.append(
            Message(content=response, role="assistant", timestamp=now)
        )
        if len(self.conversation_history) > MAX_CONVERSATION_MESSAGES:
            self.conversation_history = self.conversation_history[
                -MAX_CONVERSATION_MESSAGES:
            ]

    @staticmethod
    def _classify_note_type(user_input: str) -> str:
        lowered = user_input.casefold()
        if any(term in lowered for term in ("问题", "阻塞", "冲突", "blocker", "error")):
            return "blocker"
        if any(term in lowered for term in ("计划", "下一步", "action", "next step")):
            return "action"
        return "conclusion"

    @classmethod
    def _interaction_tag(cls, user_input: str) -> str:
        digest = hashlib.sha256(cls._normalize_text(user_input).encode("utf-8"))
        return f"interaction_{digest.hexdigest()[:16]}"

    @staticmethod
    def _normalize_text(text: str) -> str:
        normalized = unicodedata.normalize("NFKC", text).casefold()
        normalized = re.sub(r"[-‐‑‒–—]+", " ", normalized)
        return " ".join(normalized.split())

    @staticmethod
    def _project_name(value: Any) -> str:
        if not isinstance(value, str):
            raise TypeError("project_name must be a string.")
        normalized = value.strip()
        if not PROJECT_NAME_PATTERN.fullmatch(normalized):
            raise ValueError(
                "project_name must contain only letters, numbers, underscores, or hyphens."
            )
        return normalized

    @staticmethod
    def _required_text(value: Any, name: str) -> str:
        if not isinstance(value, str):
            raise TypeError(f"{name} must be a string.")
        normalized = value.strip()
        if not normalized:
            raise ValueError(f"{name} must not be empty.")
        return normalized


__all__ = ["ProjectAssistant"]
