"""Bound paid work separately from the API's shared database/file thread pool."""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Callable
from concurrent.futures import Future, ThreadPoolExecutor
from threading import BoundedSemaphore, Lock
from time import monotonic

logger = logging.getLogger(__name__)
SHUTDOWN_NOTICE = "服务关闭，排队任务未执行 / Server stopped before execution."
EXPIRED_NOTICE = "排队超时，未调用模型 / Queue expired before model execution."
FAILED_NOTICE = "回答任务未完成 / Answer task could not complete."


def _wake_observer(observer: asyncio.Future[None]) -> None:
    if not observer.done():
        observer.set_result(None)


class AnswerCapacityError(RuntimeError):
    def __init__(self, message: str, status_code: int = 429) -> None:
        super().__init__(message)
        self.status_code = status_code


class AnswerPool:
    """One-process admission and FIFO execution, with at most two jobs per account.

    Reserve before persisting a turn; either submit it or release the reservation.
    Dedicated threads isolate slow model calls from login/history/status requests.
    """

    def __init__(self, workers: int, capacity: int, timeout_seconds: int) -> None:
        self.capacity = capacity
        self.timeout_seconds = timeout_seconds
        self.executor = ThreadPoolExecutor(
            max_workers=workers, thread_name_prefix="wellness-answer"
        )
        self.slots = BoundedSemaphore(workers)
        self.lock = Lock()
        self.users: dict[str, int] = {}
        self.waiting: dict[str, float] = {}
        self.futures: set[Future[None]] = set()
        self.jobs: dict[str, Future[None]] = {}
        self.observers: dict[str, set[asyncio.Future[None]]] = {}
        self.cancelled: set[str] = set()
        self.closing = False

    def reserve(self, user_id: str, *, synchronous: bool = False) -> None:
        with self.lock:
            if self.closing:
                raise AnswerCapacityError("Answer service is stopping.", 503)
            if self.users.get(user_id, 0) >= 2:
                raise AnswerCapacityError(
                    "Two answers are already pending for this account."
                )
            if sum(self.users.values()) >= self.capacity:
                raise AnswerCapacityError("Answer queue is full; try again later.")
            if synchronous and (self.waiting or not self.slots.acquire(blocking=False)):
                raise AnswerCapacityError(
                    "Answers are busy; use the saved task endpoint."
                )
            self.users[user_id] = self.users.get(user_id, 0) + 1

    def release(self, user_id: str, *, synchronous: bool = False) -> None:
        with self.lock:
            remaining = self.users[user_id] - 1
            if remaining:
                self.users[user_id] = remaining
            else:
                self.users.pop(user_id)
        if synchronous:
            self.slots.release()

    def submit(
        self,
        user_id: str,
        turn_id: str,
        work: Callable[[], None],
        fail: Callable[[str], None],
    ) -> None:
        """Schedule an already persisted turn; caller releases on submission failure."""
        with self.lock:
            if self.closing:
                raise AnswerCapacityError("Answer service is stopping.", 503)
            self.waiting[turn_id] = monotonic()
            try:
                future = self.executor.submit(self._run, turn_id, work, fail)
            except Exception:
                self.waiting.pop(turn_id)
                raise
            self.futures.add(future)
            self.jobs[turn_id] = future

        def completed(result: Future[None]) -> None:
            try:
                if result.cancelled():
                    fail(SHUTDOWN_NOTICE)
            except Exception as error:
                logger.error(
                    "Answer failure persistence unavailable: %s", type(error).__name__
                )
            finally:
                with self.lock:
                    self.waiting.pop(turn_id, None)
                    self.futures.discard(result)
                    self.jobs.pop(turn_id, None)
                    self.cancelled.discard(turn_id)
                self.release(user_id)
                self._notify_observers(turn_id)

        future.add_done_callback(completed)

    async def wait_for_completion(self, turn_id: str, timeout: float) -> bool:
        """Observe paid work without occupying an API thread or cancelling that work."""
        observer = asyncio.get_running_loop().create_future()
        with self.lock:
            job = self.jobs.get(turn_id)
            if job is None or job.done() or len(self.observers.get(turn_id, ())) >= 4:
                return False
            self.observers.setdefault(turn_id, set()).add(observer)
        try:
            await asyncio.wait_for(observer, timeout)
        except TimeoutError:
            pass
        finally:
            with self.lock:
                observers = self.observers.get(turn_id)
                if observers is not None:
                    observers.discard(observer)
                    if not observers:
                        self.observers.pop(turn_id, None)
        return True

    def _notify_observers(self, turn_id: str) -> None:
        with self.lock:
            observers = self.observers.pop(turn_id, ())
        for observer in observers:
            try:
                observer.get_loop().call_soon_threadsafe(_wake_observer, observer)
            except RuntimeError:
                # A disconnected observer may have closed its event loop already.
                pass

    def cancel(self, turn_id: str) -> None:
        """Never release an executing slot early or cancel another job's client."""
        with self.lock:
            future = self.jobs.get(turn_id)
            if future:
                self.cancelled.add(turn_id)
        # Future.cancel invokes callbacks synchronously; do not hold the pool lock.
        if future:
            future.cancel()
        self._notify_observers(turn_id)

    def is_cancelled(self, turn_id: str) -> bool:
        with self.lock:
            return turn_id in self.cancelled

    def _run(
        self, turn_id: str, work: Callable[[], None], fail: Callable[[str], None]
    ) -> None:
        with self.slots:
            with self.lock:
                started = self.waiting.pop(turn_id)
                closing = self.closing
            try:
                if closing:
                    fail(SHUTDOWN_NOTICE)
                elif monotonic() - started > self.timeout_seconds:
                    fail(EXPIRED_NOTICE)
                else:
                    work()
            except Exception as error:
                logger.error("Answer execution unavailable: %s", type(error).__name__)
                fail(FAILED_NOTICE)

    def position(self, turn_id: str) -> int:
        # ponytail: bounded O(capacity); index positions if polling proves costly.
        with self.lock:
            return next(
                (index for index, key in enumerate(self.waiting, 1) if key == turn_id),
                0,
            )

    def close(self) -> None:
        """Reject admission, fail unstarted work, and drain only active model calls."""
        with self.lock:
            self.closing = True
        self.executor.shutdown(wait=True, cancel_futures=True)
