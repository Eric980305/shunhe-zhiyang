"""Preserve serial retrieval results and isolate numeric cache diagnostics."""

from __future__ import annotations

import logging
from collections import Counter
from types import SimpleNamespace
from uuid import NAMESPACE_URL, uuid5

import pytest
from qdrant_client import QdrantClient, models

from wellness_backend.answering import generate_answer
from wellness_backend.config import Settings
from wellness_backend.providers import OpenAICompatibleProvider
from wellness_backend.rag import QdrantKnowledgeStore
from wellness_backend.skills import build_skill_registry


class RecordingQdrant(QdrantClient):
    def __init__(self):
        super().__init__(":memory:")
        self.batches = []
        self.singles = []

    def query_batch_points(self, **kwargs):
        self.batches.append(kwargs["requests"])
        return super().query_batch_points(**kwargs)

    def query_points(self, **kwargs):
        self.singles.append(kwargs)
        return super().query_points(**kwargs)


class Embeddings:
    def __init__(self):
        self.calls = []

    def embed(self, queries):
        self.calls.append(queries)
        return [
            {"A": [1.0, 0.0, 0.0], "B": [0.0, 1.0, 0.0], "C": [0.0, 0.0, 1.0]}[query]
            for query in queries
        ]


class SerialKnowledgeStore(QdrantKnowledgeStore):
    """The pre-1.3.2 candidate retrieval, retained as a regression oracle."""

    def _query_candidates(self, library_ids, vectors, limit):
        return [
            sorted(
                [
                    point
                    for identifier in library_ids
                    for point in self.vectors.query(
                        vector=vector,
                        matches={"knowledge_base_id": identifier},
                        limit=limit,
                    )
                ],
                key=lambda point: point.score,
                reverse=True,
            )
            for vector in vectors
        ]


@pytest.fixture
def stores(tmp_path):
    client, provider = RecordingQdrant(), Embeddings()
    settings = Settings(project_root=tmp_path, vector_size=3)
    serial = SerialKnowledgeStore(settings, provider, client)
    batched = QdrantKnowledgeStore(settings, provider, client)
    client.create_collection(
        settings.qdrant_collection,
        vectors_config=models.VectorParams(size=3, distance=models.Distance.COSINE),
    )
    points = []
    for library in ("alpha", "beta", "gamma", "outside"):
        for index in range(32):
            source = f"folder/document-{index // 8}.md"
            if index == 0:
                source = "skill-materials/references/distilled/README.md"
            text = f"{library} distinct evidence {index}"
            if index in (1, 2):
                text = "Duplicate   text" if index == 1 else "Duplicate\ntext"
            points.append(
                models.PointStruct(
                    id=str(uuid5(NAMESPACE_URL, f"efficiency/{library}/{index}")),
                    vector=[float(index % 3 == axis) for axis in range(3)],
                    payload={
                        "knowledge_base_id": library,
                        "source": source,
                        "text": text,
                        "section": f"section-{index}",
                        "title": f"Title {index}",
                    },
                )
            )
    client.upsert(settings.qdrant_collection, points=points)
    yield serial, batched, client, provider
    client.close()


@pytest.mark.parametrize(
    ("libraries", "queries", "deep"),
    [
        (["alpha"], ["A"], False),
        (["alpha", "beta"], ["A", "B", "C"], True),
        (["alpha", "beta", "gamma"], ["A", "B", "C"], True),
        (["beta", "alpha"], ["C", "A", "B"], True),
        (["alpha", "alpha", "beta"], [" A ", "A", "B"], True),
        (["empty", "alpha"], ["A", "B"], True),
    ],
)
def test_batch_returns_identical_complete_ordered_evidence(
    stores, libraries, queries, deep
):
    serial, batched, client, provider = stores
    expected = serial.search_queries(libraries, queries, deep)
    serial_calls = len(client.singles)
    actual = batched.search_queries(libraries, queries, deep)
    assert actual == expected and len(actual) == (10 if deep else 6)
    assert len(client.singles) == serial_calls
    assert len(client.batches) == 1
    assert len(client.batches[0]) == serial_calls
    assert provider.calls[0] == provider.calls[1]
    assert {item.knowledge_base_id for item in actual} <= set(libraries)
    assert all("README.md" not in item.source for item in actual)
    assert len({" ".join(item.text.split()) for item in actual}) == len(actual)
    assert max(Counter((r.knowledge_base_id, r.source) for r in actual).values()) <= 3
    for request in client.batches[0]:
        assert request.limit == (20 if deep else 12)
        assert request.with_payload is True and request.with_vector is False
        conditions = request.filter.must
        assert len(conditions) == 1
        assert conditions[0].key == "knowledge_base_id"
        assert conditions[0].match.value in libraries


def test_large_library_binding_uses_bounded_batches(stores):
    _, store, client, _ = stores
    libraries = ["alpha", *[f"empty-{index}" for index in range(11)]]
    assert store.search_queries(libraries, ["A", "B", "C"], True)
    assert [len(batch) for batch in client.batches] == [32, 4]
    assert not client.singles


def test_empty_scope_does_not_embed_or_search(stores):
    _, store, client, provider = stores
    assert store.search_queries(["empty"], ["A"], True) == []
    assert store.search_queries([], ["A"], True) == []
    assert not provider.calls and not client.batches and not client.singles


@pytest.mark.parametrize("queries", [["A", "B"], ["A", "B", "C", "D"], [" "]])
def test_query_budget_rejects_before_provider_work(stores, queries):
    _, store, client, provider = stores
    with pytest.raises(ValueError):
        store.search_queries(["alpha"], queries, False)
    assert not provider.calls and not client.batches


def test_incomplete_batch_fails_without_partial_evidence_or_retry(stores, monkeypatch):
    _, store, client, _ = stores
    calls = []

    def incomplete(**kwargs):
        calls.append(kwargs)
        return []

    monkeypatch.setattr(client, "query_batch_points", incomplete)
    with pytest.raises(ValueError, match="incomplete batch"):
        store.search_queries(["alpha"], ["A"], True)
    assert len(calls) == 1 and not client.singles


def test_invalid_dimension_is_rejected_before_batch(stores, monkeypatch):
    _, store, client, provider = stores
    monkeypatch.setattr(provider, "embed", lambda _: [[1.0, 0.0]])
    with pytest.raises(ValueError, match="dimensions"):
        store.search_queries(["alpha"], ["A"], True)
    assert not client.batches


def test_query_failure_is_not_retried(stores, monkeypatch):
    _, store, client, _ = stores
    calls = []

    def fail(**kwargs):
        calls.append(kwargs)
        raise RuntimeError("synthetic unavailable")

    monkeypatch.setattr(client, "query_batch_points", fail)
    with pytest.raises(RuntimeError, match="synthetic unavailable"):
        store.search_queries(["alpha"], ["A"], True)
    assert len(calls) == 1 and not client.singles


@pytest.mark.parametrize(
    ("usage", "expected"),
    [
        (None, (None, None, None)),
        (
            SimpleNamespace(
                prompt_tokens=1200,
                completion_tokens=200,
                prompt_tokens_details=SimpleNamespace(cached_tokens=1024),
            ),
            (1200, 1024, 200),
        ),
        (
            {
                "prompt_tokens": 1200,
                "completion_tokens": 200,
                "prompt_tokens_details": {"cached_tokens": 0},
            },
            (1200, 0, 200),
        ),
        ({"prompt_tokens": 1200, "completion_tokens": 200}, (1200, None, 200)),
        (
            {
                "prompt_tokens": -1,
                "completion_tokens": "private-content",
                "prompt_tokens_details": {"cached_tokens": True},
            },
            (None, None, None),
        ),
        (
            {
                "prompt_tokens": 10,
                "completion_tokens": 2,
                "prompt_tokens_details": {"cached_tokens": 11},
            },
            (10, None, 2),
        ),
    ],
)
def test_usage_is_numeric_only_and_never_changes_request(usage, expected, caplog):
    private = "private-synthetic-health-content"
    calls, options = [], []

    class Client:
        def __init__(self):
            self.chat = self.completions = self

        def with_options(self, **kwargs):
            options.append(kwargs)
            return self

        def create(self, **kwargs):
            calls.append(kwargs)
            return SimpleNamespace(
                usage=usage,
                choices=[
                    SimpleNamespace(
                        finish_reason="stop", message=SimpleNamespace(content=private)
                    )
                ],
            )

    provider = OpenAICompatibleProvider(
        Settings(
            llm_api_key=private,
            llm_base_url="https://synthetic.invalid/v1",
            llm_model="synthetic",
            llm_reasoning_effort="high",
        )
    )
    provider._llm = SimpleNamespace(client=Client(), model="synthetic")
    messages = [
        {"role": "system", "content": "Fixed prefix"},
        {"role": "user", "content": private},
    ]
    with caplog.at_level(logging.INFO, logger="wellness_backend.providers"):
        assert provider.chat(messages) == private
    assert calls == [
        {
            "model": "synthetic",
            "messages": messages,
            "stream": False,
            "reasoning_effort": "high",
        }
    ]
    assert options[0]["max_retries"] == 0
    (record,) = [r for r in caplog.records if r.msg.startswith("Chat usage:")]
    assert record.args[1:] == expected
    assert private not in caplog.text and "private-content" not in caplog.text


def test_tcm_policy_has_one_complete_symptom_sequence():
    class Capture:
        def chat(self, messages, **kwargs):
            self.messages = messages
            return "Synthetic response"

    provider = Capture()
    generate_answer(
        provider, build_skill_registry()["nihaixia"], "怎么调理", None, [], "empty"
    )
    system = provider.messages[0]["content"]
    assert system.count("每个方向单独成点") == 1
    assert system.count("可直接填写的描述示例") == 1
    for requirement in (
        "3–5个有实质区别",
        "2–3个未回答的问题",
        "支持或削弱哪些解释",
        "用户明确要求更多且资料支持",
        "概念或经典学习问题围绕概念直接讲解",
        "不把多个方名或不同方证堆在同一段",
        "不为用户选定处方、剂量或疗程",
        "最高优先级安全规则",
        "当前用户的更正优先于旧记忆",
    ):
        assert requirement in system
