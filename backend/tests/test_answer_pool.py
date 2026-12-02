"""Bounded execution, release, expiration and shutdown without paid providers."""

import threading
import time

import pytest

import wellness_backend.answer_pool as pool_module
from wellness_backend.answer_pool import (
    EXPIRED_NOTICE,
    SHUTDOWN_NOTICE,
    AnswerCapacityError,
    AnswerPool,
)


def wait_for(predicate):
    deadline = time.monotonic() + 5
    while not predicate():
        assert time.monotonic() < deadline, "Pool did not reach the expected state."
        time.sleep(0.005)


def test_bounded_fifo_account_limit_and_capacity_release():
    pool = AnswerPool(2, 6, 30)
    gate = threading.Event()
    lock = threading.Lock()
    started, completed, errors = [], [], []

    def work(identifier):
        with lock:
            started.append(identifier)
        assert gate.wait(5)
        with lock:
            completed.append(identifier)

    try:
        for user, identifier in [("a", "a1"), ("a", "a2"), ("b", "b"), ("c", "c")]:
            pool.reserve(user)
            pool.submit(
                user, identifier, lambda key=identifier: work(key), errors.append
            )
        wait_for(lambda: len(started) == 2)
        assert pool.position("b") == 1 and pool.position("c") == 2
        with pytest.raises(AnswerCapacityError, match="Two answers"):
            pool.reserve("a")
        for user in ("d", "e"):
            pool.reserve(user)
            pool.submit(user, user, lambda key=user: work(key), errors.append)
        with pytest.raises(AnswerCapacityError, match="queue is full"):
            pool.reserve("f")
        with pytest.raises(AnswerCapacityError):
            pool.reserve("sync", synchronous=True)
        assert set(started) == {"a1", "a2"}
        gate.set()
        wait_for(lambda: len(completed) == 6 and not pool.users)
        assert set(completed) == {"a1", "a2", "b", "c", "d", "e"}
        assert errors == []
        pool.reserve("a", synchronous=True)
        pool.release("a", synchronous=True)
    finally:
        gate.set()
        pool.close()


def test_expired_waiter_never_executes_and_releases_capacity(monkeypatch):
    clock = [0.0]
    monkeypatch.setattr(pool_module, "monotonic", lambda: clock[0])
    pool = AnswerPool(1, 2, 10)
    gate, entered = threading.Event(), threading.Event()
    called, failures = [], []

    def active():
        entered.set()
        assert gate.wait(5)

    try:
        pool.reserve("active")
        pool.submit("active", "active", active, failures.append)
        assert entered.wait(2)
        pool.reserve("waiting")
        pool.submit("waiting", "waiting", lambda: called.append(True), failures.append)
        clock[0] = 11
        gate.set()
        wait_for(lambda: not pool.users)
        assert called == [] and failures == [EXPIRED_NOTICE]
        pool.reserve("next", synchronous=True)
        pool.release("next", synchronous=True)
    finally:
        gate.set()
        pool.close()


def test_shutdown_fails_waiters_but_finishes_active_work():
    pool = AnswerPool(1, 3, 30)
    gate, entered = threading.Event(), threading.Event()
    completed, failures = [], []

    def active():
        entered.set()
        assert gate.wait(5)
        completed.append("active")

    pool.reserve("active")
    pool.submit("active", "active", active, failures.append)
    assert entered.wait(2)
    pool.reserve("waiting")
    pool.submit(
        "waiting", "waiting", lambda: completed.append("waiting"), failures.append
    )
    closer = threading.Thread(target=pool.close)
    closer.start()
    try:
        wait_for(lambda: failures == [SHUTDOWN_NOTICE])
        assert closer.is_alive()
        with pytest.raises(AnswerCapacityError) as caught:
            pool.reserve("another")
        assert caught.value.status_code == 503
    finally:
        gate.set()
        closer.join(5)
    assert not closer.is_alive()
    assert completed == ["active"] and not pool.users


def test_failed_execution_does_not_block_later_jobs():
    pool = AnswerPool(1, 2, 30)
    failures, completed = [], []

    def broken():
        raise ValueError("Synthetic failure")

    try:
        pool.reserve("broken")
        pool.submit("broken", "broken", broken, failures.append)
        wait_for(lambda: not pool.users)
        pool.reserve("next")
        pool.submit("next", "next", lambda: completed.append(True), failures.append)
        wait_for(lambda: completed and not pool.users)
        assert len(failures) == 1
    finally:
        pool.close()
