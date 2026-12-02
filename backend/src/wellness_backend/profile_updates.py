"""Independent bounded profile work; failures never propagate into chat answers."""

from __future__ import annotations

import logging

from .answer_pool import AnswerCapacityError, AnswerPool
from .auth import AccountStore
from .health_memory import generate_health_profile
from .providers import OpenAICompatibleProvider, ProviderError

logger = logging.getLogger(__name__)


class ProfileUpdates:
    def __init__(
        self,
        accounts: AccountStore,
        provider: OpenAICompatibleProvider,
        capacity: int,
        timeout_seconds: int,
    ) -> None:
        self.accounts = accounts
        self.provider = provider
        # ponytail: serialize merges; use per-owner queues if throughput requires.
        self.pool = AnswerPool(1, capacity, timeout_seconds)

    def submit(
        self,
        user_id: str,
        data: dict,
        revision: int | None = None,
        generation: int | None = None,
    ) -> str:
        try:
            self.pool.reserve(user_id)
        except AnswerCapacityError:
            if generation is not None:
                identifier = self.accounts.enqueue_health_update(
                    user_id, data, revision, generation
                )
                self.accounts.finish_health_update(identifier, user_id)
            raise
        try:
            identifier = self.accounts.enqueue_health_update(
                user_id, data, revision, generation
            )
        except Exception:
            self.pool.release(user_id)
            raise

        def fail(_: str) -> None:
            self.accounts.finish_health_update(identifier, user_id)

        def work() -> None:
            started = self.accounts.start_health_update(identifier, user_id)
            if started is None:
                return
            payload, memory = started
            try:
                notes = generate_health_profile(self.provider, memory, payload)
                self.accounts.finish_health_update(
                    identifier,
                    user_id,
                    state="completed",
                    notes=notes,
                    revision=memory["revision"],
                )
            except Exception as error:
                logger.warning(
                    "Profile processing unavailable: "
                    "stage=profile code=%s cause=%s status=%s reason=%s",
                    error.code if isinstance(error, ProviderError) else "unexpected",
                    type(error.__cause__ or error).__name__,
                    error.status_code if isinstance(error, ProviderError) else None,
                    error.reason if isinstance(error, ProviderError) else None,
                )
                fail("")

        try:
            self.pool.submit(user_id, identifier, work, fail)
        except Exception:
            try:
                fail("")
            finally:
                self.pool.release(user_id)
            raise
        return identifier

    def close(self) -> None:
        self.pool.close()
