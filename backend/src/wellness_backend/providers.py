"""Safe application adapter over the existing HelloAgents provider mechanisms."""

from __future__ import annotations

import logging
import math
from collections.abc import Iterable, Sequence
from threading import Lock
from time import monotonic
from typing import Any, Literal

from hello_agents_framework.core.llm import HelloAgentsLLM
from hello_agents_framework.memory.embedding import OpenAICompatibleEmbedding
from openai import APIConnectionError, APIStatusError, APITimeoutError

from .config import SERVICE_TIERS, Settings

logger = logging.getLogger(__name__)


def _token_count(usage: object, name: str) -> int | None:
    """Treat unsupported/malformed usage as unknown, never a cache miss."""
    value = usage.get(name) if isinstance(usage, dict) else getattr(usage, name, None)
    return value if type(value) is int and value >= 0 else None


def _log_chat_usage(response: object, elapsed_ms: int) -> None:
    """Log numeric provider usage only; retain no request or response content."""
    usage = getattr(response, "usage", None)
    prompt = _token_count(usage, "prompt_tokens")
    completion = _token_count(usage, "completion_tokens")
    details = (
        usage.get("prompt_tokens_details")
        if isinstance(usage, dict)
        else getattr(usage, "prompt_tokens_details", None)
    )
    cached = _token_count(details, "cached_tokens")
    if prompt is None or (cached is not None and cached > prompt):
        cached = None
    logger.info(
        "Chat usage: elapsed_ms=%d prompt_tokens=%s "
        "cached_prompt_tokens=%s completion_tokens=%s",
        elapsed_ms,
        prompt,
        cached,
        completion,
    )


class ProviderError(RuntimeError):
    """A public-safe provider failure with no upstream response body."""

    def __init__(
        self,
        message: str,
        *,
        code: Literal[
            "unavailable",
            "connection",
            "timeout",
            "http",
            "invalid_response",
            "incomplete",
            "empty",
            "non_public",
            "profile_format",
            "profile_evidence",
            "profile_deletion",
            "profile_summary",
            "profile_diagnosis",
            "profile_limit",
        ] = "unavailable",
        status_code: int | None = None,
        reason: Literal[
            "replacement_target", "unsafe_anchor", "unsupported_anchor", "rewrite_scope"
        ]
        | None = None,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.status_code = status_code
        self.reason = reason

    @property
    def planning_fallback_allowed(self) -> bool:
        """Optional planning may degrade; configuration/auth errors must stop work."""
        return self.code in {
            "unavailable",
            "connection",
            "timeout",
            "invalid_response",
            "incomplete",
            "empty",
            "non_public",
        } or (
            self.code == "http"
            and self.status_code is not None
            and (self.status_code in {408, 429} or self.status_code >= 500)
        )


class OpenAICompatibleProvider:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self._llm: HelloAgentsLLM | None = None
        self._embedder: OpenAICompatibleEmbedding | None = None
        self._client_lock = Lock()

    def embed(self, texts: Sequence[str]) -> list[list[float]]:
        self.settings.require_model_configuration()
        if not texts:
            return []
        try:
            if self._embedder is None:
                # Lock initialization only; provider requests must remain concurrent.
                with self._client_lock:
                    if self._embedder is None:
                        self._embedder = OpenAICompatibleEmbedding(
                            model=self.settings.embedding_model,
                            api_key=self.settings.embedding_api_key,
                            base_url=self.settings.embedding_base_url,
                            dimension=self.settings.vector_size,
                            timeout=self.settings.request_timeout_seconds,
                        )
            vectors = self._embedder.embed_many(texts, batch_size=10)
            if len(vectors) != len(texts) or any(
                len(vector) != self.settings.vector_size
                or any(not math.isfinite(value) for value in vector)
                for vector in vectors
            ):
                raise ProviderError("Embedding provider returned invalid vectors.")
            return vectors
        except APIStatusError as error:
            raise ProviderError(
                f"Embedding request failed (HTTP {error.status_code})."
            ) from error
        except Exception as error:
            raise ProviderError(
                "Embedding service unavailable; check server configuration."
            ) from error

    def embed_batches(
        self, texts: Sequence[str], batch_size: int = 10
    ) -> list[list[float]]:
        if not 1 <= batch_size <= 10:
            raise ValueError("Embedding batch size must be between 1 and 10.")
        return [
            vector
            for start in range(0, len(texts), batch_size)
            for vector in self.embed(texts[start : start + batch_size])
        ]

    def chat(
        self, messages: Iterable[dict[str, Any]], *, extended_timeout: bool = False
    ) -> str:
        self.settings.require_model_configuration(embedding=False)
        try:
            if self._llm is None:
                with self._client_lock:
                    if self._llm is None:
                        self._llm = HelloAgentsLLM(
                            model=self.settings.llm_model,
                            api_key=self.settings.llm_api_key,
                            base_url=self.settings.llm_base_url,
                        )
            client = self._llm.client.with_options(
                max_retries=0,
                timeout=self.settings.request_timeout_seconds
                * (2 if extended_timeout else 1),
            )
            options = (
                {"reasoning_effort": self.settings.llm_reasoning_effort}
                if self.settings.llm_reasoning_effort
                else {"temperature": 0.2}
            )
            if self.settings.llm_service_tier is not None:
                options["service_tier"] = self.settings.llm_service_tier
            request_started = monotonic()
            response = client.chat.completions.create(
                model=self._llm.model,
                messages=list(messages),
                stream=False,
                **options,
            )
            if self.settings.llm_service_tier is not None:
                served_tier = getattr(response, "service_tier", None)
                logger.info(
                    "Chat service tier: requested=%s served=%s",
                    self.settings.llm_service_tier,
                    served_tier
                    if isinstance(served_tier, str) and served_tier in SERVICE_TIERS
                    else None,
                )
            choices = getattr(response, "choices", None)
            if not isinstance(choices, list) or not choices:
                raise ProviderError(
                    "Model returned an invalid response.", code="invalid_response"
                )
            choice = choices[0]
            if choice.finish_reason not in {"stop", None}:
                raise ProviderError(
                    "Model did not return a complete answer.", code="incomplete"
                )
            message = getattr(choice, "message", None)
            if message is None:
                raise ProviderError(
                    "Model returned an invalid response.", code="invalid_response"
                )
            content = getattr(message, "content", None)
            if not isinstance(content, str) or not content.strip():
                raise ProviderError("Model returned an empty answer.", code="empty")
            content = content.strip()
            if content.startswith("<think>"):
                if "</think>" not in content:
                    raise ProviderError(
                        "Model did not return a public answer.", code="non_public"
                    )
                content = content.split("</think>", 1)[1].strip()
            if not content:
                raise ProviderError("Model returned an empty answer.", code="empty")
            _log_chat_usage(response, round((monotonic() - request_started) * 1000))
            return content
        except APITimeoutError as error:
            raise ProviderError(
                "Answer timed out; no automatic retry was made.", code="timeout"
            ) from error
        except APIConnectionError as error:
            raise ProviderError(
                "Chat connection unavailable; try again later.", code="connection"
            ) from error
        except APIStatusError as error:
            raise ProviderError(
                f"Chat request failed (HTTP {error.status_code}).",
                code="http",
                status_code=error.status_code,
            ) from error
        except ProviderError:
            raise
        except Exception as error:
            raise ProviderError(
                "Chat service unavailable; check server configuration."
            ) from error

    def close(self) -> None:
        if self._llm is not None:
            self._llm.client.close()
        if self._embedder is not None:
            self._embedder._client.close()
