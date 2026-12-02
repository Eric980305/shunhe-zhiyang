# ruff: noqa: F811
"""Offline reproductions of the reported failed follow-up and profile update."""

import json
import sqlite3

import pytest
from test_cross_platform import (  # noqa: F401, F811
    complete,
    create_conversation,
    service,
    sign_in,
)
from test_profile_workflow import PATH, patch, wait_profile

from wellness_backend.library import Library
from wellness_backend.providers import ProviderError


@pytest.mark.parametrize("queued", [False, True])
def test_temporary_planner_failure_still_answers_followup_and_updates_profile(
    service, queued
):
    client, provider, store, settings, _ = service
    headers, _ = sign_in(client)
    library = Library(settings.project_root / "data/knowledge_bases").get("nihaixia")
    (library.root / "synthetic.md").write_text(
        "# Synthetic fixture\n"
        "General educational information about sleep and attention."
    )
    store.sync(library)
    conversation = create_conversation(client, headers)
    first = "我记忆力减退，精力不集中"
    provider.profile_answer = patch("自述记忆力减退、精力不集中。", [first])
    assert (
        client.post(
            "/api/v1/chat",
            headers=headers,
            json={"conversationId": conversation, "question": first},
        ).status_code
        == 200
    )
    first_profile = wait_profile(client, headers)
    assert first_profile["healthMemory"]["notes"] == "自述记忆力减退、精力不集中。"
    # A generic follow-up adds no new facts and must not re-import old statements.
    provider.profile_answer = '{"updates":[]}'
    stages = []
    original = provider.chat

    def respond(messages, **kwargs):
        payload = json.loads(messages[-1]["content"])
        if "queryBudget" in payload:
            stages.append("plan")
            raise ProviderError("Chat service unavailable; check server configuration.")
        stages.append(payload.get("task", "answer"))
        return original(messages, **kwargs)

    provider.chat = respond
    question = "怎么调理，有什么方案"
    response = client.post(
        "/api/v1/chat/tasks" if queued else "/api/v1/chat",
        headers=headers,
        json={"conversationId": conversation, "question": question},
    )
    assert response.status_code == (202 if queued else 200), response.json()
    saved = complete(client, headers, conversation)
    assert not saved["messages"][-1].get("failed"), saved["messages"][-1]
    assert "Test educational answer." in saved["messages"][-1]["content"]
    assert wait_profile(client, headers)["profileUpdate"]["state"] == "completed"
    assert stages == ["plan", "answer", "health_profile"]
    assert any(first in query and question in query for query in provider.batches[-1])
    if not queued:
        assert response.json()["processing"]["plannerFallback"] is True


@pytest.mark.parametrize("queued", [False, True])
@pytest.mark.parametrize("failure", ["answer", "citation"])
def test_required_answer_and_citation_failures_are_not_hidden_by_plan_fallback(
    service, queued, failure, caplog
):
    client, provider, _, _, _ = service
    headers, _ = sign_in(client)
    conversation = create_conversation(client, headers)
    calls = []

    def respond(messages, **kwargs):
        calls.append(json.loads(messages[-1]["content"]))
        if failure == "answer":
            raise ProviderError("Synthetic provider failure.", code="connection")
        return "Unsupported citation. [99]"

    provider.chat = respond
    result = client.post(
        "/api/v1/chat/tasks" if queued else "/api/v1/chat",
        headers=headers,
        json={"conversationId": conversation, "question": "怎么安排日常作息？"},
    )
    assert result.status_code == (202 if queued else 503)
    assert complete(client, headers, conversation)["messages"][-1]["failed"] is True
    assert len(calls) == 1
    assert client.get(PATH, headers=headers).json()["profileUpdate"] is None
    assert f"stage={'answer' if failure == 'answer' else 'citations'}" in caplog.text


@pytest.mark.parametrize("route", ["chat", "instruction"])
def test_profile_format_variation_is_processed_without_exposing_raw_output(
    service, route
):
    client, provider, _, settings, app = service
    headers, user = sign_in(client)
    other, _ = sign_in(client, "separate-owner")
    old = "1\n自述记忆力减退、精力不集中。\n希望接受中医调理。"
    # Reproduce the supplied legacy display using synthetic data only.
    app.state.accounts.save_health_memory(user["id"], old)
    current = client.get(PATH, headers=headers).json()["healthMemory"]
    question = "我最近睡眠改善了"
    summary = "自述近期睡眠有所改善。"
    provider.profile_answer = "整理如下：\n```json\n" + patch(
        summary, [question + "。"]
    )
    provider.profile_answer += "\n```"
    if route == "chat":
        response = client.post(
            "/api/v1/chat", headers=headers, json={"question": question}
        )
        assert response.status_code == 200
    else:
        response = client.put(
            PATH,
            headers=headers,
            json={"instruction": question, "revision": current["revision"]},
        )
        assert response.status_code == 202
    updated = wait_profile(client, headers)
    assert updated["profileUpdate"]["state"] == "completed"
    assert updated["healthMemory"]["notes"] == old.removeprefix("1\n") + "\n" + summary
    assert "整理如下" not in updated["healthMemory"]["notes"]
    assert client.get(PATH, headers=other).json()["healthMemory"]["notes"] == ""
    assert app.state.accounts.health_memory(user["id"]) == updated["healthMemory"]
    with sqlite3.connect(settings.project_root / "data/auth.sqlite3") as connection:
        assert all(
            not row[0]
            for row in connection.execute("SELECT request FROM health_profile_updates")
        )


@pytest.mark.parametrize(
    "failure", ["profile_format", "profile_evidence", "connection"]
)
def test_profile_failure_preserves_snapshot_logs_only_reason_and_can_be_corrected(
    service, failure, caplog
):
    client, provider, _, _, app = service
    headers, user = sign_in(client)
    old = app.state.accounts.save_health_memory(user["id"], "自述对花生过敏。")
    private = "synthetic-private-upstream-body-and-health-details"
    original = provider.chat

    def respond(messages, **kwargs):
        payload = json.loads(messages[-1]["content"])
        if payload.get("task") == "health_profile":
            if failure == "connection":
                raise ProviderError(
                    "Chat connection unavailable.", code="connection"
                ) from RuntimeError(private)
            return (
                '{"updates":'
                if failure == "profile_format"
                else patch("自述夜班。", [private])
            )
        return original(messages, **kwargs)

    provider.chat = respond
    result = client.put(
        PATH,
        headers=headers,
        json={"instruction": "我最近头痛三天了", "revision": old["revision"]},
    )
    assert result.status_code == 202
    failed = wait_profile(client, headers)
    assert failed["profileUpdate"]["state"] == "failed"
    assert failed["healthMemory"] == old
    assert f"code={failure}" in caplog.text and "stage=profile" in caplog.text
    assert private not in caplog.text and old["notes"] not in caplog.text
    provider.chat = original
    provider.profile_answer = patch("自述近三天头痛。", ["我最近头痛三天了"])
    assert (
        client.put(
            PATH,
            headers=headers,
            json={"instruction": "我最近头痛三天了", "revision": old["revision"]},
        ).status_code
        == 202
    )
    recovered = wait_profile(client, headers)
    assert recovered["profileUpdate"]["state"] == "completed"
    assert recovered["healthMemory"]["notes"] == old["notes"] + "\n自述近三天头痛。"
