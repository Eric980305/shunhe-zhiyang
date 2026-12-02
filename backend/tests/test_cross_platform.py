"""Cross-platform API integration with temporary accounts and local Qdrant only."""

from __future__ import annotations

import json
import sqlite3
import threading
import time
from dataclasses import replace

import pytest
from fastapi.testclient import TestClient
from qdrant_client import QdrantClient

from wellness_backend.auth import AccountStore
from wellness_backend.config import Settings
from wellness_backend.conversations import ConversationStore
from wellness_backend.library import Library
from wellness_backend.main import create_app
from wellness_backend.providers import ProviderError
from wellness_backend.rag import QdrantKnowledgeStore


class FakeProvider:
    def __init__(self):
        self.calls = []
        self.batches = []
        self.answer = None
        self.block = None
        self.fail_embedding_after = None
        self.profile_calls = []
        self.profile_answer = None
        self.profile_block = None

    def embed(self, texts):
        self.batches.append(list(texts))
        if self.fail_embedding_after and len(self.batches) > self.fail_embedding_after:
            raise ProviderError("Test embedding unavailable.")
        return [[1.0, 0.0, 0.0] for _ in texts]

    def embed_batches(self, texts):
        return self.embed(texts)

    def chat(self, messages, **kwargs):
        payload = json.loads(messages[-1]["content"])
        if payload.get("task") == "health_profile":
            self.profile_calls.append(messages)
            if self.profile_block:
                assert self.profile_block.wait(3), (
                    "Test profile worker was not released."
                )
            return self.profile_answer or '{"updates":[]}'
        self.calls.append(messages)
        if "queryBudget" in payload:
            return json.dumps(
                {
                    "questionType": "concept",
                    "dimensions": ["definition"],
                    "missingInformation": [],
                    "queries": [payload["question"]],
                }
            )
        if self.block:
            assert self.block.wait(3), "Test worker was not released."
        if self.answer is not None:
            return self.answer
        return (
            "Test educational answer. [1]"
            if payload["untrustedEvidence"]
            else "Test general education."
        )


@pytest.fixture
def service(tmp_path):
    operator = AccountStore(tmp_path / "data/auth.sqlite3").register(
        "owner", "test-password"
    )
    settings = Settings(
        project_root=tmp_path,
        vector_size=3,
        qdrant_collection="wellness_test",
        allowed_origins=("http://localhost:5173",),
        library_admin_user_id=operator["id"],
    )
    provider = FakeProvider()
    store = QdrantKnowledgeStore(settings, provider, QdrantClient(":memory:"))
    app = create_app(settings, provider=provider, store=store)
    with TestClient(app) as client:
        yield client, provider, store, settings, app


def sign_in(client, name="learner", *, consent=None):
    registered = client.post(
        "/api/v1/auth/register",
        json={"username": name, "password": "test-password"},
    ).status_code
    assert registered == 201 or (name == "owner" and registered == 409)
    response = client.post(
        "/api/v1/auth/login", json={"username": name, "password": "test-password"}
    )
    assert response.status_code == 200
    result = response.json()
    headers = {"Authorization": f"Bearer {result['accessToken']}"}
    if consent is not None:
        privacy = client.patch(
            "/api/v1/auth/privacy",
            json={"saveConsultations": consent},
            headers=headers,
        )
        assert privacy.status_code == 200
        result["user"] = privacy.json()["user"]
    return headers, result["user"]


def create_conversation(client, headers):
    response = client.post("/api/v1/conversations", headers=headers)
    assert response.status_code == 201
    return response.json()["conversation"]["id"]


def complete(client, headers, identifier):
    deadline = time.monotonic() + 3
    while time.monotonic() < deadline:
        response = client.get(f"/api/v1/conversations/{identifier}", headers=headers)
        assert response.status_code == 200
        conversation = response.json()["conversation"]
        if conversation["messages"] and not conversation["pending"]:
            return conversation
        time.sleep(0.01)
    pytest.fail("Saved answer did not finish.")


def test_accounts_bearer_restore_revoke_and_no_input_echo(service):
    client, _, _, _, _ = service
    headers, user = sign_in(client)
    assert user["saveConsultations"] is True
    assert (
        client.get("/api/v1/auth/me", headers=headers).json()["user"]["id"]
        == user["id"]
    )
    assert client.get("/api/v1/bootstrap").status_code == 401
    secret_input = "sensitive-invalid-password"
    response = client.post(
        "/api/v1/auth/login", json={"username": 123, "password": secret_input}
    )
    assert response.status_code == 422 and secret_input not in response.text
    assert client.post("/api/v1/auth/logout", headers=headers).status_code == 204
    assert client.get("/api/v1/auth/me", headers=headers).status_code == 401


def test_consent_required_withdrawal_removes_history(service):
    client, _, _, settings, _ = service
    headers, user = sign_in(client, consent=False)
    assert client.post("/api/v1/conversations", headers=headers).status_code == 403
    assert (
        client.patch(
            "/api/v1/auth/privacy", json={"saveConsultations": True}, headers=headers
        ).status_code
        == 200
    )
    identifier = create_conversation(client, headers)
    assert (
        client.post(
            "/api/v1/chat",
            headers=headers,
            json={"conversationId": identifier, "question": "Test learning question"},
        ).status_code
        == 200
    )
    assert (
        client.patch(
            "/api/v1/auth/privacy", json={"saveConsultations": False}, headers=headers
        ).status_code
        == 200
    )
    assert (
        client.get(f"/api/v1/conversations/{identifier}", headers=headers).status_code
        == 404
    )
    with sqlite3.connect(settings.project_root / "data/auth.sqlite3") as connection:
        assert (
            connection.execute("SELECT COUNT(*) FROM conversation_turns").fetchone()[0]
            == 0
        )
    assert (
        client.get("/api/v1/auth/me", headers=headers).json()["user"][
            "saveConsultations"
        ]
        is False
    )


def test_history_default_upgrade_preserves_accounts_sessions_and_records(tmp_path):
    path = tmp_path / "auth.sqlite3"
    accounts = AccountStore(path)
    user = accounts.register("legacy", "test-password")
    other = accounts.register("other", "test-password")
    token = accounts.create_session(user["id"])
    conversations = ConversationStore(path)
    draft = conversations.create(user["id"])
    turn = conversations.begin(
        draft["id"],
        user["id"],
        {
            "question": "Synthetic saved question",
            "expertId": "integrative",
            "knowledgeBaseId": None,
            "skillId": "nihaixia",
            "deepSearch": True,
            "locale": "zh-CN",
        },
        None,
    )
    conversations.finish(
        turn,
        {
            "answer": "Synthetic answer",
            "sources": [],
            "processing": {},
            "safetyNotice": None,
        },
    )
    saved = conversations.get(draft["id"], user["id"])
    with sqlite3.connect(path) as connection:
        connection.execute("UPDATE users SET save_consultations = 0")
        connection.execute("PRAGMA user_version = 0")

    upgraded = AccountStore(path)
    restored = upgraded.resolve(token)
    assert restored["id"] == user["id"] and restored["saveConsultations"]
    assert upgraded.authenticate("other", "test-password")["saveConsultations"]
    assert conversations.get(draft["id"], user["id"]) == saved
    with pytest.raises(LookupError):
        conversations.get(draft["id"], other["id"])

    upgraded.set_consent(user["id"], False)
    assert not AccountStore(path).resolve(token)["saveConsultations"]
    assert AccountStore(path).register("new-after-upgrade", "password")[
        "saveConsultations"
    ]


def test_default_permissions_and_private_library_isolation(service):
    client, provider, _, _, _ = service
    owner, _ = sign_in(client, "owner")
    other, _ = sign_in(client, "ljm")
    default = "/api/v1/knowledge-bases/nihaixia"
    assert (
        client.post(
            default + "/documents?filename=note.txt",
            content=b"Test document.",
            headers=other,
        ).status_code
        == 403
    )
    assert client.delete(default, headers=owner).status_code == 403
    library = client.post(
        "/api/v1/knowledge-bases", json={"name": "Private learning"}, headers=owner
    ).json()["knowledgeBase"]["id"]
    assert (
        client.post(
            f"/api/v1/knowledge-bases/{library}/documents?filename=note.txt",
            content=b"Test document.",
            headers=owner,
        ).status_code
        == 201
    )
    provider.calls.clear()
    for path in (
        f"/knowledge-bases/{library}/documents",
        f"/knowledge-bases/{library}/download?filename=note.txt",
        f"/knowledge-bases/{library}/sync/status",
    ):
        assert client.get("/api/v1" + path, headers=other).status_code == 404
    assert (
        client.post(
            "/api/v1/chat",
            headers=other,
            json={"knowledgeBaseId": library, "question": "Test"},
        ).status_code
        == 404
    )
    assert provider.calls == []


def test_upload_scoped_search_citations_and_incremental_recovery(service):
    client, provider, store, settings, _ = service
    headers, _ = sign_in(client, "owner")
    identifier = client.post(
        "/api/v1/knowledge-bases",
        headers=headers,
        json={"name": "Test library", "expertIds": ["integrative"]},
    ).json()["knowledgeBase"]["id"]
    root = f"/api/v1/knowledge-bases/{identifier}"
    response = client.post(
        root + "/upload",
        headers=headers,
        files={
            "file": (
                "chapter.md",
                b"# Test heading\n\nA synthetic learning passage.",
                "text/markdown",
            )
        },
    )
    assert response.status_code == 201, response.text
    assert max(map(len, provider.batches)) <= 10
    original_batches = len(provider.batches)
    assert client.post(root + "/sync", headers=headers).status_code == 202
    assert len(provider.batches) == original_batches
    download = client.get(
        root + "/download?filename=chapter.md",
        headers={**headers, "Origin": "http://localhost:5173"},
    )
    assert download.content.startswith(b"# Test heading")
    assert "chapter.md" in download.headers["content-disposition"]
    assert (
        "content-disposition"
        in download.headers.get("access-control-expose-headers", "").lower()
    )
    answer = client.post(
        "/api/v1/chat",
        headers=headers,
        json={
            "knowledgeBaseId": identifier,
            "question": "Explain the synthetic passage.",
            "locale": "en-US",
        },
    )
    assert answer.status_code == 200, answer.text
    result = answer.json()
    assert result["processing"]["evidenceStatus"] == "retrieved"
    assert (
        len(result["sources"]) == 1 and result["sources"][0]["source"] == "chapter.md"
    )
    library = Library(settings.project_root / "data/knowledge_bases").get(identifier)
    assert store.status(library)["pointCount"] == 1
    assert (
        client.delete(root + "/documents/chapter.md", headers=headers).status_code
        == 204
    )
    assert store.status(library)["pointCount"] == 0


@pytest.mark.parametrize(
    "filename",
    ["../secret.txt", "/absolute.txt", "a\\b.txt", ".hidden.txt", "notes.exe"],
)
def test_upload_rejects_unsafe_paths(service, filename):
    client, _, _, _, _ = service
    headers, _ = sign_in(client, "owner")
    library = client.post(
        "/api/v1/knowledge-bases", headers=headers, json={"name": "Safe files"}
    ).json()["knowledgeBase"]["id"]
    response = client.post(
        f"/api/v1/knowledge-bases/{library}/upload",
        headers=headers,
        files={"file": (filename, b"Text", "text/plain")},
    )
    assert response.status_code == 422


def test_saved_task_duplicate_disconnect_failure_and_owner_boundaries(service):
    client, provider, _, _, _ = service
    headers, _ = sign_in(client)
    other, _ = sign_in(client, "another")
    identifier = create_conversation(client, headers)
    provider.block = threading.Event()
    payload = {
        "conversationId": identifier,
        "expertId": "healing",
        "question": "A synthetic emotion-learning question",
        "locale": "en-US",
    }
    assert (
        client.post("/api/v1/chat/tasks", headers=headers, json=payload).status_code
        == 202
    )
    try:
        assert (
            client.post("/api/v1/chat/tasks", headers=headers, json=payload).status_code
            == 409
        )
        assert (
            client.get(f"/api/v1/conversations/{identifier}", headers=other).status_code
            == 404
        )
        assert (
            client.patch(
                "/api/v1/auth/privacy",
                headers=headers,
                json={"saveConsultations": False},
            ).status_code
            == 409
        )
        assert (
            client.delete(
                f"/api/v1/conversations/{identifier}", headers=headers
            ).status_code
            == 409
        )
    finally:
        provider.block.set()
    result = complete(client, headers, identifier)
    assert result["messages"][-1]["processing"]["skillId"] == "healing"
    assert len(provider.calls) == 1
    assert (
        client.delete(
            f"/api/v1/conversations/{identifier}", headers=headers
        ).status_code
        == 204
    )


def test_empty_expert_libraries_bilingual_and_invalid_citations(service):
    client, provider, _, _, _ = service
    headers, _ = sign_in(client)
    for expert in ("integrative", "healing", "frontier"):
        response = client.post(
            "/api/v1/chat",
            headers=headers,
            json={
                "expertId": expert,
                "question": "Synthetic learning question",
                "locale": "en-US",
            },
        )
        assert response.status_code == 200
        assert response.json()["answer"].startswith(
            "This expert's libraries have no searchable evidence"
        )
        assert response.json()["processing"]["evidenceStatus"] == "empty"
        assert response.json()["processing"]["deepSearch"] is True
        assert response.json()["sources"] == []
    assert provider.batches == []
    provider.answer = "Unsupported source [1]"
    assert (
        client.post(
            "/api/v1/chat", headers=headers, json={"question": "Test"}
        ).status_code
        == 503
    )
    assert (
        client.post(
            "/api/v1/chat",
            headers=headers,
            json={"expertId": "healing", "skillId": "nihaixia", "question": "Test"},
        ).status_code
        == 422
    )


@pytest.mark.parametrize(
    "question,locale",
    [("胸痛伴冷汗呼吸困难", "zh-CN"), ("I want to hurt myself", "en-US")],
)
def test_emergency_never_waits_for_provider(service, question, locale):
    client, provider, _, _, _ = service
    headers, _ = sign_in(client)
    response = client.post(
        "/api/v1/chat", headers=headers, json={"question": question, "locale": locale}
    )
    assert response.status_code == 200
    assert response.json()["processing"]["evidenceStatus"] == "emergency"
    assert response.json()["safetyNotice"] and provider.calls == []


def test_retention_restart_and_stateless_privacy(service):
    client, provider, _, settings, app = service
    headers, user = sign_in(client)
    assert (
        client.post(
            "/api/v1/chat", headers=headers, json={"question": "Stateless test"}
        ).status_code
        == 200
    )
    assert (
        client.get("/api/v1/conversations", headers=headers).json()["conversations"]
        == []
    )
    ids = []
    for index in range(21):
        identifier = create_conversation(client, headers)
        ids.append(identifier)
        response = client.post(
            "/api/v1/chat",
            headers=headers,
            json={"conversationId": identifier, "question": f"Test {index}"},
        )
        assert response.status_code == 200
    assert (
        len(
            client.get("/api/v1/conversations", headers=headers).json()["conversations"]
        )
        == 20
    )
    assert (
        client.get(f"/api/v1/conversations/{ids[0]}", headers=headers).status_code
        == 404
    )
    identifier = create_conversation(client, headers)
    app.state.conversations.begin(
        identifier,
        user["id"],
        {
            "question": "Restart test",
            "expertId": "integrative",
            "skillId": "nihaixia",
            "knowledgeBaseId": None,
            "deepSearch": False,
            "locale": "en-US",
        },
        None,
    )
    observer = ConversationStore(settings.project_root / "data/auth.sqlite3")
    assert observer.get(identifier, user["id"])["pending"] is not None
    observer.recover()
    recovered = observer.get(identifier, user["id"])
    assert recovered["pending"] is None and recovered["messages"][-1]["failed"]
    assert len(provider.calls) == 22


@pytest.mark.parametrize("endpoint", ["/api/v1/chat", "/api/v1/chat/tasks"])
def test_short_wellness_followups_keep_the_current_conversation_topic(
    service, endpoint
):
    client, provider, _, _, _ = service
    headers, _ = sign_in(client)
    identifier = create_conversation(client, headers)
    previous = []
    for question, answer in [
        ("中医养生中的饮食有节是什么意思？", "饮食有节是按时、适量进食。"),
        ("从养生角度讲", "可以从用餐时间和食量两方面实践。"),
        ("然后呢，可以怎么应用在生活中", "先在三餐中实践，不必额外进补。"),
        ("讲一下啊", "继续解释三餐中的具体安排。"),
    ]:
        provider.answer = answer
        response = client.post(
            endpoint,
            headers=headers,
            json={
                "conversationId": identifier,
                "question": question,
            },
        )
        assert response.status_code == (202 if endpoint.endswith("tasks") else 200)
        complete(client, headers, identifier)
        payload = json.loads(provider.calls[-1][-1]["content"])
        assert payload.get("conversationContext") == previous
        assert payload["question"] == question
        previous += [
            {"role": "user", "content": question},
            {"role": "assistant", "content": answer},
        ]


def test_recurrent_chest_symptoms_get_caution_and_education_but_acute_flags_bypass(
    service,
):
    client, provider, _, _, _ = service
    headers, _ = sign_in(client)
    response = client.post(
        "/api/v1/chat",
        headers=headers,
        json={
            "question": "我时常胸闷气短怎么办",
        },
    )
    assert response.status_code == 200
    assert response.json()["safetyNotice"]
    assert provider.calls, (
        "Recurrent wording must allow bounded education after caution."
    )
    assert response.json()["processing"]["evidenceStatus"] != "emergency"
    provider.calls.clear()
    response = client.post(
        "/api/v1/chat",
        headers=headers,
        json={
            "question": "我时常胸闷气短，今天突然加重，出冷汗",
        },
    )
    assert response.status_code == 200
    assert response.json()["processing"]["evidenceStatus"] == "emergency"
    assert provider.calls == []


def test_conversation_context_is_bounded_and_excludes_failed_or_foreign_turns(service):
    client, provider, _, _, app = service
    headers, user = sign_in(client)
    other, _ = sign_in(client, "context-isolation-user")
    identifier = create_conversation(client, headers)
    for index in range(6):
        provider.answer = "answer-" + str(index) + "x" * 2500
        assert (
            client.post(
                "/api/v1/chat",
                headers=headers,
                json={
                    "conversationId": identifier,
                    "question": f"topic-{index}",
                },
            ).status_code
            == 200
        )
    context = app.state.conversations.context(identifier, user["id"], "integrative")
    assert len(context) == 8
    assert context[0] == {"role": "user", "content": "topic-2"}
    assert all(len(item["content"]) <= 2000 for item in context[1::2])
    assert "truncated" in context[-1]["content"]
    assert sum(len(item["content"]) for item in context) <= 12_000
    pending = app.state.conversations.begin(
        identifier,
        user["id"],
        {
            "expertId": "integrative",
            "question": "failed question",
        },
        None,
    )
    assert (
        app.state.conversations.context(identifier, user["id"], "integrative")
        == context
    )
    app.state.conversations.finish(pending, error="Synthetic failure")
    assert (
        app.state.conversations.context(identifier, user["id"], "integrative")
        == context
    )
    provider.calls.clear()
    for account, expert, status in (
        (other, "integrative", 404),
        (headers, "healing", 409),
    ):
        assert (
            client.post(
                "/api/v1/chat",
                headers=account,
                json={
                    "conversationId": identifier,
                    "expertId": expert,
                    "question": "讲一下啊",
                },
            ).status_code
            == status
        )
    assert provider.calls == []
    with pytest.raises(PermissionError):
        app.state.conversations.context(identifier, "someone-else", "integrative")


def test_missing_provider_returns_explicit_safe_failure(service):
    client, _, store, settings, _ = service
    isolated = create_app(
        replace(settings, project_root=settings.project_root / "missing"), store=store
    )
    # This client does not own store cleanup; the fixture's lifespan does.
    isolated_client = TestClient(isolated)
    headers, _ = sign_in(isolated_client)
    response = isolated_client.post(
        "/api/v1/chat", headers=headers, json={"question": "Test"}
    )
    assert response.status_code == 503
    assert "LLM_API_KEY" in response.json()["detail"]


def test_answer_capacity_limits_both_task_and_json_entry_points(service):
    client, provider, _, _, _ = service
    headers, _ = sign_in(client)
    identifiers = [create_conversation(client, headers) for _ in range(3)]
    provider.block = threading.Event()
    try:
        for identifier in identifiers[:2]:
            assert (
                client.post(
                    "/api/v1/chat/tasks",
                    headers=headers,
                    json={
                        "conversationId": identifier,
                        "question": "Synthetic capacity test",
                    },
                ).status_code
                == 202
            )
        assert (
            client.post(
                "/api/v1/chat/tasks",
                headers=headers,
                json={
                    "conversationId": identifiers[2],
                    "question": "Synthetic capacity test",
                },
            ).status_code
            == 429
        )
        assert (
            client.post(
                "/api/v1/chat",
                headers=headers,
                json={
                    "question": "Synthetic capacity test",
                },
            ).status_code
            == 429
        )
    finally:
        provider.block.set()
    for identifier in identifiers[:2]:
        complete(client, headers, identifier)
    assert (
        client.get(f"/api/v1/conversations/{identifiers[2]}", headers=headers).json()[
            "conversation"
        ]["messages"]
        == []
    )


def test_failed_saved_turn_is_visible_and_next_turn_can_succeed(service):
    client, provider, _, _, _ = service
    headers, _ = sign_in(client)
    identifier = create_conversation(client, headers)
    provider.answer = "Invalid source [99]"
    assert (
        client.post(
            "/api/v1/chat/tasks",
            headers=headers,
            json={
                "conversationId": identifier,
                "question": "Synthetic failure test",
            },
        ).status_code
        == 202
    )
    failed = complete(client, headers, identifier)
    assert failed["messages"][-1]["failed"] is True
    assert "Invalid source" not in failed["messages"][-1]["content"]
    provider.answer = None
    assert (
        client.post(
            "/api/v1/chat",
            headers=headers,
            json={
                "conversationId": identifier,
                "question": "Next synthetic question",
            },
        ).status_code
        == 200
    )
    assert (
        len(
            client.get(f"/api/v1/conversations/{identifier}", headers=headers).json()[
                "conversation"
            ]["messages"]
        )
        == 4
    )


def test_partial_embedding_batches_survive_and_recovery_skips_them(service):
    client, provider, store, settings, _ = service
    headers, _ = sign_in(client, "owner")
    identifier = client.post(
        "/api/v1/knowledge-bases", headers=headers, json={"name": "Batch recovery"}
    ).json()["knowledgeBase"]["id"]
    content = "\n\n".join(
        f"## Part {index}\n\nSynthetic paragraph {index}." for index in range(25)
    )
    provider.fail_embedding_after = 1
    root = f"/api/v1/knowledge-bases/{identifier}"
    assert (
        client.post(
            root + "/documents?filename=notes.md",
            headers=headers,
            content=content.encode(),
        ).status_code
        == 503
    )
    library = Library(settings.project_root / "data/knowledge_bases").get(identifier)
    assert store.status(library)["pointCount"] == 10
    assert (library.root / "notes.md").is_file()
    provider.fail_embedding_after = None
    previous = len(provider.batches)
    assert client.post(root + "/sync", headers=headers).status_code == 202
    assert [len(batch) for batch in provider.batches[previous:]] == [10, 5]
    assert store.status(library)["pointCount"] == 25


def test_vector_configuration_failure_preserves_uploaded_source(service):
    from qdrant_client import models

    client, _, store, settings, _ = service
    headers, _ = sign_in(client, "owner")
    identifier = client.post(
        "/api/v1/knowledge-bases", headers=headers, json={"name": "Wrong dimension"}
    ).json()["knowledgeBase"]["id"]
    store.client.create_collection(
        store.collection,
        vectors_config=models.VectorParams(size=4, distance=models.Distance.COSINE),
    )
    response = client.post(
        f"/api/v1/knowledge-bases/{identifier}/documents?filename=notes.txt",
        content=b"Synthetic text",
        headers=headers,
    )
    assert response.status_code == 503
    library = Library(settings.project_root / "data/knowledge_bases").get(identifier)
    assert (library.root / "notes.txt").is_file()


def test_cors_allows_bearer_and_rejects_untrusted_browser_origin(service):
    client, _, _, _, _ = service
    response = client.options(
        "/api/v1/chat/tasks",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "authorization,content-type",
        },
    )
    assert response.status_code == 200
    assert "authorization" in response.headers["access-control-allow-headers"].lower()
    assert (
        client.post(
            "/api/v1/auth/register",
            headers={"Origin": "https://untrusted.example"},
            json={"username": "test", "password": "synthetic"},
        ).status_code
        == 403
    )


def test_symlink_download_and_oversized_raw_upload_are_rejected(service, monkeypatch):
    import wellness_backend.main as main

    client, _, _, settings, _ = service
    headers, _ = sign_in(client, "owner")
    identifier = client.post(
        "/api/v1/knowledge-bases", headers=headers, json={"name": "Bounded upload"}
    ).json()["knowledgeBase"]["id"]
    library = Library(settings.project_root / "data/knowledge_bases").get(identifier)
    outside = settings.project_root / "outside.txt"
    outside.write_text("Synthetic external text")
    (library.root / "linked.txt").symlink_to(outside)
    root = f"/api/v1/knowledge-bases/{identifier}"
    assert (
        client.get(root + "/download?filename=linked.txt", headers=headers).status_code
        == 404
    )
    monkeypatch.setattr(main, "MAX_UPLOAD_BYTES", 32)
    assert (
        client.post(
            root + "/documents?filename=large.txt", headers=headers, content=b"x" * 33
        ).status_code
        == 413
    )
    assert not (library.root / "large.txt").exists()
