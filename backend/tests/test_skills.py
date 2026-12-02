"""Unit tests keep unreviewed policy paths outside trusted application prompts."""

import pytest

from wellness_backend.config import ConfigurationError
from wellness_backend.skills import build_skill_registry


def test_missing_policy_is_unavailable_and_symlink_is_not_trusted(tmp_path):
    assert build_skill_registry(tmp_path) == {}
    external = tmp_path / "external.md"
    external.write_text("Unreviewed instructions", encoding="utf-8")
    (tmp_path / "nihaixia").mkdir()
    (tmp_path / "nihaixia" / "SKILL.md").symlink_to(external)
    assert build_skill_registry(tmp_path) == {}


@pytest.mark.parametrize(
    "metadata", ["name: another", "name: nihaixia\nversion: invalid"]
)
def test_invalid_reviewed_metadata_fails_closed(tmp_path, metadata):
    directory = tmp_path / "nihaixia"
    directory.mkdir()
    (directory / "SKILL.md").write_text(
        f"---\n{metadata}\ndescription: Synthetic description\n---\nPolicy body",
        encoding="utf-8",
    )
    with pytest.raises(ConfigurationError):
        build_skill_registry(tmp_path)


@pytest.mark.parametrize(
    "body",
    [
        "## Shared\nS\n## Retrieval\nR",
        "## Shared\nS\n## Answer\nA\n## Retrieval\nR",
        "## Shared\nS\n## Retrieval\n\n## Answer\nA",
        "## Shared\nS\n## Retrieval\nR\n## Answer\nA\n## Answer\nDuplicate",
    ],
)
def test_partial_or_ambiguous_stage_policy_fails_closed(tmp_path, body):
    directory = tmp_path / "nihaixia"
    directory.mkdir()
    (directory / "SKILL.md").write_text(
        "---\nname: nihaixia\nversion: 1.1.0\ndescription: Synthetic\n---\n" + body,
        encoding="utf-8",
    )
    with pytest.raises(ConfigurationError):
        build_skill_registry(tmp_path)


def test_refined_policy_has_stages_and_legacy_policies_keep_their_body():
    registry = build_skill_registry()
    tcm = registry["nihaixia"]
    assert tcm.version == "1.3.2"
    assert "four-observation" in tcm.planning_prompt
    assert "Completion: bounded queries" in tcm.planning_prompt
    assert "Completion: bounded queries" not in tcm.answer_prompt
    assert "Completion: supported explanation" in tcm.answer_prompt
    assert "Completion: supported explanation" not in tcm.planning_prompt
    for identifier in ("healing", "frontier"):
        legacy = registry[identifier]
        assert legacy.planning_prompt == legacy.answer_prompt == legacy.system_prompt
