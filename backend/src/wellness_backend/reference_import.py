"""Copy the explicitly authorized nihaixia corpus into independent Wellness stores."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import tempfile
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5

from qdrant_client import QdrantClient, models

from .config import load_settings
from .library import KnowledgeBase, Library, document_path, document_paths


def _sha256(path: Path) -> str:
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def import_nihaixia(
    source_documents: Path,
    target: KnowledgeBase,
    client: QdrantClient,
    source_collection: str,
    target_collection: str,
    vector_size: int,
) -> dict[str, object]:
    """Preflight conflicts and scope, then copy originals and upsert existing vectors.

    No source mutation, embedding call, target deletion or document overwrite occurs.
    Interrupted imports retain completed files/batches and can be repeated safely.
    Run while the local operator is not modifying either corpus.
    """
    if source_collection == target_collection:
        raise ValueError("Source and target collections must be distinct.")
    if target.id != "nihaixia" or target.owner_user_id is not None:
        raise ValueError("Target must be the shared nihaixia default library.")
    if source_documents.resolve() == target.root.resolve():
        raise ValueError("Source and target documents must be distinct.")
    if source_documents.is_symlink() or not source_documents.is_dir():
        raise ValueError("Invalid source document root.")
    vectors = client.get_collection(source_collection).config.params.vectors
    if (
        not isinstance(vectors, models.VectorParams)
        or vectors.size != vector_size
        or vectors.distance != models.Distance.COSINE
    ):
        raise ValueError("Source vector dimensions or distance do not match.")
    target_exists = client.collection_exists(target_collection)
    if target_exists:
        params = client.get_collection(target_collection).config.params.vectors
        if (
            not isinstance(params, models.VectorParams)
            or params.size != vector_size
            or params.distance != vectors.distance
        ):
            raise ValueError("Target vector dimensions or distance do not match.")

    files = document_paths(source_documents)
    if not files:
        raise ValueError("Source contains no supported documents.")
    hashes = {}
    for source in files:
        name = source.relative_to(source_documents).as_posix()
        destination = document_path(target.root, name)
        digest = _sha256(source)
        if destination.is_symlink() or (
            destination.exists()
            and (not destination.is_file() or _sha256(destination) != digest)
        ):
            raise ValueError("Destination document differs from the reference.")
        hashes[name] = digest

    scope = models.Filter(
        must=[
            models.FieldCondition(
                key="knowledge_base_id", match=models.MatchValue(value="nihaixia")
            )
        ]
    )
    point_ids = set()
    indexed_sources = set()
    offset = None
    while True:
        records, offset = client.scroll(
            source_collection,
            scroll_filter=scope,
            limit=256,
            offset=offset,
            with_payload=True,
            with_vectors=False,
        )
        for record in records:
            payload = record.payload or {}
            source = payload.get("source")
            text = payload.get("text")
            index = payload.get("chunk_index")
            if (
                not isinstance(source, str)
                or source not in hashes
                or not isinstance(text, str)
                or not text.strip()
                or not isinstance(index, int)
                or index < 0
            ):
                raise ValueError("Index has an invalid or missing document source.")
            digest = hashlib.sha256(text.encode("utf-8")).hexdigest()[:20]
            identifier = str(
                uuid5(NAMESPACE_URL, f"nihaixia:{source}:{index}:{digest}")
            )
            if payload.get("digest") != digest or str(record.id) != identifier:
                raise ValueError("Index chunk identity does not match its source.")
            point_ids.add(identifier)
            indexed_sources.add(source)
        if offset is None:
            break
    if not point_ids:
        raise ValueError("Source has no nihaixia retrieval points.")

    copied = 0
    for source in files:
        name = source.relative_to(source_documents).as_posix()
        destination = document_path(target.root, name, create_parents=True)
        if destination.exists():
            continue
        descriptor, temporary = tempfile.mkstemp(
            dir=destination.parent, prefix=".import-"
        )
        try:
            with os.fdopen(descriptor, "wb") as output, source.open("rb") as original:
                shutil.copyfileobj(original, output)
            if _sha256(Path(temporary)) != hashes[name]:
                raise ValueError("Source document changed during import.")
            # Hard-link publication cannot overwrite a concurrent operator upload.
            os.link(temporary, destination)
            copied += 1
        finally:
            Path(temporary).unlink(missing_ok=True)

    if not target_exists:
        client.create_collection(
            target_collection,
            vectors_config=models.VectorParams(
                size=vector_size, distance=vectors.distance
            ),
        )
        client.create_payload_index(
            target_collection,
            "knowledge_base_id",
            models.PayloadSchemaType.KEYWORD,
        )
    offset = None
    imported_ids = set()
    while True:
        records, offset = client.scroll(
            source_collection,
            scroll_filter=scope,
            limit=256,
            offset=offset,
            with_payload=True,
            with_vectors=True,
        )
        if any(
            str(record.id) not in point_ids
            or not isinstance(record.vector, list)
            or len(record.vector) != vector_size
            for record in records
        ):
            raise ValueError("Source index changed during import.")
        if records:
            client.upsert(
                target_collection,
                [
                    models.PointStruct(
                        id=record.id, vector=record.vector, payload=record.payload
                    )
                    for record in records
                ],
                wait=True,
            )
            imported_ids.update(str(record.id) for record in records)
        if offset is None:
            break
    if imported_ids != point_ids:
        raise ValueError(
            "Source index changed during import; repeat after it is stable."
        )
    return {
        "documents": len(files),
        "copiedDocuments": copied,
        "points": len(imported_ids),
        "indexedDocuments": len(indexed_sources),
        "unindexedDocuments": sorted(set(hashes) - indexed_sources),
        "documentHashes": hashes,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reference-project", type=Path, required=True)
    parser.add_argument("--source-collection", required=True)
    args = parser.parse_args()
    settings = load_settings()
    library = Library(settings.project_root / "data/knowledge_bases")
    target = library.ensure_default()
    client = QdrantClient(url=settings.qdrant_url, api_key=settings.qdrant_api_key)
    try:
        report = import_nihaixia(
            args.reference_project / "data/knowledge_bases/nihaixia/documents",
            target,
            client,
            args.source_collection,
            settings.qdrant_collection,
            settings.vector_size,
        )
    finally:
        client.close()
    provenance = target.root.parent / "reference-import.json"
    provenance.write_text(
        json.dumps(
            {
                **report,
                "sourceProject": str(args.reference_project.resolve()),
                "sourceCollection": args.source_collection,
                "targetCollection": settings.qdrant_collection,
            },
            ensure_ascii=False,
            indent=2,
        )
    )
    provenance.chmod(0o600)
    print(
        json.dumps(
            {
                key: report[key]
                for key in (
                    "documents",
                    "copiedDocuments",
                    "points",
                    "indexedDocuments",
                )
            }
        )
    )


if __name__ == "__main__":
    main()
