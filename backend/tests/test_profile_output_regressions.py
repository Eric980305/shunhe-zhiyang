"""Lossless output variations must not discard grounded health information."""

import json
from pathlib import Path

import pytest
from test_health_memory import proposal

from wellness_backend.health_memory import merge_profile_proposal
from wellness_backend.providers import ProviderError

CAPTURES = json.loads(
    (Path(__file__).parent / "fixtures/synthetic_profile_outputs.json").read_text()
)["cases"]
REFERENCE_CAPTURES = json.loads(
    (
        Path(__file__).parent / "fixtures/synthetic_profile_reference_outputs.json"
    ).read_text()
)["cases"]


@pytest.mark.parametrize("capture", CAPTURES, ids=lambda capture: capture["id"])
def test_previous_synthetic_model_outputs_remain_compatible_without_live_calls(capture):
    result = merge_profile_proposal(
        capture["existingProfile"], capture["data"], capture["response"]
    )
    assert len(result) <= 2000
    assert result.strip()


@pytest.mark.parametrize(
    "capture", REFERENCE_CAPTURES, ids=lambda capture: capture["id"]
)
def test_captured_reference_updates_retain_exact_expected_facts_without_live_calls(
    capture,
):
    assert (
        merge_profile_proposal(
            capture["existingProfile"], capture["data"], capture["response"]
        )
        == capture["expectedProfile"]
    )


@pytest.mark.parametrize(
    "wrapper",
    [
        "{json}",
        "```json\n{json}\n```",
        "整理如下：\n{json}",
        "整理如下：\n```json\n{json}\n```\n整理完成。",
    ],
)
def test_single_profile_object_accepts_harmless_wrapping(wrapper):
    statement = "我最近头痛三天了"
    summary = "自述近三天头痛。"
    raw = wrapper.replace("{json}", proposal(summary, [statement]))
    assert merge_profile_proposal("", {"userStatements": [statement]}, raw) == summary


@pytest.mark.parametrize(
    ("statement", "quote"),
    [
        ("我最近头痛三天了", "我最近头痛三天了。"),
        ("我最近头痛三天了。", "我最近头痛三天了"),
        ("I work  night shifts.", "I work night shifts."),
        ("我最近\n头痛三天了", "我最近 头痛三天了。"),
    ],
)
def test_quotes_allow_only_lossless_spacing_and_terminal_punctuation(statement, quote):
    assert (
        merge_profile_proposal(
            "",
            {"userStatements": [statement]},
            proposal("自述相关不适或生活习惯。", [quote]),
        )
        == "自述相关不适或生活习惯。"
    )


def test_old_profile_can_be_quoted_as_a_multiline_block_for_reorganization():
    lines = ["自述记忆力减退、精力不集中。", "希望接受中医调理。"]
    summary = "自述记忆力下降、注意力不集中，希望了解中医调养。"
    assert (
        merge_profile_proposal(
            "\n".join(lines),
            {"userStatements": ["怎么调理，有什么方案"]},
            proposal(summary, ["\n".join(lines)], lines),
        )
        == summary
    )


@pytest.mark.parametrize("marker", ["1", "1.", "2、", "•", "-"])
def test_successful_processing_drops_isolated_list_markers_and_keeps_measurements(
    marker,
):
    content = "自述记忆力减退。\n自述血压120/80 mmHg、体温36.5℃，每天散步20分钟。"
    assert (
        merge_profile_proposal(
            marker + "\n" + content, {"userStatements": []}, '{"updates":[]}'
        )
        == content
    )


@pytest.mark.parametrize(
    ("statement", "quote"),
    [
        ("我最近不头痛", "我最近头痛"),
        ("我以前头痛", "我头痛"),
        ("我不知道是否失眠", "我失眠"),
        ("My mother has headaches", "I have headaches"),
    ],
)
def test_format_normalization_cannot_change_negation_time_uncertainty_or_owner(
    statement, quote
):
    with pytest.raises(ProviderError):
        merge_profile_proposal(
            "", {"userStatements": [statement]}, proposal("自述头痛。", [quote])
        )


@pytest.mark.parametrize("quote", ["。", "."])
def test_punctuation_cannot_become_empty_evidence_for_a_user_instruction(quote):
    with pytest.raises(ProviderError):
        merge_profile_proposal(
            "",
            {"userStatements": [], "instruction": "补充每天散步半小时"},
            proposal("自述头痛。", [quote]),
        )


@pytest.mark.parametrize(
    "response",
    [
        '{"updates":[]}\n{"updates":[]}',
        '{"updates":[',
        '{"updates":[],"answer":"extra"}',
        '{"wrapper":{"updates":[]}}',
        '[{"updates":[]}]',
        '{"updates":[],"updates":[]}',
    ],
)
def test_ambiguous_incomplete_or_wrong_shape_profiles_are_still_rejected(response):
    with pytest.raises(ProviderError):
        merge_profile_proposal("自述对花生过敏。", {"userStatements": []}, response)
