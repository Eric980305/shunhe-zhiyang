"""Authenticated queue regressions and a 200-account synthetic ASGI burst."""

import asyncio
import json
import threading
import time

import httpx
import pytest
from fastapi.testclient import TestClient
from qdrant_client import QdrantClient
from test_answer_pool import wait_for
from test_cross_platform import FakeProvider, complete

import wellness_backend.answer_pool as pool_module
from wellness_backend.config import Settings
from wellness_backend.main import create_app
from wellness_backend.rag import QdrantKnowledgeStore


class BlockingProvider(FakeProvider):
    def __init__(self):
        super().__init__()
        self.gate = threading.Event()
        self.lock = threading.Lock()
        self.active = self.peak = 0
        self.thread_names = set()

    def chat(self, messages, **kwargs):
        payload = json.loads(messages[-1]["content"])
        if payload.get("task") == "health_profile":
            return super().chat(messages, **kwargs)
        question = payload["question"]
        with self.lock:
            self.calls.append(question)
            self.active += 1
            self.peak = max(self.peak, self.active)
            self.thread_names.add(threading.current_thread().name)
        try:
            assert self.gate.wait(30), "Synthetic provider was not released."
            return f"Synthetic educational answer: {question}"
        finally:
            with self.lock:
                self.active -= 1


def application(tmp_path, *, workers=8, capacity=256):
    settings = Settings(
        project_root=tmp_path,
        vector_size=3,
        max_answer_tasks=workers,
        max_pending_answer_tasks=capacity,
    )
    provider = BlockingProvider()
    store = QdrantKnowledgeStore(settings, provider, QdrantClient(":memory:"))
    return create_app(settings, provider=provider, store=store), provider


def account(app, number):
    accounts = app.state.accounts
    user = accounts.register(f"burst{number:03}", "synthetic-password")
    accounts.set_consent(user["id"], True)
    token = accounts.create_session(user["id"])
    conversation = app.state.conversations.create(user["id"])
    return {"Authorization": f"Bearer {token}"}, conversation["id"]


def submit(client, identity, question="Synthetic queue question"):
    headers, identifier = identity
    return client.post(
        "/api/v1/chat/tasks",
        headers=headers,
        json={
            "conversationId": identifier,
            "expertId": "healing",
            "question": question,
        },
    )


def test_queue_capacity_duplicate_ownership_and_release(tmp_path):
    app, provider = application(tmp_path, workers=1, capacity=3)
    with TestClient(app) as client:
        identities = [account(app, index) for index in range(4)]
        try:
            assert submit(client, identities[0]).status_code == 202
            assert submit(client, identities[1]).status_code == 202
            second = client.get(
                f"/api/v1/conversations/{identities[1][1]}", headers=identities[1][0]
            ).json()["conversation"]
            assert second["pending"]["stage"] == "queued"
            assert second["pending"]["queuePosition"] == 1
            assert second["pending"]["pollAfterMs"] == 5000
            assert submit(client, identities[1]).status_code == 409
            assert submit(client, identities[2]).status_code == 202
            rejected = submit(client, identities[3])
            assert (
                rejected.status_code == 429 and rejected.headers["Retry-After"] == "5"
            )
            urgent = submit(client, identities[3], "Synthetic severe breath difficulty")
            assert urgent.status_code == 429
            assert "不要等待线上回答" in urgent.json()["detail"]
            assert (
                client.get(
                    f"/api/v1/conversations/{identities[1][1]}",
                    headers=identities[0][0],
                ).status_code
                == 404
            )
            assert (
                client.post(
                    "/api/v1/chat",
                    headers=identities[3][0],
                    json={
                        "expertId": "healing",
                        "question": "Synthetic legacy request",
                    },
                ).status_code
                == 429
            )
            rejected_conversation = client.get(
                f"/api/v1/conversations/{identities[3][1]}", headers=identities[3][0]
            ).json()["conversation"]
            assert rejected_conversation["messages"] == []
        finally:
            provider.gate.set()
        for headers, identifier in identities[:3]:
            assert not complete(client, headers, identifier)["messages"][-1].get(
                "failed"
            )
        assert submit(client, identities[3]).status_code == 202
        complete(client, *identities[3])
        assert len(provider.calls) == 4


def test_200_concurrent_accounts_are_admitted_and_complete_once(tmp_path):
    app, provider = application(tmp_path)
    with TestClient(app):
        identities = [account(app, index) for index in range(200)]

        async def burst():
            transport = httpx.ASGITransport(app=app)
            async with httpx.AsyncClient(
                transport=transport, base_url="http://test"
            ) as client:

                async def send(index, identity):
                    headers, identifier = identity
                    started = time.monotonic()
                    response = await client.post(
                        "/api/v1/chat/tasks",
                        headers=headers,
                        json={
                            "conversationId": identifier,
                            "expertId": "healing",
                            "question": f"Synthetic burst question {index}",
                        },
                    )
                    return response, time.monotonic() - started

                try:
                    responses = await asyncio.wait_for(
                        asyncio.gather(
                            *(send(i, item) for i, item in enumerate(identities))
                        ),
                        timeout=15,
                    )
                    assert all(response.status_code == 202 for response, _ in responses)
                    # Acceptance need not wait for all executor threads to be scheduled.
                    start_deadline = time.monotonic() + 5
                    while len(provider.calls) < 8:
                        assert time.monotonic() < start_deadline
                        await asyncio.sleep(0.005)
                    assert provider.peak == 8 and len(provider.calls) == 8
                    assert len(provider.thread_names) == 8
                    queued = []
                    for headers, identifier in identities:
                        response = await client.get(
                            f"/api/v1/conversations/{identifier}", headers=headers
                        )
                        assert response.status_code == 200
                        pending = response.json()["conversation"]["pending"]
                        if pending["stage"] == "queued":
                            queued.append(pending["queuePosition"])
                    assert sorted(queued) == list(range(1, 193))
                    started = time.monotonic()
                    assert (await client.get("/api/v1/health")).status_code == 200
                    assert (
                        await client.get("/api/v1/auth/me", headers=identities[0][0])
                    ).status_code == 200
                    api_latency = time.monotonic() - started
                    assert api_latency < 1
                    assert (
                        await client.get(
                            f"/api/v1/conversations/{identities[1][1]}",
                            headers=identities[0][0],
                        )
                    ).status_code == 404
                    latencies = sorted(elapsed for _, elapsed in responses)
                    print(
                        json.dumps(
                            {
                                "syntheticAccounts": 200,
                                "accepted": 200,
                                "peakAnswerThreads": 8,
                                "queued": 192,
                                "acceptP50Ms": round(latencies[99] * 1000),
                                "acceptP95Ms": round(latencies[189] * 1000),
                                "unrelatedApiMs": round(api_latency * 1000),
                            }
                        )
                    )
                finally:
                    provider.gate.set()

                deadline = time.monotonic() + 15
                while True:
                    conversations = await asyncio.gather(
                        *(
                            client.get(
                                f"/api/v1/conversations/{identifier}", headers=headers
                            )
                            for headers, identifier in identities
                        )
                    )
                    if all(
                        response.json()["conversation"]["pending"] is None
                        for response in conversations
                    ):
                        break
                    assert time.monotonic() < deadline, "Burst did not finish."
                    await asyncio.sleep(0.02)
                for index, response in enumerate(conversations):
                    messages = response.json()["conversation"]["messages"]
                    assert len(messages) == 2 and not messages[-1].get("failed")
                    assert (
                        f"Synthetic burst question {index}" in messages[-1]["content"]
                    )
                assert len(provider.calls) == len(set(provider.calls)) == 200
                assert provider.peak == 8

        try:
            asyncio.run(burst())
        finally:
            provider.gate.set()


def test_queued_turn_recovery_never_replays_model_calls(tmp_path):
    app, provider = application(tmp_path)
    with TestClient(app):
        headers, identifier = account(app, 0)
        user = app.state.accounts.resolve(headers["Authorization"][7:])
        request = {
            "question": "Synthetic interrupted question",
            "expertId": "healing",
            "knowledgeBaseId": None,
            "skillId": "healing",
            "deepSearch": True,
            "locale": "en-US",
        }
        app.state.conversations.begin(
            identifier, user["id"], request, None, queued=True
        )
        app.state.conversations.recover()
        saved = app.state.conversations.get(identifier, user["id"])
        assert saved["pending"] is None and saved["messages"][-1]["failed"]
        assert provider.calls == []


def test_queue_expiration_is_saved_without_a_model_call(tmp_path, monkeypatch):
    clock = [0.0]
    monkeypatch.setattr(pool_module, "monotonic", lambda: clock[0])
    app, provider = application(tmp_path, workers=1)
    with TestClient(app) as client:
        identities = [account(app, index) for index in range(2)]
        try:
            assert submit(client, identities[0]).status_code == 202
            wait_for(lambda: len(provider.calls) == 1)
            assert submit(client, identities[1]).status_code == 202
            clock[0] = 1801
        finally:
            provider.gate.set()
        first = complete(client, *identities[0])
        second = complete(client, *identities[1])
        assert not first["messages"][-1].get("failed")
        assert second["messages"][-1]["failed"]
        assert second["messages"][-1]["content"] == "暂时没能答复，请稍后重试。"
        assert len(provider.calls) == 1


def test_shutdown_persists_unstarted_failure_and_drains_active(tmp_path):
    app, provider = application(tmp_path, workers=1)
    with TestClient(app) as client:
        identities = [account(app, index) for index in range(2)]
        assert submit(client, identities[0]).status_code == 202
        wait_for(lambda: len(provider.calls) == 1)
        assert submit(client, identities[1]).status_code == 202
        closer = threading.Thread(target=app.state.answer_pool.close)
        closer.start()
        try:
            saved = complete(client, *identities[1])
            assert saved["messages"][-1]["failed"]
            assert saved["messages"][-1]["content"] == "暂时没能答复，请稍后重试。"
            assert closer.is_alive()
        finally:
            provider.gate.set()
            closer.join(5)
        assert not closer.is_alive()
        assert not complete(client, *identities[0])["messages"][-1].get("failed")
        assert len(provider.calls) == 1


def test_disconnect_after_persistence_still_schedules_once(tmp_path, monkeypatch):
    app, provider = application(tmp_path)
    persisted, resume = threading.Event(), threading.Event()
    original_begin = app.state.conversations.begin

    def delayed_begin(*args, **kwargs):
        identifier = original_begin(*args, **kwargs)
        persisted.set()
        assert resume.wait(5)
        return identifier

    monkeypatch.setattr(app.state.conversations, "begin", delayed_begin)
    with TestClient(app) as client:
        headers, identifier = account(app, 0)

        async def disconnect():
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app), base_url="http://test"
            ) as transport:
                pending = asyncio.create_task(
                    transport.post(
                        "/api/v1/chat/tasks",
                        headers=headers,
                        json={
                            "conversationId": identifier,
                            "expertId": "healing",
                            "question": "Synthetic disconnect question",
                        },
                    )
                )
                deadline = time.monotonic() + 3
                while not persisted.is_set():
                    assert time.monotonic() < deadline
                    await asyncio.sleep(0.005)
                pending.cancel()
                resume.set()
                with pytest.raises(asyncio.CancelledError):
                    await pending

        try:
            asyncio.run(disconnect())
            wait_for(lambda: len(provider.calls) == 1)
        finally:
            resume.set()
            provider.gate.set()
        saved = complete(client, headers, identifier)
        assert len(saved["messages"]) == 2 and not saved["messages"][-1].get("failed")
        assert len(provider.calls) == 1


def test_queued_answer_reloads_health_notes_at_execution(tmp_path):
    app, provider = application(tmp_path, workers=1, capacity=3)
    captures = []
    blocked_chat = provider.chat

    def capture(messages, **kwargs):
        payload = json.loads(messages[-1]["content"])
        if payload.get("task") != "health_profile":
            captures.append(payload)
        return blocked_chat(messages, **kwargs)

    provider.chat = capture
    with TestClient(app) as client:
        first, second = account(app, 1), account(app, 2)
        owner = app.state.accounts.resolve(second[0]["Authorization"].split()[1])["id"]
        app.state.accounts.save_health_memory(owner, "Old self-report")
        try:
            assert submit(client, first).status_code == 202
            wait_for(lambda: len(captures) == 1)
            assert submit(client, second).status_code == 202
            app.state.accounts.save_health_memory(owner, "Corrected self-report")
        finally:
            provider.gate.set()
        complete(client, *first)
        complete(client, *second)
        assert len(captures) == 2
        assert captures[0]["personalHealthMemory"]["notes"] == ""
        assert captures[1]["personalHealthMemory"]["notes"] == "Corrected self-report"
