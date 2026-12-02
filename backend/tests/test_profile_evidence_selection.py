# ruff: noqa: F811
"""Evidence selection must not depend on an AI recopying private statements."""

import json

import pytest
from test_cross_platform import (  # noqa: F401, F811
    create_conversation,
    service,
    sign_in,
)
from test_health_memory import proposal
from test_profile_workflow import PATH, wait_profile

from wellness_backend.health_memory import (
    generate_health_profile,
    merge_profile_proposal,
)
from wellness_backend.providers import ProviderError


def test_existing_profile_can_be_reorganized_without_redundant_replacement_metadata():
    original = "自述记忆力减退、精力不集中。\n自述花生过敏。"
    summary = "自述记忆力下降、注意力不集中。"
    assert (
        merge_profile_proposal(
            original,
            {"userStatements": ["怎么调理，有什么方案"]},
            proposal(summary, ["自述记忆力减退、精力不集中。"]),
        )
        == summary + "\n自述花生过敏。"
    )


@pytest.mark.parametrize("source", ["user:0", "user:0:clause:0"])
def test_server_references_resolve_to_current_owner_evidence(source):
    assert (
        merge_profile_proposal(
            "自述花生过敏。",
            {"userStatements": ["我最近失眠三天了，怎么调整？"]},
            proposal("自述近三天失眠。", [source]),
        )
        == "自述花生过敏。\n自述近三天失眠。"
    )


def test_profile_and_instruction_references_share_the_existing_safe_merge():
    assert (
        merge_profile_proposal(
            "自述失眠。\n自述花生过敏。",
            {"userStatements": [], "instruction": "删除失眠的记录"},
            proposal("", ["instruction:0"], ["profile:0"]),
        )
        == "自述花生过敏。"
    )


def test_long_admissible_instruction_reference_does_not_require_truncated_quotes():
    instruction = "我最近失眠。" * 100
    assert 500 < len(instruction) <= 2000
    assert (
        merge_profile_proposal(
            "",
            {"userStatements": [], "instruction": instruction},
            proposal("自述近期失眠。", ["instruction:0"]),
        )
        == "自述近期失眠。"
    )


@pytest.mark.parametrize(
    "data,reference",
    [
        ({"userStatements": ["我妈妈最近失眠"]}, "user:0"),
        ({"userStatements": ["假如我失眠三天了，怎么办"]}, "user:0"),
        ({"userStatements": ["失眠是什么，介绍一下"]}, "user:0"),
        ({"userStatements": ["怎么调理，有什么方案"]}, "user:0"),
        ({"userStatements": ["我最近失眠三天了"]}, "user:99"),
        (
            {
                "userStatements": ["怎么调理，有什么方案"],
                "conversationContext": [{"role": "user", "content": "我最近失眠"}],
            },
            "context:0",
        ),
        (
            {"userStatements": ["怎么调理"], "answerContext": "你可能有失眠"},
            "answer:0",
        ),
    ],
)
def test_invalid_or_non_owner_references_cannot_create_a_profile(data, reference):
    with pytest.raises(ProviderError):
        merge_profile_proposal("", data, proposal("自述失眠。", [reference]))


def test_profile_request_supplies_only_admissible_evidence_references():
    class Provider:
        payload = None

        def chat(self, messages, **kwargs):
            self.payload = json.loads(messages[-1]["content"])
            return '{"updates":[]}'

    provider = Provider()
    data = {
        "userStatements": ["我最近失眠三天了，怎么调整？"],
        "conversationContext": [{"role": "user", "content": "我以前头痛"}],
        "answerContext": "可以了解不同方法；不能据此确诊。",
    }
    generate_health_profile(
        provider, {"notes": "自述花生过敏。", "updatedAt": 1, "revision": 1}, data
    )
    sources = provider.payload["evidenceSources"]
    assert sources["user:0:clause:0"] == "我最近失眠三天了"
    assert sources["profile:0"] == "自述花生过敏。"
    assert not any(
        "以前头痛" in text or "不同方法" in text for text in sources.values()
    )


@pytest.mark.parametrize(
    "quote,replaces,reason",
    [
        ("user:0", ["profile:99"], "replacement_target"),
        ("unknown:99", [], "unsupported_anchor"),
        ("。", [], "unsafe_anchor"),
    ],
)
def test_evidence_failure_reason_is_finite_and_contains_no_private_text(
    quote, replaces, reason
):
    with pytest.raises(ProviderError) as caught:
        merge_profile_proposal(
            "自述花生过敏。",
            {"userStatements": ["我最近失眠"]},
            proposal("自述失眠。", [quote], replaces),
        )
    assert caught.value.code == "profile_evidence"
    assert caught.value.reason == reason
    assert "失眠" not in str(caught.value) and "过敏" not in str(caught.value)


@pytest.mark.parametrize("manual", [False, True])
def test_references_complete_through_chat_and_manual_http_jobs(service, manual):
    client, provider, _, _, app = service
    headers, user = sign_in(client)
    other, _ = sign_in(client, "evidence-selection-other")
    app.state.accounts.save_health_memory(user["id"], "自述花生过敏。")
    initial = client.get(PATH, headers=headers).json()["healthMemory"]
    provider.profile_answer = proposal(
        "自述近三天失眠。", ["instruction:0" if manual else "user:0:clause:0"]
    )
    if manual:
        response = client.put(
            PATH,
            headers=headers,
            json={
                "instruction": "补充近三天失眠",
                "revision": initial["revision"],
                "locale": "zh-CN",
            },
        )
    else:
        response = client.post(
            "/api/v1/chat",
            headers=headers,
            json={
                "question": "我最近失眠三天了，怎么调整？",
                "conversationId": create_conversation(client, headers),
            },
        )
    assert response.status_code == (202 if manual else 200)
    result = wait_profile(client, headers)
    assert result["profileUpdate"]["state"] == "completed"
    assert result["healthMemory"]["notes"] == "自述花生过敏。\n自述近三天失眠。"
    assert client.get(PATH, headers=other).json()["healthMemory"]["notes"] == ""
