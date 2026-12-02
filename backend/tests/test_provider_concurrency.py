"""Initialize each shared provider once without serializing its network calls."""

import threading
import time
from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace

import pytest

import wellness_backend.providers as providers
from wellness_backend.config import Settings


@pytest.mark.parametrize("kind", ["chat", "embedding"])
def test_provider_initializes_once_and_requests_remain_parallel(monkeypatch, kind):
    created, closed = [], []
    ready, requests = threading.Barrier(8), threading.Barrier(8)

    class SyntheticClient:
        def __init__(self, **kwargs):
            created.append(kind)
            time.sleep(0.02)
            self.client = self._client = self
            self.chat = self.completions = self
            self.model = "synthetic"

        def with_options(self, **kwargs):
            return self

        def create(self, **kwargs):
            requests.wait(5)
            return SimpleNamespace(
                choices=[
                    SimpleNamespace(
                        finish_reason="stop",
                        message=SimpleNamespace(content="Synthetic response"),
                    )
                ]
            )

        def embed_many(self, texts, **kwargs):
            requests.wait(5)
            return [[0.0, 0.0, 1.0] for _ in texts]

        def close(self):
            closed.append(kind)

    monkeypatch.setattr(providers, "HelloAgentsLLM", SyntheticClient)
    monkeypatch.setattr(providers, "OpenAICompatibleEmbedding", SyntheticClient)
    provider = providers.OpenAICompatibleProvider(
        Settings(
            llm_api_key="synthetic",
            llm_base_url="https://synthetic.invalid/v1",
            llm_model="synthetic",
            embedding_api_key="synthetic",
            embedding_base_url="https://synthetic.invalid/v1",
            embedding_model="synthetic",
            vector_size=3,
        )
    )

    def call(_):
        ready.wait(5)
        return provider.chat([]) if kind == "chat" else provider.embed(["synthetic"])

    try:
        with ThreadPoolExecutor(max_workers=8) as pool:
            results = list(pool.map(call, range(8)))
        assert len(results) == 8 and created == [kind]
    finally:
        provider.close()
    assert closed == [kind]
