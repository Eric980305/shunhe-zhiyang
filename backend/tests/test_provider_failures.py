"""Provider faults have bounded diagnostics without credentials or paid retries."""

import json
from types import SimpleNamespace

import httpx
import pytest
from openai import APIConnectionError, APIStatusError, APITimeoutError

from wellness_backend.answering import plan_retrieval
from wellness_backend.config import ConfigurationError, Settings
from wellness_backend.providers import OpenAICompatibleProvider, ProviderError
from wellness_backend.skills import build_skill_registry

PRIVATE_SENTINEL = "never-log-synthetic-key-or-health-text"


def run_provider(result):
    options, calls = [], []

    class Client:
        def __init__(self):
            self.chat = self.completions = self

        def with_options(self, **kwargs):
            options.append(kwargs)
            return self

        def create(self, **kwargs):
            calls.append(kwargs)
            if isinstance(result, Exception):
                raise result
            return result

    provider = OpenAICompatibleProvider(
        Settings(
            llm_api_key="synthetic",
            llm_base_url="https://synthetic.invalid/v1",
            llm_model="synthetic",
        )
    )
    provider._llm = SimpleNamespace(client=Client(), model="synthetic")
    return provider, options, calls


@pytest.mark.parametrize("kind", ["connection", "timeout", "http", "unavailable"])
def test_provider_failures_are_classified_without_logging_upstream_content(
    kind, caplog
):
    request = httpx.Request("POST", "https://synthetic.invalid/v1/chat/completions")
    error = {
        "connection": APIConnectionError(message=PRIVATE_SENTINEL, request=request),
        "timeout": APITimeoutError(request=request),
        "http": APIStatusError(
            PRIVATE_SENTINEL,
            response=httpx.Response(429, request=request),
            body={"private": PRIVATE_SENTINEL},
        ),
        "unavailable": RuntimeError(PRIVATE_SENTINEL),
    }[kind]
    provider, options, calls = run_provider(error)
    with pytest.raises(ProviderError) as caught:
        provider.chat([{"role": "user", "content": PRIVATE_SENTINEL}])
    assert caught.value.code == kind
    assert caught.value.status_code == (429 if kind == "http" else None)
    assert len(calls) == 1 and options[0]["max_retries"] == 0
    assert PRIVATE_SENTINEL not in str(caught.value)
    assert PRIVATE_SENTINEL not in caplog.text


@pytest.mark.parametrize(
    ("response", "code"),
    [
        (SimpleNamespace(choices=[]), "invalid_response"),
        (SimpleNamespace(choices=None), "invalid_response"),
        (
            SimpleNamespace(choices=[SimpleNamespace(finish_reason="length")]),
            "incomplete",
        ),
        (
            SimpleNamespace(
                choices=[
                    SimpleNamespace(
                        finish_reason="stop", message=SimpleNamespace(content="")
                    )
                ]
            ),
            "empty",
        ),
        (
            SimpleNamespace(
                choices=[
                    SimpleNamespace(
                        finish_reason="stop",
                        message=SimpleNamespace(content="<think>private thought"),
                    )
                ]
            ),
            "non_public",
        ),
    ],
)
def test_response_shape_failures_do_not_become_generic_configuration_errors(
    response, code
):
    provider, _, calls = run_provider(response)
    with pytest.raises(ProviderError) as caught:
        provider.chat([])
    assert caught.value.code == code
    assert len(calls) == 1


@pytest.mark.parametrize("status", [408, 429, 500, 502, 503])
def test_only_temporary_http_planning_faults_can_fall_back(status):
    provider, _, calls = run_provider(
        APIStatusError(
            PRIVATE_SENTINEL,
            response=httpx.Response(
                status, request=httpx.Request("POST", "https://synthetic.invalid")
            ),
            body=None,
        )
    )
    plan, fallback = plan_retrieval(
        provider, build_skill_registry()["nihaixia"], "怎么调理", False
    )
    assert fallback and plan.queries == ["怎么调理"]
    assert len(calls) == 1


@pytest.mark.parametrize("status", [400, 401, 403, 404, 422])
def test_permanent_http_errors_do_not_silently_start_another_model_request(status):
    provider, _, calls = run_provider(
        APIStatusError(
            PRIVATE_SENTINEL,
            response=httpx.Response(
                status, request=httpx.Request("POST", "https://synthetic.invalid")
            ),
            body=None,
        )
    )
    with pytest.raises(ProviderError):
        plan_retrieval(provider, build_skill_registry()["nihaixia"], "怎么调理", False)
    assert len(calls) == 1


def test_missing_configuration_cannot_be_hidden_by_planning_fallback():
    with pytest.raises(ConfigurationError):
        plan_retrieval(
            OpenAICompatibleProvider(Settings()),
            build_skill_registry()["nihaixia"],
            "怎么调理",
            False,
        )


def test_fallback_diagnostic_contains_stage_category_and_not_input(caplog):
    class BrokenPlanner:
        def chat(self, messages, **kwargs):
            assert PRIVATE_SENTINEL in json.loads(messages[-1]["content"])["question"]
            raise ProviderError(
                "Chat service unavailable; check server configuration."
            ) from RuntimeError(PRIVATE_SENTINEL)

    plan, fallback = plan_retrieval(
        BrokenPlanner(), build_skill_registry()["nihaixia"], PRIVATE_SENTINEL, False
    )
    assert fallback and plan.queries == [PRIVATE_SENTINEL]
    assert "plan" in caplog.text and "unavailable" in caplog.text
    assert "RuntimeError" in caplog.text and PRIVATE_SENTINEL not in caplog.text
