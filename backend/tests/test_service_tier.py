"""Service-tier configuration and real SDK wire-format checks; no live API calls."""

import json
import logging
import os
from types import SimpleNamespace

import httpx
import pytest
from openai import OpenAI
from wellness_backend.config import ConfigurationError, Settings, load_settings
from wellness_backend.providers import OpenAICompatibleProvider


@pytest.fixture(autouse=True)
def isolated_configuration(monkeypatch):
    for name in list(os.environ):
        if name.startswith(("LLM_", "EMBED_", "QDRANT_", "WELLNESS_")):
            monkeypatch.delenv(name)


def test_shared_fast_tier_precedence_and_blank(tmp_path, monkeypatch):
    shared = tmp_path / "shared.env"
    shared.write_text("LLM_SERVICE_TIER=FAST\n")
    local = tmp_path / ".env"
    local.write_text(f"WELLNESS_ENV_FILE={shared}\n")
    assert load_settings(project_root=tmp_path).llm_service_tier == "fast"
    local.write_text(f"WELLNESS_ENV_FILE={shared}\nLLM_SERVICE_TIER=default\n")
    assert load_settings(project_root=tmp_path).llm_service_tier == "default"
    monkeypatch.setenv("LLM_SERVICE_TIER", "priority")
    assert load_settings(project_root=tmp_path).llm_service_tier == "priority"
    monkeypatch.setenv("LLM_SERVICE_TIER", "")
    assert load_settings(project_root=tmp_path).llm_service_tier is None


def test_invalid_tier_does_not_expose_value(tmp_path, monkeypatch):
    monkeypatch.setenv("LLM_SERVICE_TIER", "synthetic-private-value")
    with pytest.raises(ConfigurationError, match="LLM_SERVICE_TIER") as caught:
        load_settings(project_root=tmp_path)
    assert "synthetic-private-value" not in str(caught.value)


@pytest.mark.parametrize("tier", [None, "fast"])
@pytest.mark.parametrize("served", ["fast", "default", {"private": "hidden"}])
def test_chat_tier_is_on_the_wire_with_no_retries(tier, served, caplog):
    captured = []

    def respond(request):
        captured.append(json.loads(request.content))
        body = {
            "id": "synthetic-chat",
            "object": "chat.completion",
            "created": 0,
            "model": "synthetic-model",
            "choices": [
                {
                    "index": 0,
                    "finish_reason": "stop",
                    "message": {"role": "assistant", "content": "synthetic-answer"},
                }
            ],
            "service_tier": served,
        }
        return httpx.Response(200, json=body)

    with httpx.Client(transport=httpx.MockTransport(respond)) as http_client:
        client = OpenAI(
            api_key="synthetic-key",
            base_url="https://synthetic.invalid/v1",
            http_client=http_client,
        )
        provider = OpenAICompatibleProvider(
            Settings(
                llm_api_key="synthetic-key",
                llm_base_url="https://synthetic.invalid/v1",
                llm_model="synthetic-model",
                llm_reasoning_effort="medium",
                llm_service_tier=tier,
            )
        )
        provider._llm = SimpleNamespace(client=client, model="synthetic-model")
        with caplog.at_level(logging.INFO, logger="wellness_backend.providers"):
            assert (
                provider.chat([{"role": "user", "content": "synthetic-question"}])
                == "synthetic-answer"
            )
    assert len(captured) == 1
    assert captured[0]["reasoning_effort"] == "medium"
    assert (captured[0].get("service_tier")) == tier
    assert ("service_tier" in captured[0]) == (tier is not None)
    assert "synthetic-key" not in caplog.text and "hidden" not in caplog.text
    if tier:
        assert "requested=fast" in caplog.text
