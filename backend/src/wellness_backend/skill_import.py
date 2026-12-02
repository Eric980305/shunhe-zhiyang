"""Operator-only snapshot and incremental indexing of authorized skill documents."""

from __future__ import annotations

import argparse
import json
import os
import shutil
import socket
import tempfile
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path

from .config import ConfigurationError, load_settings
from .library import KnowledgeBase, Library, document_path, document_paths
from .providers import OpenAICompatibleProvider, ProviderError
from .rag import QdrantKnowledgeStore
from .reference_import import _sha256
from .skill_corpus import PREFIX, archive_reason


def _receipt(path: Path, report: dict) -> None:
    descriptor, temporary = tempfile.mkstemp(dir=path.parent, prefix=".skill-import-")
    try:
        with os.fdopen(descriptor, "w") as output:
            json.dump(report, output, ensure_ascii=False, indent=2)
        os.replace(temporary, path)
    finally:
        Path(temporary).unlink(missing_ok=True)


def import_skill_documents(
    source_root: Path,
    target: KnowledgeBase,
    store: QdrantKnowledgeStore,
    *,
    progress: Callable[[dict], None] | None = None,
) -> dict:
    """Preflight the entire immutable snapshot before any copy or paid indexing.

    Run offline with no other corpus writers. Existing completed chunks survive
    interruptions; repeating the same source resumes without re-embedding them.
    """
    if target.id != "nihaixia" or target.owner_user_id is not None:
        raise ValueError("Target must be the shared TCM library.")
    if source_root.is_symlink() or not source_root.is_dir():
        raise ValueError("Invalid skill source root.")
    if source_root.resolve() == target.root.resolve():
        raise ValueError("Source and destination must be distinct.")
    snapshot = []
    for category in ("modules", "references", "cases"):
        directory = source_root / category
        if directory.is_symlink() or not directory.is_dir():
            raise ValueError("Missing or unsafe skill category.")
        if any(path.is_symlink() for path in directory.rglob("*")):
            raise ValueError("Skill material must not contain symlinks.")
        files = [path for path in document_paths(directory) if path.suffix == ".md"]
        if not files:
            raise ValueError("Skill category has no Markdown documents.")
        for path in files:
            name = PREFIX + path.relative_to(source_root).as_posix()
            destination = document_path(target.root, name)
            digest = _sha256(path)
            # Validate the supported content before publishing any document.
            path.read_text(encoding="utf-8")
            if destination.is_symlink() or (
                destination.exists()
                and (not destination.is_file() or _sha256(destination) != digest)
            ):
                raise ValueError("Destination differs from the skill snapshot.")
            snapshot.append((path, destination, name, digest))

    receipt = target.root.parent / "skill-corpus-import.json"
    if receipt.is_symlink():
        raise ValueError("Import receipt must not be a symlink.")
    report = {
        "schemaVersion": 1,
        "importedAt": datetime.now(UTC).isoformat(),
        "state": "copying",
        "sourceRoot": str(source_root.resolve()),
        "targetCollection": store.collection,
        "documents": [],
        "copiedDocuments": 0,
        "upserted": 0,
        "duplicateChunks": 0,
    }
    for path, destination, name, digest in snapshot:
        destination = document_path(target.root, name, create_parents=True)
        if not destination.exists():
            descriptor, temporary = tempfile.mkstemp(
                dir=destination.parent, prefix=".skill-import-"
            )
            try:
                with os.fdopen(descriptor, "wb") as output, path.open("rb") as original:
                    shutil.copyfileobj(original, output)
                if _sha256(Path(temporary)) != digest:
                    raise ValueError("Skill source changed during import.")
                os.link(temporary, destination)
                report["copiedDocuments"] += 1
            finally:
                Path(temporary).unlink(missing_ok=True)
        elif _sha256(destination) != digest:
            raise ValueError("Destination changed during import.")
        report["documents"].append(
            {
                "source": name,
                "sha256": digest,
                "archiveReason": archive_reason(name),
                "indexState": "archive" if archive_reason(name) else "pending",
            }
        )
    # Recheck the source snapshot before any embedding calls.
    if any(_sha256(path) != digest for path, _, _, digest in snapshot):
        raise ValueError("Skill source changed during import.")
    report["state"] = "indexing"
    _receipt(receipt, report)
    # ponytail: one scoped scan; add a persistent hash index if it outgrows memory.
    identities = store.known_texts(target.id, source="")
    try:
        for entry in report["documents"]:
            if entry["archiveReason"]:
                continue
            result = store.sync(target, entry["source"], known_texts=identities)
            entry["indexState"] = "complete"
            entry["result"] = result
            report["upserted"] += result["upserted"]
            report["duplicateChunks"] += result["duplicateChunks"]
            _receipt(receipt, report)
            if progress:
                progress(
                    {
                        "source": entry["source"],
                        "upserted": result["upserted"],
                        "duplicateChunks": result["duplicateChunks"],
                    }
                )
    except Exception:
        report["state"] = "interrupted"
        _receipt(receipt, report)
        raise
    report["state"] = "complete"
    _receipt(receipt, report)
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--skill-root", type=Path, required=True)
    args = parser.parse_args()
    # The API mutation lock cannot protect an independent operator process.
    try:
        connection = socket.create_connection(("127.0.0.1", 18085), timeout=1)
    except OSError:
        pass
    else:
        connection.close()
        parser.error("Stop the local API on port 18085 before importing.")
    settings = load_settings()
    provider = OpenAICompatibleProvider(settings)
    store = QdrantKnowledgeStore(settings, provider)
    try:
        target = Library(
            settings.project_root / "data/knowledge_bases"
        ).ensure_default()
        report = import_skill_documents(
            args.skill_root,
            target,
            store,
            progress=lambda item: print(json.dumps(item), flush=True),
        )
        print(
            json.dumps(
                {
                    "state": report["state"],
                    "documents": len(report["documents"]),
                    "upserted": report["upserted"],
                    "duplicateChunks": report["duplicateChunks"],
                }
            )
        )
    except (ConfigurationError, ProviderError) as error:
        # Upstream exception chains may contain credentials or private responses.
        parser.exit(status=1, message=f"{type(error).__name__}: {error}\n")
    except Exception:
        parser.exit(
            status=1,
            message="Skill import failed; completed batches are retained. "
            "Check the snapshot paths and receipt before retrying.\n",
        )
    finally:
        provider.close()
        store.client.close()


if __name__ == "__main__":
    main()
