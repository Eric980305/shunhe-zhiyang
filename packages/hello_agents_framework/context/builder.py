"""Build bounded model context with a deterministic GSSC pipeline."""

from __future__ import annotations

import logging
import math
import re
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import datetime, timezone
from functools import lru_cache
from typing import Any, Protocol

from ..core.message import Message


logger = logging.getLogger(__name__)

_ASCII_TERM = re.compile(r"[a-z0-9_]+")
_CJK_SPAN = re.compile(r"[\u3400-\u4dbf\u4e00-\u9fff]+")
_SYSTEM_TYPES = {"instructions", "system_instruction"}
_STATE_TYPES = {"task_state"}
_EVIDENCE_TYPES = {
    "knowledge",
    "knowledge_base",
    "rag_result",
    "retrieval",
    "tool_result",
}


class _ContextSource(Protocol):
    def run(self, parameters: Mapping[str, Any]) -> str: ...


@lru_cache(maxsize=1)
def _cl100k_encoding() -> Any | None:
    try:
        import tiktoken

        return tiktoken.get_encoding("cl100k_base")
    except (ImportError, ValueError):
        return None


def count_tokens(text: str) -> int:
    """Count tokens with cl100k_base, or use a conservative local fallback."""
    if not isinstance(text, str):
        raise TypeError("text must be a string.")
    if not text:
        return 0
    encoding = _cl100k_encoding()
    if encoding is not None:
        return len(encoding.encode(text))

    cjk_count = sum(1 for character in text if "\u3400" <= character <= "\u9fff")
    non_cjk_count = len(text) - cjk_count
    return max(1, cjk_count + math.ceil(non_cjk_count / 4))


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


@dataclass(slots=True)
class ContextPacket:
    """One candidate context item and its selection metadata."""

    content: str
    timestamp: datetime = field(default_factory=_utc_now)
    token_count: int = 0
    relevance_score: float | None = None
    metadata: dict[str, Any] = field(default_factory=dict)

    def __post_init__(self) -> None:
        if not isinstance(self.content, str) or not self.content.strip():
            raise ValueError("content must not be empty.")
        self.content = self.content.strip()
        if not isinstance(self.timestamp, datetime):
            raise TypeError("timestamp must be a datetime.")
        if self.timestamp.tzinfo is None or self.timestamp.utcoffset() is None:
            raise ValueError("timestamp must include timezone information.")
        if isinstance(self.token_count, bool) or not isinstance(self.token_count, int):
            raise TypeError("token_count must be an integer.")
        if self.token_count < 0:
            raise ValueError("token_count must not be negative.")
        if self.relevance_score is not None:
            if isinstance(self.relevance_score, bool) or not isinstance(
                self.relevance_score, (int, float)
            ):
                raise TypeError("relevance_score must be a number or None.")
            if not 0.0 <= float(self.relevance_score) <= 1.0:
                raise ValueError("relevance_score must be between 0.0 and 1.0.")
            self.relevance_score = float(self.relevance_score)
        if not isinstance(self.metadata, dict):
            raise TypeError("metadata must be a dictionary.")
        self.metadata = dict(self.metadata)
        if self.token_count == 0:
            self.token_count = count_tokens(self.content)


@dataclass(slots=True)
class ContextConfig:
    """Selection weights and the input-context token budget."""

    max_tokens: int = 3000
    reserve_ratio: float = 0.2
    min_relevance: float = 0.1
    enable_compression: bool = True
    recency_weight: float = 0.3
    relevance_weight: float = 0.7

    def __post_init__(self) -> None:
        if isinstance(self.max_tokens, bool) or not isinstance(self.max_tokens, int):
            raise TypeError("max_tokens must be an integer.")
        if self.max_tokens <= 0:
            raise ValueError("max_tokens must be positive.")
        for name in (
            "reserve_ratio",
            "min_relevance",
            "recency_weight",
            "relevance_weight",
        ):
            value = getattr(self, name)
            if isinstance(value, bool) or not isinstance(value, (int, float)):
                raise TypeError(f"{name} must be a number.")
            setattr(self, name, float(value))
        if not 0.0 <= self.reserve_ratio < 1.0:
            raise ValueError("reserve_ratio must be between 0.0 and 1.0 (exclusive).")
        if not 0.0 <= self.min_relevance <= 1.0:
            raise ValueError("min_relevance must be between 0.0 and 1.0.")
        if not 0.0 <= self.recency_weight <= 1.0:
            raise ValueError("recency_weight must be between 0.0 and 1.0.")
        if not 0.0 <= self.relevance_weight <= 1.0:
            raise ValueError("relevance_weight must be between 0.0 and 1.0.")
        if not math.isclose(
            self.recency_weight + self.relevance_weight,
            1.0,
            abs_tol=1e-9,
        ):
            raise ValueError("recency_weight + relevance_weight must equal 1.0.")
        if not isinstance(self.enable_compression, bool):
            raise TypeError("enable_compression must be a boolean.")
        if self.available_tokens < 1:
            raise ValueError("the reserved generation budget leaves no input tokens.")

    @property
    def available_tokens(self) -> int:
        """Return the input budget after reserving generation capacity."""
        return int(self.max_tokens * (1.0 - self.reserve_ratio))


class ContextBuilder:
    """Gather, select, structure, and budget context for one model call."""

    def __init__(
        self,
        memory_tool: _ContextSource | None = None,
        rag_tool: _ContextSource | None = None,
        config: ContextConfig | None = None,
        *,
        token_counter: Callable[[str], int] = count_tokens,
    ) -> None:
        if not callable(token_counter):
            raise TypeError("token_counter must be callable.")
        self.memory_tool = memory_tool
        self.rag_tool = rag_tool
        self.config = config or ContextConfig()
        self._count_tokens = token_counter

    def build(
        self,
        user_query: str,
        conversation_history: Sequence[Message] | None = None,
        system_instructions: str | None = None,
        additional_packets: Sequence[ContextPacket] | None = None,
    ) -> str:
        """Return one structured context string within the configured budget."""
        query = self._required_text(user_query, "user_query")
        instructions = self._optional_text(system_instructions, "system_instructions")
        history = self._messages(conversation_history or ())
        packets = self._gather(
            user_query=query,
            conversation_history=history,
            system_instructions=instructions,
            additional_packets=self._packets(additional_packets or ()),
        )
        selected = self._select(packets, query)
        structured = self._structure(selected, query)
        final_context = self._compress(structured)
        logger.debug(
            "context built: gathered=%d selected=%d tokens=%d budget=%d",
            len(packets),
            len(selected),
            self._validated_token_count(final_context),
            self.config.available_tokens,
        )
        return final_context

    def _gather(
        self,
        user_query: str,
        conversation_history: Sequence[Message],
        system_instructions: str | None,
        additional_packets: Sequence[ContextPacket],
    ) -> list[ContextPacket]:
        packets: list[ContextPacket] = []
        if system_instructions is not None:
            packets.append(
                self._packet(
                    system_instructions,
                    relevance_score=1.0,
                    metadata={"type": "system_instruction"},
                )
            )

        if self.memory_tool is not None:
            try:
                result = self.memory_tool.run(
                    {
                        "action": "search",
                        "query": user_query,
                        "limit": 5,
                        "min_importance": 0.3,
                    }
                )
                if self._has_results(result, "未找到相关记忆"):
                    packets.append(
                        self._packet(
                            result,
                            relevance_score=0.6,
                            metadata={"type": "related_memory"},
                        )
                    )
            except Exception as error:
                logger.warning(
                    "context memory retrieval failed: %s", type(error).__name__
                )

        if self.rag_tool is not None:
            try:
                result = self.rag_tool.run(
                    {
                        "action": "search",
                        "query": user_query,
                        "limit": 5,
                        "min_score": 0.3,
                    }
                )
                if self._has_results(result, "未找到相关知识", "错误"):
                    packets.append(
                        self._packet(
                            result,
                            relevance_score=0.8,
                            metadata={"type": "knowledge_base"},
                        )
                    )
            except Exception as error:
                logger.warning("context RAG retrieval failed: %s", type(error).__name__)

        for history_order, message in enumerate(conversation_history[-5:]):
            packets.append(
                self._packet(
                    f"{message.role}: {message.content}",
                    timestamp=message.timestamp,
                    relevance_score=0.6,
                    metadata={
                        "type": "conversation_history",
                        "role": message.role,
                        "history_order": history_order,
                    },
                )
            )

        packets.extend(additional_packets)
        return packets

    def _select(
        self,
        packets: Sequence[ContextPacket],
        user_query: str,
    ) -> list[ContextPacket]:
        now = _utc_now()
        system_packets: list[ContextPacket] = []
        scored_packets: list[tuple[float, datetime, ContextPacket]] = []

        for packet in packets:
            normalized = replace(
                packet,
                token_count=self._validated_token_count(packet.content),
                metadata=dict(packet.metadata),
            )
            packet_type = normalized.metadata.get("type")
            if packet_type in _SYSTEM_TYPES:
                system_packets.append(normalized)
                continue

            relevance = (
                normalized.relevance_score
                if normalized.relevance_score is not None
                else self._calculate_relevance(normalized.content, user_query)
            )
            if relevance < self.config.min_relevance:
                continue
            normalized = replace(normalized, relevance_score=relevance)
            recency = self._calculate_recency(normalized.timestamp, now)
            score = (
                self.config.relevance_weight * relevance
                + self.config.recency_weight * recency
            )
            scored_packets.append((score, normalized.timestamp, normalized))

        selected = list(system_packets)
        mandatory_context = self._structure(selected, user_query)
        mandatory_tokens = self._validated_token_count(mandatory_context)
        if mandatory_tokens > self.config.available_tokens:
            raise ValueError(
                "system instructions, task, and output contract exceed the input budget."
            )

        scored_packets.sort(key=lambda item: (item[0], item[1]), reverse=True)
        for _, _, packet in scored_packets:
            trial = [*selected, packet]
            # Candidate sets are deliberately small; exact final-form accounting is
            # safer than maintaining a second approximate header budget.
            if (
                self._validated_token_count(self._structure(trial, user_query))
                <= self.config.available_tokens
            ):
                selected.append(packet)
        return selected

    def _structure(
        self,
        selected_packets: Sequence[ContextPacket],
        user_query: str,
    ) -> str:
        system = [
            packet.content
            for packet in selected_packets
            if packet.metadata.get("type") in _SYSTEM_TYPES
        ]
        state = [
            packet.content
            for packet in selected_packets
            if packet.metadata.get("type") in _STATE_TYPES
        ]
        evidence = [
            packet.content
            for packet in selected_packets
            if packet.metadata.get("type") in _EVIDENCE_TYPES
        ]
        history_packets = sorted(
            (
                packet
                for packet in selected_packets
                if packet.metadata.get("type")
                in {"conversation_history", "history"}
            ),
            key=lambda packet: int(packet.metadata.get("history_order", 0)),
        )
        history = [
            packet.content
            for packet in history_packets
        ]
        other_context = [
            packet.content
            for packet in selected_packets
            if packet.metadata.get("type")
            not in (_SYSTEM_TYPES | _STATE_TYPES | _EVIDENCE_TYPES)
            and packet.metadata.get("type")
            not in {"conversation_history", "history"}
        ]
        context = [*history, *other_context]

        sections: list[str] = []
        if system:
            sections.append("[Role & Policies]\n" + "\n".join(system))
        sections.append(f"[Task]\n{user_query}")
        if state:
            sections.append("[State]\n" + "\n---\n".join(state))
        if evidence:
            sections.append("[Evidence]\n" + "\n---\n".join(evidence))
        if context:
            sections.append("[Context]\n" + "\n".join(context))
        sections.append("[Output]\n请基于以上信息,提供准确、有据的回答。")
        return "\n\n".join(sections)

    def _compress(self, context: str) -> str:
        """Truncate an unexpectedly oversized final context as a last resort."""
        token_count = self._validated_token_count(context)
        if token_count <= self.config.available_tokens:
            return context
        if not self.config.enable_compression:
            raise ValueError("structured context exceeds the input budget.")

        marker = "\n[... 内容已压缩 ...]"
        marker_tokens = self._validated_token_count(marker)
        content_budget = max(self.config.available_tokens - marker_tokens, 0)
        compressed = self._truncate_text(context, content_budget)
        result = compressed + marker if compressed else marker.strip()
        while (
            compressed
            and self._validated_token_count(result) > self.config.available_tokens
        ):
            content_budget -= 1
            compressed = self._truncate_text(context, max(content_budget, 0))
            result = compressed + marker if compressed else marker.strip()
        if self._validated_token_count(result) <= self.config.available_tokens:
            return result
        return self._truncate_text(context, self.config.available_tokens)

    def _truncate_text(self, text: str, max_tokens: int) -> str:
        """Return the longest text prefix that fits the supplied token budget."""
        if not isinstance(text, str):
            raise TypeError("text must be a string.")
        if isinstance(max_tokens, bool) or not isinstance(max_tokens, int):
            raise TypeError("max_tokens must be an integer.")
        if max_tokens < 0:
            raise ValueError("max_tokens must not be negative.")
        if self._validated_token_count(text) <= max_tokens:
            return text

        low, high = 0, len(text)
        while low < high:
            midpoint = (low + high + 1) // 2
            if self._validated_token_count(text[:midpoint]) <= max_tokens:
                low = midpoint
            else:
                high = midpoint - 1
        candidate = text[:low].rstrip()
        while candidate and self._validated_token_count(candidate) > max_tokens:
            candidate = candidate[:-1].rstrip()
        return candidate

    def _packet(
        self,
        content: str,
        *,
        timestamp: datetime | None = None,
        relevance_score: float | None = None,
        metadata: dict[str, Any] | None = None,
    ) -> ContextPacket:
        normalized = self._required_text(content, "context source result")
        return ContextPacket(
            content=normalized,
            timestamp=timestamp or _utc_now(),
            token_count=self._validated_token_count(normalized),
            relevance_score=relevance_score,
            metadata=dict(metadata or {}),
        )

    def _validated_token_count(self, text: str) -> int:
        value = self._count_tokens(text)
        if isinstance(value, bool) or not isinstance(value, int):
            raise TypeError("token_counter must return an integer.")
        if value < 0:
            raise ValueError("token_counter must not return a negative value.")
        return value

    @staticmethod
    def _calculate_relevance(content: str, query: str) -> float:
        query_terms = ContextBuilder._terms(query)
        if not query_terms:
            return 0.0
        content_terms = ContextBuilder._terms(content)
        return len(query_terms & content_terms) / len(query_terms)

    @staticmethod
    def _calculate_recency(timestamp: datetime, now: datetime) -> float:
        age_hours = max((now - timestamp).total_seconds(), 0.0) / 3600.0
        return math.exp(-math.log(2.0) * age_hours / 24.0)

    @staticmethod
    def _terms(text: str) -> set[str]:
        normalized = text.casefold()
        terms = set(_ASCII_TERM.findall(normalized))
        for span in _CJK_SPAN.findall(normalized):
            if len(span) == 1:
                terms.add(span)
            else:
                terms.update(span[index : index + 2] for index in range(len(span) - 1))
        return terms

    @staticmethod
    def _has_results(result: Any, *empty_markers: str) -> bool:
        if not isinstance(result, str):
            raise TypeError("context source tools must return text.")
        normalized = result.strip()
        return bool(normalized) and not any(
            normalized.startswith(marker) for marker in empty_markers
        )

    @staticmethod
    def _required_text(value: Any, name: str) -> str:
        if not isinstance(value, str):
            raise TypeError(f"{name} must be a string.")
        normalized = value.strip()
        if not normalized:
            raise ValueError(f"{name} must not be empty.")
        return normalized

    @staticmethod
    def _optional_text(value: Any, name: str) -> str | None:
        if value is None:
            return None
        if not isinstance(value, str):
            raise TypeError(f"{name} must be a string or None.")
        return value.strip() or None

    @staticmethod
    def _messages(values: Sequence[Message]) -> list[Message]:
        messages = list(values)
        if any(not isinstance(message, Message) for message in messages):
            raise TypeError("conversation_history must contain Message instances.")
        return messages

    @staticmethod
    def _packets(values: Sequence[ContextPacket]) -> list[ContextPacket]:
        packets = list(values)
        if any(not isinstance(packet, ContextPacket) for packet in packets):
            raise TypeError("additional_packets must contain ContextPacket instances.")
        return packets
