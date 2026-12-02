from __future__ import annotations

import hashlib
import re
import shutil
import subprocess
from dataclasses import dataclass
from itertools import zip_longest
from pathlib import Path
from time import monotonic
from typing import Any
from uuid import NAMESPACE_URL, uuid5

from docx import Document as DocxDocument
from docx.table import Table
from hello_agents_framework.memory.rag.document import Document, DocumentProcessor
from hello_agents_framework.memory.storage.qdrant_store import (
    QdrantVectorStore,
    VectorQueryHit,
)
from pypdf import PdfReader
from qdrant_client import QdrantClient, models

from .config import ConfigurationError, Settings
from .library import KnowledgeBase, document_path, document_paths
from .providers import OpenAICompatibleProvider
from .skill_corpus import archive_reason, is_managed, text_identity


@dataclass(frozen=True)
class DocumentChunk:
    id: str
    source: str
    title: str
    section: str
    index: int
    digest: str
    text: str


@dataclass(frozen=True)
class SearchResult:
    id: str
    source: str
    title: str
    section: str
    score: float
    text: str
    knowledge_base_id: str = ""


_HEADING = re.compile(r"^(#{1,6})\s+(.+?)\s*$")


def document_files(root: Path) -> list[Path]:
    return document_paths(root)


def document_text(path: Path) -> str:
    try:
        if path.suffix.lower() == ".pdf":
            extractor = shutil.which("pdftotext")
            if extractor:
                try:
                    result = subprocess.run(
                        [extractor, "-layout", "-enc", "UTF-8", str(path), "-"],
                        capture_output=True,
                        timeout=120,
                        check=False,
                    )
                    if result.returncode == 0:
                        return result.stdout.decode("utf-8", errors="replace").strip()
                except OSError:
                    pass
            return "\n\n".join(
                page.extract_text() or "" for page in PdfReader(path).pages
            )
        if path.suffix.lower() == ".docx":
            # Some source documents contain all their evidence inside tables.
            return "\n\n".join(
                "\n".join(
                    "\t".join(cell.text for cell in row.cells) for row in block.rows
                )
                if isinstance(block, Table)
                else block.text
                for block in DocxDocument(path).iter_inner_content()
            )
        return path.read_text(encoding="utf-8")
    except subprocess.TimeoutExpired as error:
        raise ValueError("PDF 文字提取超时；请检查文件是否损坏或过于复杂。") from error
    except Exception as error:
        if path.suffix.lower() == ".pdf":
            raise ValueError(
                "无法提取 PDF 文字；请检查文件是否损坏或需要密码。"
            ) from error
        raise ValueError("无法读取文档；请检查文件格式或 UTF-8 编码。") from error


def _split_long_text(text: str, limit: int, overlap: int) -> list[str]:
    if len(text) <= limit:
        return [text]
    parts = []
    start = 0
    while start < len(text):
        end = min(len(text), start + limit)
        parts.append(text[start:end].strip())
        if end == len(text):
            break
        start = max(start + 1, end - overlap)
    return [part for part in parts if part]


def chunk_markdown(
    path: Path, root: Path, limit: int, overlap: int, knowledge_base_id: str = ""
) -> list[DocumentChunk]:
    raw = document_text(path)
    relative = path.relative_to(root).as_posix()
    digest = hashlib.sha256(raw.encode("utf-8")).hexdigest()
    if not raw.strip():
        return []
    processor = DocumentProcessor(chunk_size=limit, chunk_overlap=overlap)
    document = Document(
        id=f"{relative}:{digest}", namespace=knowledge_base_id, content=raw
    )
    title_match = re.search(r"^#\s+(.+)$", raw, re.MULTILINE)
    title = title_match.group(1) if title_match else path.stem.replace("_", " ")
    chunks = []
    for chunk in processor.split(document):
        section = str(chunk.metadata.get("heading_path") or title)
        for part in _split_long_text(chunk.content, limit, overlap):
            index = len(chunks)
            part_digest = hashlib.sha256(part.encode("utf-8")).hexdigest()[:20]
            chunks.append(
                DocumentChunk(
                    id=str(
                        uuid5(
                            NAMESPACE_URL,
                            f"{knowledge_base_id}:{relative}:{index}:{part_digest}",
                        )
                    ),
                    source=relative,
                    title=title,
                    section=section,
                    index=index,
                    digest=part_digest,
                    text=part,
                )
            )
    return chunks


class QdrantKnowledgeStore:
    def __init__(
        self,
        settings: Settings,
        provider: OpenAICompatibleProvider,
        client: QdrantClient | None = None,
    ) -> None:
        self._vectors: QdrantVectorStore | None = None
        self.settings = settings
        self.provider = provider
        self.client = client or QdrantClient(
            url=settings.qdrant_url,
            api_key=settings.qdrant_api_key,
            timeout=min(5.0, settings.request_timeout_seconds),
            check_compatibility=False,
        )

    @property
    def collection(self) -> str:
        return self.settings.qdrant_collection

    def connected(self) -> bool:
        self.client.get_collections()
        return True

    def _filter(
        self, knowledge_base_id: str, source: str | None = None
    ) -> models.Filter:
        conditions = [
            models.FieldCondition(
                key="knowledge_base_id",
                match=models.MatchValue(value=knowledge_base_id),
            )
        ]
        if source is not None:
            conditions.append(
                models.FieldCondition(
                    key="source",
                    match=models.MatchValue(value=source),
                )
            )
        return models.Filter(must=conditions)

    @property
    def vectors(self) -> QdrantVectorStore:
        if self._vectors is None:
            try:
                self._vectors = QdrantVectorStore(
                    collection_name=self.collection,
                    vector_size=self.settings.vector_size,
                    client=self.client,
                )
            except ValueError as error:
                raise ConfigurationError(
                    "Knowledge-base vector dimensions do not match server settings."
                ) from error
        return self._vectors

    def ensure_collection(self) -> None:
        # Framework creation validates dimensions; the app adds its access-scope index.
        _ = self.vectors
        self.client.create_payload_index(
            collection_name=self.collection,
            field_name="knowledge_base_id",
            field_schema=models.PayloadSchemaType.KEYWORD,
            wait=True,
        )

    def _point_count(self, knowledge_base_id: str) -> int:
        if not self.client.collection_exists(self.collection):
            return 0
        return int(
            self.client.count(
                collection_name=self.collection,
                count_filter=self._filter(knowledge_base_id),
                exact=True,
            ).count
        )

    def status(self, knowledge_base: KnowledgeBase) -> dict[str, Any]:
        self.client.get_collections()
        count = self._point_count(knowledge_base.id)
        return {"connected": True, "pointCount": count, "ready": count > 0}

    def _existing_sources(
        self, knowledge_base_id: str, source: str | None = None
    ) -> dict[str, str]:
        if not self.client.collection_exists(self.collection):
            return {}
        sources: dict[str, str] = {}
        offset = None
        while True:
            records, offset = self.client.scroll(
                collection_name=self.collection,
                scroll_filter=self._filter(knowledge_base_id, source),
                limit=256,
                offset=offset,
                with_payload=["source"],
                with_vectors=False,
            )
            sources.update(
                (str(record.id), str((record.payload or {}).get("source", "")))
                for record in records
            )
            if offset is None:
                return sources

    def delete_points(self, knowledge_base_id: str, source: str | None = None) -> None:
        if not self.client.collection_exists(self.collection):
            return
        self.client.delete(
            collection_name=self.collection,
            points_selector=models.FilterSelector(
                filter=self._filter(knowledge_base_id, source)
            ),
            wait=True,
        )

    def known_texts(
        self, knowledge_base_id: str, *, source: str | None = None
    ) -> set[str]:
        """Read scoped text hashes; full sync rebuilds managed chunks in file order."""
        identities: set[str] = set()
        if not self.client.collection_exists(self.collection):
            return identities
        offset = None
        while True:
            records, offset = self.client.scroll(
                collection_name=self.collection,
                scroll_filter=self._filter(knowledge_base_id),
                limit=256,
                offset=offset,
                with_payload=["source", "text"],
                with_vectors=False,
            )
            for record in records:
                payload = record.payload or {}
                name, text = payload.get("source", ""), payload.get("text")
                if isinstance(name, str) and isinstance(text, str) and (
                    (source is None and not is_managed(name))
                    or (source is not None and name != source)
                ):
                    identities.add(text_identity(text))
            if offset is None:
                return identities

    def sync(
        self,
        knowledge_base: KnowledgeBase,
        source: str | None = None,
        *,
        known_texts: set[str] | None = None,
    ) -> dict[str, Any]:
        started = monotonic()
        if source is None:
            files = document_files(knowledge_base.root)
        else:
            if archive_reason(source):
                raise ValueError("该资料仅供查阅，尚未获准作为检索证据。")
            path = document_path(knowledge_base.root, source)
            if not path.is_file() or path.is_symlink():
                raise ValueError("找不到该文档。")
            files = [path]
        existing_sources = self._existing_sources(knowledge_base.id, source)
        current_ids: set[str] = set()
        skipped: list[dict[str, str]] = []
        duplicate_chunks = 0
        if known_texts is None and any(
            is_managed(path.relative_to(knowledge_base.root).as_posix())
            for path in files
        ):
            known_texts = self.known_texts(knowledge_base.id, source=source)
        readable_files = 0
        chunk_count = 0
        upserted = 0
        collection_ready = False
        for path in files:
            file_source = path.relative_to(knowledge_base.root).as_posix()
            if reason := archive_reason(file_source):
                skipped.append({"source": file_source, "reason": reason})
                continue
            try:
                document_chunks = chunk_markdown(
                    path,
                    knowledge_base.root,
                    self.settings.chunk_chars,
                    self.settings.chunk_overlap_chars,
                    knowledge_base.id,
                )
            except ValueError as error:
                skipped.append({"source": file_source, "reason": str(error)})
                continue
            if not document_chunks:
                reason = (
                    "没有可提取的文字；扫描版 PDF 需要先做 OCR。"
                    if path.suffix.lower() == ".pdf"
                    else "没有可检索的文字。"
                )
                skipped.append({"source": file_source, "reason": reason})
                continue
            readable_files += 1
            chunk_count += len(document_chunks)
            new_chunks = []
            pending_texts: set[str] = set()
            for chunk in document_chunks:
                identity = text_identity(chunk.text)
                if chunk.id in existing_sources:
                    current_ids.add(chunk.id)
                    if known_texts is not None:
                        known_texts.add(identity)
                elif (
                    is_managed(file_source)
                    and known_texts is not None
                    and (identity in known_texts or identity in pending_texts)
                ):
                    duplicate_chunks += 1
                else:
                    current_ids.add(chunk.id)
                    new_chunks.append(chunk)
                    pending_texts.add(identity)
            if new_chunks and not collection_ready:
                self.ensure_collection()
                collection_ready = True
            for start in range(0, len(new_chunks), 10):
                batch = new_chunks[start : start + 10]
                vectors = self.provider.embed_batches([chunk.text for chunk in batch])
                points = [
                    models.PointStruct(
                        id=chunk.id,
                        vector=vector,
                        payload={
                            "knowledge_base_id": knowledge_base.id,
                            "source": chunk.source,
                            "title": chunk.title,
                            "section": chunk.section,
                            "chunk_index": chunk.index,
                            "digest": chunk.digest,
                            "text": chunk.text,
                        },
                    )
                    for chunk, vector in zip(batch, vectors, strict=True)
                ]
                self.vectors.upsert_many(
                    [(str(point.id), point.vector, point.payload) for point in points],
                    batch_size=10,
                )
                upserted += len(batch)
                if known_texts is not None:
                    known_texts.update(text_identity(chunk.text) for chunk in batch)
        if files and not chunk_count:
            raise ValueError(
                f"文档中没有可检索的文字；{len(skipped)} 份资料未索引。"
                f"首个问题文件：{skipped[0]['source']}。"
                "请检查格式或密码，扫描版 PDF 需要先做 OCR。"
            )
        skipped_sources = {item["source"] for item in skipped}
        stale_ids = sorted(
            point_id
            for point_id, source in existing_sources.items()
            if point_id not in current_ids and source not in skipped_sources
        )
        if stale_ids:
            self.client.delete(
                collection_name=self.collection,
                points_selector=models.PointIdsList(points=stale_ids),
                wait=True,
            )
        return {
            "files": readable_files,
            "chunks": chunk_count,
            "upserted": upserted,
            "staleDeleted": len(stale_ids),
            "durationMs": round((monotonic() - started) * 1_000),
            "skipped": skipped,
            "duplicateChunks": duplicate_chunks,
        }

    def search(
        self, knowledge_base_id: str, question: str, deep_search: bool
    ) -> list[SearchResult]:
        return self.search_queries(knowledge_base_id, [question], deep_search)

    def _query_candidates(
        self, library_ids: list[str], vectors: list[list[float]], limit: int
    ) -> list[list[VectorQueryHit]]:
        # Keep the framework's collection/dimension validation and hit semantics.
        _ = self.vectors
        if any(len(vector) != self.settings.vector_size for vector in vectors):
            raise ValueError("Query vector dimensions do not match server settings.")
        requests = [
            models.QueryRequest(
                query=vector,
                filter=self._filter(identifier),
                limit=limit,
                with_payload=True,
                with_vector=False,
            )
            for vector in vectors
            for identifier in library_ids
        ]
        responses = []
        for start in range(0, len(requests), 32):
            batch = requests[start : start + 32]
            found = self.client.query_batch_points(
                collection_name=self.collection, requests=batch
            )
            if len(found) != len(batch):
                raise ValueError("Knowledge search returned an incomplete batch.")
            responses.extend(found)
        # Response groups retain query/library order, including stable score ties.
        width = len(library_ids)
        return [
            sorted(
                [
                    VectorQueryHit(
                        point_id=str(point.id),
                        score=max(0.0, min(1.0, float(point.score))),
                        payload=dict(point.payload or {}),
                    )
                    for response in responses[start : start + width]
                    for point in response.points
                ],
                key=lambda point: point.score,
                reverse=True,
            )
            for start in range(0, len(responses), width)
        ]

    def search_queries(
        self, knowledge_base_id: str | list[str], queries: list[str], deep_search: bool
    ) -> list[SearchResult]:
        """Interleave scoped results without modifying document vectors."""
        queries = list(
            dict.fromkeys(query.strip() for query in queries if query.strip())
        )
        if not queries or len(queries) > (3 if deep_search else 1):
            raise ValueError("检索查询数量超出预算。")
        library_ids = (
            [knowledge_base_id]
            if isinstance(knowledge_base_id, str)
            else knowledge_base_id
        )
        library_ids = list(dict.fromkeys(library_ids))
        if not any(self._point_count(identifier) for identifier in library_ids):
            return []
        vectors = self.provider.embed(queries)
        target = 10 if deep_search else 6
        candidates = self._query_candidates(library_ids, vectors, target * 2)
        results: list[SearchResult] = []
        per_source: dict[tuple[str, str], int] = {}
        seen: set[str] = set()
        seen_text: set[str] = set()
        # Alternating ranked lists protects subject-specific coverage in comparisons.
        for point in (
            point
            for row in zip_longest(*candidates)
            for point in row
            if point is not None
        ):
            if str(point.point_id) in seen:
                continue
            payload = point.payload or {}
            source = str(payload.get("source", "未知来源"))
            if archive_reason(source):
                continue
            library_id = str(payload.get("knowledge_base_id", ""))
            source_key = (library_id, source)
            if per_source.get(source_key, 0) >= 3:
                continue
            text = str(payload.get("text", "")).strip()
            normalized = " ".join(text.split())
            if not text or normalized in seen_text:
                continue
            seen.add(str(point.point_id))
            # Copies with different point IDs should not consume extra evidence slots.
            seen_text.add(normalized)
            per_source[source_key] = per_source.get(source_key, 0) + 1
            results.append(
                SearchResult(
                    id=str(point.point_id),
                    source=source,
                    title=str(payload.get("title", source)),
                    section=str(payload.get("section", "")),
                    score=float(point.score),
                    text=text,
                    knowledge_base_id=library_id,
                )
            )
            if len(results) == target:
                break
        return results
