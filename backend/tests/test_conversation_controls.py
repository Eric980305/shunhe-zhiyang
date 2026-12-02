"""Message controls use temporary accounts and deterministic, gated providers."""

import json
from uuid import uuid4

from fastapi.testclient import TestClient
from test_answer_pool import wait_for
from test_answer_queue import account, application, submit

from wellness_backend.conversations import ConversationStore


def read(client, identity):
    headers, conversation = identity
    return client.get(f"/api/v1/conversations/{conversation}", headers=headers).json()[
        "conversation"
    ]


def cancel(client, identity, turn):
    headers, conversation = identity
    return client.post(
        f"/api/v1/conversations/{conversation}/turns/{turn}/cancel", headers=headers
    )


def remove(client, identity, message):
    headers, conversation = identity
    return client.delete(
        f"/api/v1/conversations/{conversation}/messages/{message}", headers=headers
    )


def test_running_and_queued_stop_discard_late_results_and_release_only_target(tmp_path):
    app, provider = application(tmp_path, workers=1, capacity=3)
    with TestClient(app) as client:
        first, second, other = [account(app, index) for index in range(3)]
        try:
            one = submit(client, first, "我最近睡不好").json()["turnId"]
            wait_for(lambda: provider.active == 1)
            two = submit(client, second).json()["turnId"]
            assert cancel(client, (other[0], first[1]), one).status_code == 404
            assert cancel(client, first, two).status_code == 404
            assert not app.state.answer_pool.is_cancelled(two)
            assert read(client, second)["pending"]["turnId"] == two
            assert cancel(client, first, "malformed").status_code == 422
            assert remove(client, first, f"{one}-user").status_code == 409
            stopped = cancel(client, first, one)
            assert stopped.status_code == 200
            assert stopped.json()["conversation"]["pending"] is None
            assert stopped.json()["conversation"]["messages"] == [
                {
                    "id": f"{one}-user",
                    "role": "user",
                    "content": "我最近睡不好",
                    "stopped": True,
                }
            ]
            assert cancel(client, first, one).status_code == 200
            assert cancel(client, second, two).status_code == 200
            wait_for(
                lambda: (
                    app.state.answer_pool.users
                    == {
                        app.state.accounts.resolve(first[0]["Authorization"][7:])[
                            "id"
                        ]: 1
                    }
                )
            )
            assert provider.calls == ["我最近睡不好"]
            # A cancelled running call still owns its slot until upstream returns.
            assert submit(client, other).status_code == 202
        finally:
            provider.gate.set()
        wait_for(lambda: not app.state.answer_pool.users)
        assert len(provider.calls) == 2
        assert len(read(client, first)["messages"]) == 1
        assert len(read(client, second)["messages"]) == 1
        assert provider.profile_calls == [] or all(
            "我最近睡不好" not in str(call) for call in provider.profile_calls
        )


def seeded(app, identity, question="First saved question", answer="Saved answer"):
    user = app.state.accounts.resolve(identity[0]["Authorization"][7:])
    turn = app.state.conversations.begin(
        identity[1],
        user["id"],
        {
            "expertId": "healing",
            "knowledgeBaseId": None,
            "skillId": "healing_support",
            "deepSearch": True,
            "locale": "zh-CN",
            "question": question,
        },
        None,
    )
    app.state.conversations.finish(
        turn,
        result={
            "answer": answer,
            "sources": [],
            "safetyNotice": None,
            "processing": {"evidenceStatus": "retrieved"},
        },
    )
    return user, turn


def test_completed_stop_and_message_delete_persist_without_context_leaks(
    tmp_path,
):
    app, _ = application(tmp_path)
    with TestClient(app) as client:
        identity, other = account(app, 1), account(app, 2)
        user, first = seeded(app, identity)
        _, second = seeded(app, identity, "Second question", "Second answer")
        assert (
            remove(client, (other[0], identity[1]), f"{first}-user").status_code == 404
        )
        deleted = remove(client, identity, f"{first}-user")
        assert deleted.status_code == 200
        data = read(client, identity)
        assert data["title"] == "Second question"
        assert [m["content"] for m in data["messages"]] == [
            "Saved answer",
            "Second question",
            "Second answer",
        ]
        assert remove(client, identity, f"{first}-user").status_code == 200
        assert app.state.conversations.context(identity[1], user["id"], "healing") == [
            {"role": "user", "content": "Second question"},
            {"role": "assistant", "content": "Second answer"},
        ]
        assert cancel(client, identity, second).status_code == 200
        assert "Second answer" not in str(read(client, identity))
        assert not app.state.conversations.finish(second, result={"answer": "Late"})
        assert remove(client, identity, f"{first}-assistant").status_code == 200
        assert remove(client, identity, f"{second}-user").status_code == 200
        assert read(client, identity)["messages"] == []
        assert (
            client.get("/api/v1/conversations", headers=identity[0]).json()[
                "conversations"
            ]
            == []
        )


def test_quotes_are_server_resolved_scoped_and_never_fresh_profile_evidence(tmp_path):
    app, provider = application(tmp_path)
    provider.gate.set()
    with TestClient(app) as client:
        identity, other = account(app, 1), account(app, 2)
        _, source = seeded(app, identity, answer="我对花生过敏，这是引用示例。")
        _, foreign = seeded(app, other)
        body = {
            "conversationId": identity[1],
            "expertId": "healing",
            "question": "解释这句话",
            "quotedMessageId": f"{source}-assistant",
        }
        headers = identity[0]
        assert (
            client.post(
                "/api/v1/chat/tasks",
                headers=headers,
                json={**body, "quotedMessageId": f"{foreign}-assistant"},
            ).status_code
            == 404
        )
        assert (
            client.post(
                "/api/v1/chat/tasks",
                headers=headers,
                json={**body, "quote": "injected"},
            ).status_code
            == 422
        )
        accepted = client.post("/api/v1/chat/tasks", headers=headers, json=body)
        assert accepted.status_code == 202
        wait_for(lambda: not app.state.answer_pool.users)
        data = read(client, identity)
        message = data["messages"][-2]
        assert message["content"] == "解释这句话"
        assert message["quote"] == {
            "id": f"{source}-assistant",
            "role": "assistant",
            "content": "我对花生过敏，这是引用示例。",
        }
        assert "引用" in provider.calls[-1] and "assistant" in provider.calls[-1]
        wait_for(lambda: not app.state.profile_updates.pool.users)
        for call in provider.profile_calls:
            payload = json.loads(call[-1]["content"])
            assert payload["userStatements"] == ["解释这句话"]
        assert remove(client, identity, f"{source}-assistant").status_code == 200
        assert "quote" not in read(client, identity)["messages"][-2]
        assert (
            client.post("/api/v1/chat/tasks", headers=headers, json=body).status_code
            == 404
        )


def test_cancelled_or_deleted_profile_source_cannot_commit_afterwards(tmp_path):
    app, _ = application(tmp_path)
    with TestClient(app) as client:
        identity = account(app, 1)
        user, turn = seeded(app, identity)
        store = app.state.accounts
        job = store.enqueue_health_update(
            user["id"], {"sourceTurnId": turn, "userStatements": ["我睡不好"]}
        )
        assert store.start_health_update(job, user["id"])
        assert cancel(client, identity, turn).status_code == 200
        store.finish_health_update(
            job, user["id"], state="completed", notes="Should never commit", revision=0
        )
        assert store.health_memory(user["id"])["notes"] == ""
        assert store.health_update(user["id"])["state"] == "cancelled"
        _, turn = seeded(app, identity)
        job = store.enqueue_health_update(user["id"], {"sourceTurnId": turn})
        assert remove(client, identity, f"{turn}-assistant").status_code == 200
        assert store.start_health_update(job, user["id"]) is None
        assert store.health_update(user["id"])["state"] == "cancelled"


def test_stop_before_admission_prevents_a_late_or_disconnected_submission(
    tmp_path, monkeypatch
):
    app, provider = application(tmp_path)
    with TestClient(app) as client:
        pool_cancellations = []
        monkeypatch.setattr(app.state.answer_pool, "cancel", pool_cancellations.append)
        identity = account(app, 1)
        turn = str(uuid4())
        assert cancel(client, identity, turn).status_code == 200
        assert cancel(client, identity, turn).status_code == 200
        assert pool_cancellations == []
        accepted = client.post(
            "/api/v1/chat/tasks",
            headers=identity[0],
            json={
                "conversationId": identity[1],
                "turnId": turn,
                "expertId": "healing",
                "question": "A late submission",
            },
        )
        assert accepted.status_code == 202
        assert accepted.json()["turnId"] == turn
        assert read(client, identity)["messages"][0]["stopped"]
        assert not app.state.answer_pool.users
        assert provider.calls == [] and provider.profile_calls == []
        duplicate = client.post(
            "/api/v1/chat/tasks",
            headers=identity[0],
            json={
                "conversationId": identity[1],
                "turnId": turn,
                "expertId": "healing",
                "question": "A late submission",
            },
        )
        assert duplicate.status_code == 409
        assert len(read(client, identity)["messages"]) == 1


def test_pre_admission_cancellations_are_bounded_and_freed_when_consumed(tmp_path):
    app, _ = application(tmp_path)
    with TestClient(app) as client:
        identity = account(app, 1)
        identifiers = [str(uuid4()) for _ in range(65)]
        for identifier in identifiers[:64]:
            assert cancel(client, identity, identifier).status_code == 200
        assert cancel(client, identity, identifiers[0]).status_code == 200
        assert cancel(client, identity, identifiers[-1]).status_code == 429
        _, turn = seeded(app, identity)
        # Known turns can always be stopped even at the pre-admission limit.
        assert cancel(client, identity, turn).status_code == 200
        accepted = client.post(
            "/api/v1/chat/tasks",
            headers=identity[0],
            json={
                "conversationId": identity[1],
                "turnId": identifiers[0],
                "question": "Late question",
                "expertId": "healing",
            },
        )
        assert accepted.status_code == 202
        assert cancel(client, identity, identifiers[-1]).status_code == 200


def test_additive_migration_preserves_legacy_turns_and_state_constraint(tmp_path):
    app, _ = application(tmp_path)
    with TestClient(app):
        identity = account(app, 1)
        user, turn = seeded(app, identity)
        store = app.state.conversations
        before = store.get(identity[1], user["id"])
        with store._connect() as db:
            for column in ("cancelled", "user_deleted", "assistant_deleted"):
                db.execute(f"ALTER TABLE conversation_turns DROP COLUMN {column}")
            db.execute("DROP TABLE conversation_cancellations")
            constraint = db.execute(
                "SELECT sql FROM sqlite_master WHERE name = 'conversation_turns'"
            ).fetchone()[0]
        migrated = ConversationStore(store.path)
        assert migrated.get(identity[1], user["id"]) == before
        with migrated._connect() as db:
            sql = db.execute(
                "SELECT sql FROM sqlite_master WHERE name = 'conversation_turns'"
            ).fetchone()[0]
            assert "CHECK(state IN ('running', 'complete'," in constraint
            assert "CHECK(state IN ('running', 'complete'," in sql
        assert migrated.cancel(identity[1], user["id"], turn)
        assert migrated.get(identity[1], user["id"])["messages"][0]["stopped"]
