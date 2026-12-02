# ruff: noqa: F811
"""Private AI profile processing must not break an otherwise usable answer."""

import json
import sqlite3
import threading
import time

import pytest
from test_cross_platform import (  # noqa: F401, F811
    complete,
    create_conversation,
    service,
    sign_in,
)

PATH = "/api/v1/auth/health-memory"


def wait_profile(client, headers):
    deadline = time.monotonic() + 3
    while time.monotonic() < deadline:
        result = client.get(PATH, headers=headers).json()
        update = result["profileUpdate"]
        if update and update["state"] not in {"queued", "running"}:
            return result
        time.sleep(0.01)
    pytest.fail("Synthetic profile did not finish.")


def patch(summary, quotes, replaces=None):
    return json.dumps(
        {
            "updates": [
                {"summary": summary, "quotes": quotes, "replaces": replaces or []}
            ]
        },
        ensure_ascii=False,
    )


def test_profile_format_failure_cannot_discard_a_readable_answer(service):
    client, provider, _, _, _ = service
    headers, _ = sign_in(client)
    original = provider.chat
    answer = "可以分别了解不同调理方法的适用情况，再结合持续时间和伴随表现判断。"

    def respond(messages, **kwargs):
        payload = json.loads(messages[-1]["content"])
        if "queryBudget" in payload:
            return original(messages, **kwargs)
        if "healthMemoryUpdates" in messages[0]["content"]:
            # The answer is complete; only the trailing internal metadata is cut.
            return json.dumps({"answer": answer}, ensure_ascii=False)[:-1] + (
                ', "healthMemoryUpdates": ['
            )
        if payload.get("task") == "health_profile":
            return '{"profile":'
        return answer

    provider.chat = respond
    response = client.post(
        "/api/v1/chat",
        headers=headers,
        json={"question": "腰酸膝软，怎么调理？", "expertId": "integrative"},
    )
    assert response.status_code == 200, response.json()
    assert answer in response.json()["answer"]
    assert "healthMemoryUpdates" not in response.json()["answer"]
    assert wait_profile(client, headers)["profileUpdate"]["state"] == "failed"


@pytest.mark.parametrize("queued", [False, True])
def test_chat_and_user_instructions_update_the_same_processed_profile(service, queued):
    client, provider, _, settings, app = service
    headers, user = sign_in(client)
    other, _ = sign_in(client, "private-profile-other")
    identifier = create_conversation(client, headers)
    question = "房事频繁，腰酸膝软，记忆力减退，怎么搞"
    summary = "自述房事较频繁，伴腰膝酸软及记忆力下降。"
    provider.answer = "先比较相关调养方法，再了解持续时间和伴随情况。"
    provider.profile_answer = patch(summary, ["房事频繁", "腰酸膝软", "记忆力减退"])
    response = client.post(
        "/api/v1/chat/tasks" if queued else "/api/v1/chat",
        headers=headers,
        json={"question": question, "conversationId": identifier},
    )
    assert response.status_code == (202 if queued else 200)
    if queued:
        assert not complete(client, headers, identifier)["messages"][-1].get("failed")
    first = wait_profile(client, headers)
    assert first["healthMemory"]["notes"] == summary
    assert first["healthMemory"]["notes"] != question
    assert client.get(PATH, headers=other).json()["healthMemory"]["notes"] == ""
    profile_input = json.loads(provider.profile_calls[-1][-1]["content"])
    assert profile_input["userStatements"] == [question]
    assert provider.answer in profile_input["answerContext"]
    assert "healthMemoryUpdates" not in provider.calls[-1][0]["content"]

    instruction = "补充对花生过敏"
    provider.profile_answer = patch("自述对花生过敏。", ["对花生过敏"])
    accepted = client.put(
        PATH,
        headers=headers,
        json={
            "instruction": instruction,
            "revision": first["healthMemory"]["revision"],
            "locale": "zh-CN",
        },
    )
    assert accepted.status_code == 202
    updated = wait_profile(client, headers)["healthMemory"]
    assert updated["notes"] == summary + "\n自述对花生过敏。"
    assert instruction not in updated["notes"]
    # A natural-language removal deletes the selected item, retaining unrelated facts.
    provider.profile_answer = patch("", ["删除房事相关记录"], [summary])
    assert (
        client.put(
            PATH,
            headers=headers,
            json={
                "instruction": "删除房事相关记录",
                "revision": updated["revision"],
            },
        ).status_code
        == 202
    )
    final = wait_profile(client, headers)["healthMemory"]
    assert final["notes"] == "自述对花生过敏。"
    provider.profile_answer = '{"updates":[]}'
    client.post(
        "/api/v1/chat",
        headers=headers,
        json={"question": "结合我的情况，饮食怎么安排？"},
    )
    assert (
        json.loads(provider.calls[-1][-1]["content"])["personalHealthMemory"] == final
    )
    wait_profile(client, headers)
    from wellness_backend.auth import AccountStore

    assert (
        AccountStore(settings.project_root / "data/auth.sqlite3").health_memory(
            user["id"]
        )
        == final
    )
    assert app.state.accounts.health_memory(user["id"]) == final
    with sqlite3.connect(app.state.accounts.path) as connection:
        assert all(
            row[0] == ""
            for row in connection.execute("SELECT request FROM health_profile_updates")
        )


def test_slow_or_broken_profile_work_does_not_delay_or_fail_a_saved_answer(service):
    client, provider, _, _, _ = service
    headers, _ = sign_in(client)
    identifier = create_conversation(client, headers)
    provider.profile_block = threading.Event()
    provider.profile_answer = '{"updates":'
    try:
        result = client.post(
            "/api/v1/chat/tasks",
            headers=headers,
            json={
                "question": "我经常熬夜，怎么调整？",
                "conversationId": identifier,
            },
        )
        assert result.status_code == 202
        saved = complete(client, headers, identifier)
        assert not saved["messages"][-1].get("failed")
        assert client.get(PATH, headers=headers).json()["healthMemory"]["notes"] == ""
        assert len(provider.calls) == 1
    finally:
        provider.profile_block.set()
    assert wait_profile(client, headers)["profileUpdate"]["state"] == "failed"
    assert (
        not client.get(f"/api/v1/conversations/{identifier}", headers=headers)
        .json()["conversation"]["messages"][-1]
        .get("failed")
    )


@pytest.mark.parametrize("boundary", ["delete", "withdraw"])
def test_clear_or_withdraw_during_profile_generation_prevents_resurrection(
    service, boundary
):
    client, provider, _, _, app = service
    headers, user = sign_in(client)
    provider.profile_block = threading.Event()
    provider.profile_answer = patch("自述经常晚睡。", ["我经常熬夜"])
    try:
        assert (
            client.put(
                PATH, headers=headers, json={"instruction": "我经常熬夜", "revision": 0}
            ).status_code
            == 202
        )
        deadline = time.monotonic() + 2
        while not provider.profile_calls and time.monotonic() < deadline:
            time.sleep(0.01)
        assert provider.profile_calls
        if boundary == "delete":
            assert client.delete(PATH, headers=headers).status_code == 200
        else:
            assert (
                client.patch(
                    "/api/v1/auth/privacy",
                    headers=headers,
                    json={"saveConsultations": False},
                ).status_code
                == 200
            )
    finally:
        provider.profile_block.set()
    app.state.profile_updates.close()
    assert app.state.accounts.health_memory(user["id"])["notes"] == ""
    assert app.state.accounts.health_update(user["id"])["state"] == "cancelled"


def test_clear_during_answer_generation_prevents_late_profile_admission(service):
    client, provider, _, _, app = service
    headers, _ = sign_in(client)
    identifier = create_conversation(client, headers)
    provider.block = threading.Event()
    try:
        assert (
            client.post(
                "/api/v1/chat/tasks",
                headers=headers,
                json={
                    "question": "我经常熬夜，怎么调整？",
                    "conversationId": identifier,
                },
            ).status_code
            == 202
        )
        deadline = time.monotonic() + 2
        while not provider.calls and time.monotonic() < deadline:
            time.sleep(0.01)
        assert provider.calls
        client.delete(PATH, headers=headers)
    finally:
        provider.block.set()
    assert not complete(client, headers, identifier)["messages"][-1].get("failed")
    app.state.answer_pool.close()
    assert provider.profile_calls == []


def test_profile_api_rejects_raw_writes_bad_input_stale_revision_and_busy_queue(
    service,
):
    client, provider, _, _, app = service
    headers, user = sign_in(client)
    assert client.get(PATH).status_code == 401
    assert client.get(PATH, headers=headers).headers["cache-control"] == "no-store"
    for body in [
        {"notes": "Unprocessed text", "confirmed": True},
        {"instruction": "Private input", "revision": 0, "userId": "other"},
        {"instruction": "", "revision": 0},
        {"instruction": "Private\x00input", "revision": 0},
        {"instruction": "x" * 2001, "revision": 0},
        {"instruction": "Private input", "revision": True},
    ]:
        response = client.put(PATH, headers=headers, json=body)
        assert response.status_code == 422 and "Private input" not in response.text
    app.state.accounts.clear_health_memory(user["id"])
    assert (
        client.put(
            PATH, headers=headers, json={"instruction": "我经常熬夜", "revision": 0}
        ).status_code
        == 409
    )
    provider.profile_block = threading.Event()
    try:
        body = {"instruction": "我经常熬夜", "revision": 1}
        assert client.put(PATH, headers=headers, json=body).status_code == 202
        assert client.put(PATH, headers=headers, json=body).status_code == 202
        assert client.put(PATH, headers=headers, json=body).status_code == 429
        response = client.get(PATH, headers=headers)
        assert (
            "instruction" not in response.text and "Private input" not in response.text
        )
    finally:
        provider.profile_block.set()


def test_bad_citations_and_emergencies_do_not_start_profile_work(service):
    client, provider, _, _, _ = service
    headers, _ = sign_in(client)
    provider.answer = "不支持的来源[9]"
    assert (
        client.post(
            "/api/v1/chat", headers=headers, json={"question": "我经常熬夜，怎么办？"}
        ).status_code
        == 503
    )
    assert provider.profile_calls == []
    before = len(provider.calls)
    result = client.post(
        "/api/v1/chat", headers=headers, json={"question": "胸痛突然加重，出冷汗"}
    )
    assert (
        result.status_code == 200
        and result.json()["processing"]["evidenceStatus"] == "emergency"
    )
    assert len(provider.calls) == before and provider.profile_calls == []
