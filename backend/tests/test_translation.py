"""Display translation contracts with synthetic text and no model/network calls."""

import asyncio
import time

import httpx
import pytest
from fastapi.testclient import TestClient

from wellness_backend.config import Settings
from wellness_backend.main import create_app
from wellness_backend.schemas import ChatRequest
from wellness_backend.translation import (
    FAILURE_NOTICE,
    TranslationError,
    TranslationJobs,
    translate_texts,
)


class Translator:
    def __init__(self):
        self.calls = []
        self.block = False
        self.fail = False

    async def __call__(self, texts, locale, checkpoint):
        self.calls.append((texts, locale))
        while self.block:
            await asyncio.sleep(0.01)
            await checkpoint()
        if self.fail:
            raise RuntimeError("Private upstream response must never be exposed")
        return [f"{locale}: {text}" for text in texts]


@pytest.fixture
def service(tmp_path):
    translator = Translator()
    app = create_app(Settings(project_root=tmp_path), translator=translator)
    with TestClient(app) as client:
        yield client, app, translator


def account(client, username="owner", consent=True):
    client.post(
        "/api/v1/auth/register",
        json={"username": username, "password": "synthetic-test-password"},
    ).raise_for_status()
    result = client.post(
        "/api/v1/auth/login",
        json={"username": username, "password": "synthetic-test-password"},
    ).json()
    headers = {"Authorization": f"Bearer {result['accessToken']}"}
    if consent:
        client.patch(
            "/api/v1/auth/privacy", headers=headers, json={"saveConsultations": True}
        ).raise_for_status()
    return headers, result["user"]["id"]


def saved(app, owner, text="六经是什么？"):
    conversation = app.state.conversations.create(owner)
    payload = ChatRequest(question=text).model_dump(mode="json", by_alias=True)
    turn = app.state.conversations.begin(conversation["id"], owner, payload, None)
    app.state.conversations.finish(
        turn,
        result={
            "answer": "学习原文。[1]",
            "sources": [{"title": "原始资料"}],
            "safetyNotice": None,
            "processing": {},
        },
    )
    return f"/api/v1/conversations/{conversation['id']}"


def start(client, path, headers, locale="en-US"):
    response = client.post(
        path + "/translation", headers=headers, json={"locale": locale}
    )
    assert response.status_code == 202, response.text
    return response.json()["translation"]


def finish(client, path, headers, identifier):
    for _ in range(200):
        response = client.get(path + f"/translation/{identifier}", headers=headers)
        assert response.status_code == 200
        job = response.json()["translation"]
        if job["state"] in {"complete", "failed"}:
            return job
        time.sleep(0.01)
    pytest.fail("Synthetic translation did not finish")


def test_both_languages_cache_and_originals(service):
    client, app, translator = service
    headers, owner = account(client)
    path = saved(app, owner)
    original = client.get(path, headers=headers).json()
    for locale in ("en-US", "zh-CN"):
        job = start(client, path, headers, locale)
        result = finish(client, path, headers, job["id"])
        assert result["state"] == "complete"
        assert len(result["messages"]) == 2
        assert result["messages"][0]["content"] == f"{locale}: 六经是什么？"
        assert start(client, path, headers, locale)["id"] == job["id"]
    assert len(translator.calls) == 2
    assert client.get(path, headers=headers).json() == original
    assert app.state.translations.jobs


def test_history_title_batch_cache_isolation_and_changed_snapshot(service):
    client, app, translator = service
    headers, owner = account(client)
    outsider, other = account(client, "outsider")
    saved(app, other, "Other account question")
    for index in range(21):
        saved(app, owner, f"历史问题 {index}")
    app.state.conversations.create(owner)
    original = client.get("/api/v1/conversations", headers=headers).json()
    rows = original["conversations"]
    assert len(rows) == 20
    path = "/api/v1/conversations/history"
    for locale in ("en-US", "zh-CN"):
        job = start(client, path, headers, locale)
        result = finish(client, path, headers, job["id"])
        assert result["state"] == "complete"
        assert result["messages"] == [
            {"id": row["id"], "content": f"{locale}: {row['title']}"}
            for row in rows
        ]
        assert start(client, path, headers, locale)["id"] == job["id"]
        assert client.get(
            path + f"/translation/{job['id']}", headers=outsider
        ).status_code == 404
        assert client.get(
            f"/api/v1/conversations/{rows[0]['id']}/translation/{job['id']}",
            headers=headers,
        ).status_code == 404
    assert translator.calls == [
        ([row["title"] for row in rows], locale)
        for locale in ("en-US", "zh-CN")
    ]
    assert client.get("/api/v1/conversations", headers=headers).json() == original
    saved(app, owner, "New history entry")
    assert client.get(
        path + f"/translation/{job['id']}", headers=headers
    ).status_code == 404
    retry = start(client, path, headers)
    assert retry["id"] != job["id"]
    assert client.post(
        path + "/translation", headers=headers,
        json={"locale": "en-US", "titles": ["Untrusted text"]},
    ).status_code == 422


def test_owner_auth_validation_and_source_change(service):
    client, app, translator = service
    headers, owner = account(client)
    outsider, _ = account(client, "outsider")
    path = saved(app, owner)
    job = start(client, path, headers)
    assert (
        client.post(
            path + "/translation", headers=outsider, json={"locale": "en-US"}
        ).status_code
        == 404
    )
    assert (
        client.get(path + f"/translation/{job['id']}", headers=outsider).status_code
        == 404
    )
    assert client.get(path + f"/translation/{job['id']}").status_code == 401
    assert (
        client.post(
            path + "/translation",
            headers=headers,
            json={"locale": "en-US", "text": "Untrusted"},
        ).status_code
        == 422
    )
    assert (
        client.post(
            path + "/translation", headers=headers, json={"locale": "fr"}
        ).status_code
        == 422
    )
    finish(client, path, headers, job["id"])
    turn = app.state.conversations.begin(
        path.rsplit("/", 1)[-1],
        owner,
        ChatRequest(question="New question").model_dump(mode="json", by_alias=True),
        None,
    )
    assert (
        client.post(
            path + "/translation", headers=headers, json={"locale": "en-US"}
        ).status_code
        == 409
    )
    assert (
        client.get(path + f"/translation/{job['id']}", headers=headers).status_code
        == 404
    )
    app.state.conversations.finish(turn, error="Synthetic interruption")
    assert len(translator.calls) == 1


@pytest.mark.parametrize("operation", ["delete", "privacy", "logout"])
@pytest.mark.parametrize("scope", ["conversation", "history"])
def test_private_jobs_discarded_while_running(service, operation, scope):
    client, app, translator = service
    headers, owner = account(client)
    path = saved(app, owner)
    translation_path = (
        path if scope == "conversation" else "/api/v1/conversations/history"
    )
    translator.block = True
    job = start(client, translation_path, headers)
    if operation == "delete":
        assert client.delete(path, headers=headers).status_code == 204
    elif operation == "privacy":
        assert (
            client.patch(
                "/api/v1/auth/privacy",
                headers=headers,
                json={"saveConsultations": False},
            ).status_code
            == 200
        )
    else:
        assert client.post("/api/v1/auth/logout", headers=headers).status_code == 204
    assert job["id"] not in app.state.translations.jobs
    assert client.get(
        translation_path + f"/translation/{job['id']}", headers=headers
    ).status_code in (401, 403, 404)
    translator.block = False


def test_bounded_queue_duplicate_join_and_failure_retry(service):
    client, app, translator = service
    headers, owner = account(client)
    translator.block = True
    paths = [saved(app, owner, f"问题 {index}") for index in range(5)]
    first = start(client, paths[0], headers)
    assert start(client, paths[0], headers)["id"] == first["id"]
    jobs = [first] + [start(client, path, headers) for path in paths[1:4]]
    assert (
        client.post(
            paths[4] + "/translation", headers=headers, json={"locale": "en-US"}
        ).status_code
        == 429
    )
    translator.fail = True
    translator.block = False
    for path, job in zip(paths, jobs, strict=False):
        failed = finish(client, path, headers, job["id"])
        assert failed["state"] == "failed"
        assert failed["error"] == FAILURE_NOTICE
        assert failed["messages"] == []
    translator.fail = False
    retry = start(client, paths[0], headers)
    assert retry["id"] != first["id"]
    assert finish(client, paths[0], headers, retry["id"])["state"] == "complete"


def test_input_limit(service):
    client, app, _ = service
    headers, owner = account(client)
    path = saved(app, owner)
    original = app.state.conversations.get

    def oversized(identifier, user_id):
        value = original(identifier, user_id)
        value["messages"][0]["content"] = "文" * 120001
        return value

    app.state.conversations.get = oversized
    assert (
        client.post(
            path + "/translation", headers=headers, json={"locale": "en-US"}
        ).status_code
        == 413
    )
    assert not app.state.translations.jobs
    app.state.conversations.get = original


def test_local_adapter_handles_mixed_languages_without_retranslating_target_text(
    monkeypatch,
):
    calls = []

    async def checkpoint():
        pass

    def handler(request):
        import json

        payload = json.loads(request.content)
        calls.append(payload)
        # LibreTranslate auto-detection uses the first language for a text batch.
        assert payload["source"] in {"en", "zh-Hans"}
        assert payload["source"] != payload["target"]
        return httpx.Response(
            200,
            json={"translatedText": [
                "English title" if payload["target"] == "en" else "中文标题"
                for _ in payload["q"]
            ]},
        )

    original = httpx.AsyncClient
    monkeypatch.setattr(
        httpx,
        "AsyncClient",
        lambda **kwargs: original(**kwargs, transport=httpx.MockTransport(handler)),
    )
    texts = ["English question", "中文问题", "中文问题"]
    assert asyncio.run(translate_texts(texts, "en-US", checkpoint)) == [
        "English question", "English title", "English title"
    ]
    assert asyncio.run(translate_texts(texts, "zh-CN", checkpoint)) == [
        "中文标题", "中文问题", "中文问题"
    ]
    assert [payload["q"] for payload in calls] == [["中文问题"], ["English question"]]


def test_local_adapter_preserves_citations_numbers_urls_and_bounds_response(
    monkeypatch,
):
    calls = []
    checkpoints = []

    async def checkpoint():
        checkpoints.append(True)

    def handler(request):
        import json

        data = json.loads(request.content)
        calls.append(data)
        return httpx.Response(
            200, json={"translatedText": ["English" for _ in data["q"]]}
        )

    original = httpx.AsyncClient
    monkeypatch.setattr(
        httpx,
        "AsyncClient",
        lambda **kwargs: original(**kwargs, transport=httpx.MockTransport(handler)),
    )
    text = "建议 12.5% [1] [S2] https://example.com/a?x=3\n下一行。"
    output = asyncio.run(translate_texts([text], "en-US", checkpoint))[0]
    for protected in ("12.5%", "[1]", "[S2]", "https://example.com/a?x=3", "\n", "。"):
        assert protected in output
    assert calls[0]["target"] == "en"
    assert len(checkpoints) >= 2
    monkeypatch.setattr(
        httpx,
        "AsyncClient",
        lambda **kwargs: original(
            **kwargs,
            transport=httpx.MockTransport(
                lambda request: httpx.Response(
                    200, json={"translatedText": "wrong shape"}
                )
            ),
        ),
    )
    with pytest.raises(TranslationError, match=FAILURE_NOTICE):
        asyncio.run(translate_texts(["English"], "zh-CN", checkpoint))


def test_job_timeout_cleanup(monkeypatch):
    real_timeout = asyncio.timeout
    monkeypatch.setattr(asyncio, "timeout", lambda seconds: real_timeout(0.02))

    async def exercise():
        translator = Translator()
        translator.block = True
        jobs = TranslationJobs(translator)

        async def checkpoint():
            pass

        job = await jobs.start(
            "owner", "chat", "en-US", [{"id": "a", "content": "文"}], checkpoint
        )
        await asyncio.sleep(0.05)
        assert job.state == "failed"
        assert job.error == FAILURE_NOTICE
        assert job.task is None
        await jobs.close()
        assert not jobs.jobs

    asyncio.run(exercise())


def test_completed_cache_limit_and_expiry(monkeypatch):
    async def exercise():
        jobs = TranslationJobs(Translator())
        loop = asyncio.get_running_loop()
        real_timer = loop.call_later
        expiry_callbacks = []

        def record_timer(delay, callback, *args, **kwargs):
            if delay == 600:
                expiry_callbacks.append((callback, args))
            return real_timer(delay, callback, *args, **kwargs)

        monkeypatch.setattr(loop, "call_later", record_timer)

        async def checkpoint():
            pass

        first = None
        for index in range(35):
            job = await jobs.start(
                "owner",
                f"chat-{index}",
                "en-US",
                [{"id": "question", "content": "Synthetic question"}],
                checkpoint,
            )
            if first is None:
                first = job.id
            await job.task
            assert len(jobs.jobs) <= 32
            assert job.expiry.when() - asyncio.get_running_loop().time() <= 600
        assert first not in jobs.jobs
        # Run the timer callback without delaying the suite ten minutes.
        callback, args = expiry_callbacks[-1]
        callback(*args)
        assert job.id not in jobs.jobs
        await jobs.close()

    asyncio.run(exercise())
