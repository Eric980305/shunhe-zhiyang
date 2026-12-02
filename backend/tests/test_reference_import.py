"""Authorized corpus import preserves originals and independent vector scopes."""

import pytest
from qdrant_client import QdrantClient, models

from wellness_backend.library import Library
from wellness_backend.rag import chunk_markdown, document_text
from wellness_backend.reference_import import import_nihaixia


@pytest.fixture
def corpus(tmp_path):
    source = tmp_path / "reference/documents"
    source.mkdir(parents=True)
    (source / "course").mkdir()
    (source / "course/note.md").write_text("# Classical learning\nA learning passage.")
    (source / "scan.pdf").write_bytes(b"Original without indexed text")
    (source / ".DS_Store").write_bytes(b"Ignored metadata")
    library = Library(tmp_path / "wellness/knowledge_bases")
    library.ensure_expert_defaults()
    target = library.get("nihaixia")
    client = QdrantClient(":memory:")
    vectors = models.VectorParams(size=3, distance=models.Distance.COSINE)
    client.create_collection("reference", vectors_config=vectors)
    client.create_collection("wellness", vectors_config=vectors)
    chunk = chunk_markdown(source / "course/note.md", source, 1400, 180, "nihaixia")[0]
    payload = {
        "knowledge_base_id": "nihaixia",
        "source": chunk.source,
        "text": chunk.text,
        "digest": chunk.digest,
        "chunk_index": chunk.index,
        "title": chunk.title,
        "section": chunk.section,
    }
    client.upsert(
        "reference",
        [models.PointStruct(id=chunk.id, vector=[1, 0, 0], payload=payload)],
    )
    client.upsert(
        "reference",
        [
            models.PointStruct(
                id=1,
                vector=[0, 1, 0],
                payload={"knowledge_base_id": "private", "source": "private.txt"},
            )
        ],
    )
    client.upsert(
        "wellness",
        [
            models.PointStruct(
                id=2, vector=[0, 0, 1], payload={"knowledge_base_id": "healing"}
            )
        ],
    )
    yield source, target, client, chunk
    client.close()


def run_import(corpus, **options):
    source, target, client, _ = corpus
    return import_nihaixia(
        source, target, client, "reference", "wellness", 3, **options
    )


def test_import_copies_originals_and_only_authorized_vectors_idempotently(corpus):
    source, target, client, chunk = corpus
    first = run_import(corpus)
    second = run_import(corpus)
    assert first["documents"] == 2 and first["points"] == 1
    assert first["indexedDocuments"] == 1
    assert first["unindexedDocuments"] == ["scan.pdf"]
    assert second["copiedDocuments"] == 0
    assert (target.root / "course/note.md").read_bytes() == (
        source / "course/note.md"
    ).read_bytes()
    assert (target.root / "scan.pdf").read_bytes() == (source / "scan.pdf").read_bytes()
    assert not (target.root / ".DS_Store").exists()
    assert client.count("reference").count == 2
    assert client.count("wellness").count == 2
    assert (
        client.retrieve("wellness", [chunk.id])[0].payload["source"] == "course/note.md"
    )
    assert client.retrieve("wellness", [1]) == []
    assert client.retrieve("wellness", [2])[0].payload["knowledge_base_id"] == "healing"


def test_destination_conflicts_fail_before_copy_or_vector_writes(corpus):
    _, target, client, _ = corpus
    (target.root / "scan.pdf").write_bytes(b"Existing operator document")
    with pytest.raises(ValueError, match="differs"):
        run_import(corpus)
    assert not (target.root / "course/note.md").exists()
    assert (target.root / "scan.pdf").read_bytes() == b"Existing operator document"
    assert client.count("wellness").count == 1


@pytest.mark.parametrize("invalid", ["same_collection", "dimensions", "orphan_source"])
def test_invalid_source_index_fails_before_copy(corpus, invalid):
    source, target, client, chunk = corpus
    if invalid == "same_collection":
        with pytest.raises(ValueError, match="distinct"):
            import_nihaixia(source, target, client, "reference", "reference", 3)
    elif invalid == "dimensions":
        with pytest.raises(ValueError, match="dimensions"):
            import_nihaixia(source, target, client, "reference", "wellness", 4)
    else:
        client.set_payload("reference", {"source": "missing.txt"}, [chunk.id])
        with pytest.raises(ValueError, match="source"):
            run_import(corpus)
    assert not list(target.root.iterdir())
    assert client.count("wellness").count == 1


def test_docx_table_text_is_previewed_and_indexed_in_document_order(tmp_path):
    from docx import Document

    path = tmp_path / "table-notes.docx"
    document = Document()
    document.add_paragraph("Before the table")
    table = document.add_table(rows=1, cols=2)
    table.cell(0, 0).text = "Classical concept"
    table.cell(0, 1).text = "Table-only learning evidence"
    document.add_paragraph("After the table")
    document.save(path)
    text = document_text(path)
    assert text.index("Before the table") < text.index("Table-only learning evidence")
    assert text.index("Table-only learning evidence") < text.index("After the table")
    chunks = chunk_markdown(path, tmp_path, 1400, 180, "nihaixia")
    assert any("Table-only learning evidence" in chunk.text for chunk in chunks)


def test_operator_command_imports_and_records_non_secret_provenance(
    corpus, tmp_path, monkeypatch, capsys
):
    import json
    import shutil
    import sys

    from wellness_backend import reference_import
    from wellness_backend.config import Settings

    source, _, client, _ = corpus
    project = tmp_path / "operator-project"
    reference = tmp_path / "reference-project"
    shutil.copytree(source, reference / "data/knowledge_bases/nihaixia/documents")
    settings = Settings(
        project_root=project, vector_size=3, qdrant_collection="wellness"
    )
    closed = []
    monkeypatch.setattr(reference_import, "load_settings", lambda: settings)
    monkeypatch.setattr(reference_import, "QdrantClient", lambda **kwargs: client)
    monkeypatch.setattr(client, "close", lambda: closed.append(True))
    monkeypatch.setattr(
        sys,
        "argv",
        [
            "reference_import",
            "--reference-project",
            str(reference),
            "--source-collection",
            "reference",
        ],
    )
    reference_import.main()
    report = json.loads(
        (project / "data/knowledge_bases/nihaixia/reference-import.json").read_text()
    )
    assert report["sourceCollection"] == "reference"
    assert report["points"] == 1 and report["documents"] == 2
    assert json.loads(capsys.readouterr().out)["copiedDocuments"] == 2
    assert closed == [True]
