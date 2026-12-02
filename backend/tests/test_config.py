"""Configuration unit tests use synthetic values, never local credentials."""

from __future__ import annotations

import os

import pytest

from wellness_backend.config import ConfigurationError, Settings, load_settings


@pytest.mark.parametrize(
    ("name", "value"),
    [
        ("WELLNESS_MAX_ANSWER_TASKS", "0"),
        ("WELLNESS_MAX_ANSWER_TASKS", "33"),
        ("WELLNESS_MAX_PENDING_ANSWER_TASKS", "7"),
        ("WELLNESS_MAX_PENDING_ANSWER_TASKS", "2049"),
        ("WELLNESS_ANSWER_QUEUE_TIMEOUT_SECONDS", "0"),
        ("WELLNESS_ANSWER_QUEUE_TIMEOUT_SECONDS", "86401"),
        ("WELLNESS_MAX_ANSWER_TASKS", "sensitive-invalid-input"),
    ],
)
def test_queue_limits_validate_without_exposing_values(
    tmp_path, monkeypatch, name, value
):
    monkeypatch.setenv(name, value)
    with pytest.raises(ConfigurationError) as caught:
        load_settings(project_root=tmp_path)
    assert name in str(caught.value)
    assert "sensitive-invalid-input" not in str(caught.value)


def test_queue_limits_are_application_owned(tmp_path, monkeypatch):
    (tmp_path / "shared.txt").write_text(
        "WELLNESS_MAX_ANSWER_TASKS=32\nWELLNESS_MAX_PENDING_ANSWER_TASKS=2048\n",
        encoding="utf-8",
    )
    monkeypatch.setenv("WELLNESS_ENV_FILE", str(tmp_path / "shared.txt"))
    defaults = load_settings(project_root=tmp_path)
    assert defaults.max_answer_tasks == 8 and defaults.max_pending_answer_tasks == 256
    monkeypatch.setenv("WELLNESS_MAX_ANSWER_TASKS", "4")
    monkeypatch.setenv("WELLNESS_MAX_PENDING_ANSWER_TASKS", "200")
    configured = load_settings(project_root=tmp_path)
    assert (
        configured.max_answer_tasks == 4 and configured.max_pending_answer_tasks == 200
    )


@pytest.fixture(autouse=True)
def isolated_environment(monkeypatch):
    for name in list(os.environ):
        if name.startswith(("LLM_", "EMBED_", "QDRANT_", "WELLNESS_")):
            monkeypatch.delenv(name)


def test_shared_provider_file_does_not_inherit_data_or_admin(tmp_path):
    shared = tmp_path / "shared.txt"
    shared.write_text(
        "LLM_API_KEY=synthetic-key\nLLM_BASE_URL=https://provider.invalid/v1\n"
        "LLM_MODEL_ID=synthetic-model\nEMBED_MODEL_NAME=synthetic-embedding\n"
        "QDRANT_VECTOR_SIZE=3\nWELLNESS_LIBRARY_ADMIN_USER_ID=other-admin\n"
        "WELLNESS_QDRANT_COLLECTION=reference_collection\n"
        "WELLNESS_DATA_ROOT=/other/application\n"
        "WELLNESS_CORS_ORIGINS=https://untrusted.invalid\n",
        encoding="utf-8",
    )
    (tmp_path / ".env").write_text("WELLNESS_ENV_FILE=shared.txt\n", encoding="utf-8")
    settings = load_settings(project_root=tmp_path)
    assert settings.embedding_api_key == settings.llm_api_key == "synthetic-key"
    assert settings.embedding_base_url == settings.llm_base_url
    assert settings.project_root == tmp_path
    assert settings.vector_size == 3
    assert settings.qdrant_collection == "wellness_knowledge_3"
    assert settings.library_admin_user_id == ""
    assert "https://untrusted.invalid" not in settings.allowed_origins


def test_process_then_project_then_shared_precedence(tmp_path, monkeypatch):
    (tmp_path / "shared.txt").write_text(
        "LLM_MODEL_ID=shared-model\nEMBED_MODEL_NAME=shared-embedding\n",
        encoding="utf-8",
    )
    (tmp_path / ".env").write_text(
        "WELLNESS_ENV_FILE=shared.txt\nLLM_MODEL_ID=project-model\n",
        encoding="utf-8",
    )
    monkeypatch.setenv("LLM_MODEL_ID", "process-model")
    settings = load_settings(project_root=tmp_path)
    assert settings.llm_model == "process-model"
    assert settings.embedding_model == "shared-embedding"
    assert "EMBED_MODEL_NAME" not in os.environ
    monkeypatch.delenv("LLM_MODEL_ID")
    assert load_settings(project_root=tmp_path).llm_model == "project-model"


def test_shared_provider_aliases_are_resolved_without_exporting_secrets(tmp_path):
    (tmp_path / "shared.txt").write_text(
        "LLM_API_KEY=synthetic-key\nLLM_BASE_URL=https://provider.invalid/v1\n"
        "EMBED_API_KEY=${LLM_API_KEY}\nEMBED_BASE_URL=${LLM_BASE_URL}\n",
        encoding="utf-8",
    )
    (tmp_path / ".env").write_text("WELLNESS_ENV_FILE=shared.txt\n", encoding="utf-8")
    settings = load_settings(project_root=tmp_path)
    assert settings.embedding_api_key == settings.llm_api_key == "synthetic-key"
    assert settings.embedding_base_url == "https://provider.invalid/v1"
    assert "LLM_API_KEY" not in os.environ


def test_explicit_environment_pointer_overrides_local_pointer(tmp_path, monkeypatch):
    (tmp_path / ".env").write_text("WELLNESS_ENV_FILE=missing.txt\n", encoding="utf-8")
    (tmp_path / "selected.txt").write_text(
        "LLM_MODEL_ID=selected-model\n", encoding="utf-8"
    )
    monkeypatch.setenv("WELLNESS_ENV_FILE", str(tmp_path / "selected.txt"))
    assert load_settings(project_root=tmp_path).llm_model == "selected-model"
    monkeypatch.setenv("WELLNESS_ENV_FILE", "")
    assert load_settings(project_root=tmp_path).llm_model == ""


@pytest.mark.parametrize("dimension", ["synthetic-sensitive-input", "0", "-1"])
def test_invalid_dimension_has_a_safe_error(tmp_path, monkeypatch, dimension):
    monkeypatch.setenv("QDRANT_VECTOR_SIZE", dimension)
    with pytest.raises(ConfigurationError) as caught:
        load_settings(project_root=tmp_path)
    assert "QDRANT_VECTOR_SIZE" in str(caught.value)
    assert dimension not in str(caught.value)


def test_missing_explicit_file_has_a_safe_error(tmp_path, monkeypatch):
    monkeypatch.setenv("WELLNESS_ENV_FILE", "/synthetic/private/missing-file")
    with pytest.raises(ConfigurationError, match="WELLNESS_ENV_FILE") as caught:
        load_settings(project_root=tmp_path)
    assert "/synthetic/private" not in str(caught.value)


@pytest.mark.parametrize(
    ("model", "effort", "expected"),
    [
        ("gpt-5.6-sol", None, "low"),
        ("gpt-5.6-sol", "", None),
        ("another-model", None, None),
        ("another-model", "high", "high"),
    ],
)
def test_reasoning_default_and_explicit_blank(
    tmp_path, monkeypatch, model, effort, expected
):
    monkeypatch.setenv("LLM_MODEL_ID", model)
    if effort is not None:
        monkeypatch.setenv("LLM_REASONING_EFFORT", effort)
    assert load_settings(project_root=tmp_path).llm_reasoning_effort == expected


def test_settings_repr_hides_credentials():
    settings = Settings(
        llm_api_key="synthetic-chat-secret",
        embedding_api_key="synthetic-embedding-secret",
        qdrant_api_key="synthetic-vector-secret",
    )
    assert "synthetic-" not in repr(settings)
