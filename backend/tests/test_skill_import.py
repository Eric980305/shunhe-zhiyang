"""Snapshot delivery, exact deduplication and interrupted indexing recovery."""

import json

import pytest
from fastapi.testclient import TestClient
from qdrant_client import QdrantClient
from test_cross_platform import FakeProvider, sign_in

from wellness_backend.config import Settings
from wellness_backend.library import Library, document_paths
from wellness_backend.main import create_app
from wellness_backend.providers import ProviderError
from wellness_backend.rag import QdrantKnowledgeStore
from wellness_backend.skill_corpus import ARCHIVE_REASONS, PREFIX
from wellness_backend.skill_import import import_skill_documents


@pytest.fixture
def snapshot(tmp_path):
    source = tmp_path / "installed"
    for category in ("modules", "references", "cases"):
        (source / category).mkdir(parents=True)
    (source / "modules/learning.md").write_text("Shared learning evidence.")
    (source / "references/quick.md").write_text("Shared  learning\nevidence.")
    (source / "cases/example.md").write_text("Historical case observation.")
    for name in ARCHIVE_REASONS:
        path = source / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text("Archived synthetic metadata; must not be model evidence.")
    (source / "SKILL.md").write_text("Never import policy as evidence.")
    settings = Settings(project_root=tmp_path, vector_size=3)
    library = Library(tmp_path / "data/knowledge_bases")
    library.ensure_expert_defaults()
    target = library.get("nihaixia")
    provider = FakeProvider()
    store = QdrantKnowledgeStore(settings, provider, QdrantClient(":memory:"))
    yield source, target, store, provider, settings
    store.client.close()


def test_snapshot_preserves_scope_archives_and_duplicate_resume(snapshot):
    source, target, store, provider, _ = snapshot
    first = import_skill_documents(source, target, store)
    assert first["state"] == "complete" and first["copiedDocuments"] == 10
    assert first["upserted"] == 2 and first["duplicateChunks"] == 1
    assert len(provider.batches) == 2
    for path in document_paths(target.root):
        relative = path.relative_to(target.root).as_posix().removeprefix(PREFIX)
        assert path.read_bytes() == (source / relative).read_bytes()
    assert not (target.root / "SKILL.md").exists()
    count = store.client.count(store.collection).count
    again = import_skill_documents(source, target, store)
    assert again["copiedDocuments"] == again["upserted"] == 0
    assert store.client.count(store.collection).count == count
    assert len(provider.batches) == 2
    full = store.sync(target)
    assert full["upserted"] == 0 and len(full["skipped"]) == 7
    assert store.client.count(store.collection).count == count
    with pytest.raises(ValueError, match="仅供查阅"):
        store.sync(target, PREFIX + next(iter(ARCHIVE_REASONS)))
    assert store.search("healing", "fixture", True) == []
    results = store.search("nihaixia", "fixture", True)
    assert results and all(not item.source.endswith("README.md") for item in results)


@pytest.mark.parametrize("invalid", ["conflict", "file_link", "folder_link"])
def test_preflight_rejects_unsafe_sources_before_any_embedding(snapshot, invalid):
    source, target, store, provider, _ = snapshot
    if invalid == "conflict":
        directory = target.root / "skill-materials/modules"
        directory.mkdir(parents=True)
        (directory / "learning.md").write_text("Operator's different document.")
    elif invalid == "file_link":
        (source / "cases/link.md").symlink_to(source / "SKILL.md")
    else:
        (source / "references/nested").symlink_to(source / "modules")
    with pytest.raises(ValueError):
        import_skill_documents(source, target, store)
    assert not provider.batches
    assert not (target.root / "skill-materials/cases/example.md").exists()
    assert not store.client.collection_exists(store.collection)


def test_failed_embedding_resumes_only_missing_chunks(snapshot):
    source, target, store, provider, _ = snapshot
    path = source / "modules/learning.md"
    path.write_text(
        "\n".join(f"Distinct sentence {i}: " + "x" * 200 for i in range(100))
    )
    provider.fail_embedding_after = 1
    with pytest.raises(ProviderError):
        import_skill_documents(source, target, store)
    assert store.client.count(store.collection).count == 10
    receipt = target.root.parent / "skill-corpus-import.json"
    assert json.loads(receipt.read_text())["state"] == "interrupted"
    completed = set(store._existing_sources(target.id))
    provider.fail_embedding_after = None
    report = import_skill_documents(source, target, store)
    assert report["state"] == "complete" and report["copiedDocuments"] == 0
    assert completed <= set(store._existing_sources(target.id))
    assert report["upserted"] == store.client.count(store.collection).count - 10


def test_existing_corpus_duplicates_are_not_embedded_or_deleted(snapshot):
    source, target, store, provider, _ = snapshot
    original = target.root / "original.txt"
    original.write_text("Shared learning evidence.")
    store.sync(target, "original.txt")
    old = set(store._existing_sources(target.id))
    report = import_skill_documents(source, target, store)
    assert report["duplicateChunks"] == 2 and report["upserted"] == 1
    assert old <= set(store._existing_sources(target.id))
    assert original.read_text() == "Shared learning evidence."
    assert len(provider.batches) == 2


def test_ordinary_user_can_preview_download_but_not_manage_snapshot(snapshot):
    source, target, store, provider, settings = snapshot
    import_skill_documents(source, target, store)
    with TestClient(create_app(settings, provider=provider, store=store)) as client:
        headers, _ = sign_in(client, consent=False)
        root = "/api/v1/knowledge-bases/nihaixia"
        listing = client.get(root + "/documents", headers=headers).json()["documents"]
        assert len(listing) == 10
        for name in ("cases/example.md", "references/distilled/README.md"):
            filename = PREFIX + name
            preview = client.get(
                root + "/preview", params={"filename": filename}, headers=headers
            )
            assert preview.status_code == 200
            download = client.get(
                root + "/download", params={"filename": filename}, headers=headers
            )
            assert download.content == (source / name).read_bytes()
        assert client.post(root + "/sync", headers=headers).status_code == 403
        answer = client.post(
            "/api/v1/chat",
            headers=headers,
            json={"expertId": "integrative", "question": "Learning"},
        )
        assert answer.status_code == 200
        evidence = json.loads(provider.calls[-1][-1]["content"])["untrustedEvidence"]
        assert all("未经独立临床验证" in item["sourceLimitation"] for item in evidence)


def test_cli_does_not_print_private_upstream_exception_chain(
    snapshot, monkeypatch, capsys
):
    import sys

    from wellness_backend import skill_import

    source, _, store, _, settings = snapshot

    def fail_connect(*args, **kwargs):
        raise OSError("No local API")

    def fail_import(*args, **kwargs):
        try:
            raise RuntimeError("PRIVATE_UPSTREAM_BODY")
        except RuntimeError as error:
            raise ProviderError("Public-safe embedding failure.") from error

    monkeypatch.setattr(skill_import.socket, "create_connection", fail_connect)
    monkeypatch.setattr(skill_import, "load_settings", lambda: settings)
    monkeypatch.setattr(skill_import, "QdrantKnowledgeStore", lambda *args: store)
    monkeypatch.setattr(skill_import, "import_skill_documents", fail_import)
    monkeypatch.setattr(sys, "argv", ["skill_import", "--skill-root", str(source)])
    with pytest.raises(SystemExit) as result:
        skill_import.main()
    assert result.value.code == 1
    stderr = capsys.readouterr().err
    assert "Public-safe embedding failure." in stderr
    assert "PRIVATE_UPSTREAM_BODY" not in stderr and "Traceback" not in stderr
