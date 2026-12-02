"""Markdown and YAML-backed structured notes for long-running agent tasks."""

from __future__ import annotations

import json
import logging
import os
import re
import tempfile
import threading
import uuid
from collections.abc import Mapping
from copy import deepcopy
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, TypeAlias

import yaml

from ..base import Tool

logger = logging.getLogger(__name__)

NOTE_TYPES = {
    "task_state",
    "conclusion",
    "blocker",
    "action",
    "reference",
    "general",
}
NOTE_ID_PATTERN = re.compile(r"^note_[0-9]{8}_[0-9]{12}_[0-9a-f]{8}$")
MAX_TITLE_LENGTH = 200
MAX_CONTENT_LENGTH = 1_000_000
MAX_TAGS = 20
MAX_TAG_LENGTH = 64
MAX_QUERY_LENGTH = 1_000
MAX_RESULT_LIMIT = 100

NoteMetadata: TypeAlias = dict[str, Any]
NoteRecord: TypeAlias = dict[str, Any]
NoteResult: TypeAlias = str | NoteRecord | list[NoteRecord]


class NoteTool(Tool):
    """Persist structured project notes as Markdown plus a JSON index."""

    name = "note"
    description = (
        "Create, read, update, search, list, summarize, or delete structured "
        "Markdown notes for long-running tasks."
    )

    def __init__(
        self,
        workspace: str | os.PathLike[str] = "./notes",
        max_notes: int = 1000,
    ) -> None:
        if isinstance(max_notes, bool) or not isinstance(max_notes, int):
            raise TypeError("max_notes must be an integer.")
        if max_notes <= 0:
            raise ValueError("max_notes must be positive.")

        raw_workspace = Path(workspace).expanduser()
        self.workspace = raw_workspace.resolve()
        self.workspace.mkdir(parents=True, exist_ok=True)
        if not self.workspace.is_dir():
            raise NotADirectoryError(f"note workspace is not a directory: {self.workspace}")

        self.max_notes = max_notes
        self.index_path = self.workspace / "notes_index.json"
        self._lock = threading.RLock()
        self.index = self._load_index()
        self._prune_missing_notes()
        if not self.index_path.exists():
            self._save_index()

    @property
    def parameters(self) -> dict[str, Any]:
        return {
            "type": "object",
            "properties": {
                "action": {
                    "type": "string",
                    "enum": sorted(
                        {"create", "read", "update", "search", "list", "summary", "delete"}
                    ),
                    "description": "Note lifecycle operation to execute.",
                },
                "note_id": {"type": "string", "description": "Existing note ID."},
                "title": {"type": "string", "description": "Note title."},
                "content": {"type": "string", "description": "Markdown note body."},
                "note_type": {
                    "type": "string",
                    "enum": sorted(NOTE_TYPES),
                    "description": "Structured note category.",
                },
                "tags": {
                    "type": "array",
                    "items": {"type": "string"},
                    "description": "Optional note tags.",
                },
                "query": {"type": "string", "description": "Text search query."},
                "limit": {
                    "type": "integer",
                    "description": f"Maximum results, from 1 to {MAX_RESULT_LIMIT}.",
                },
            },
            "required": ["action"],
            "additionalProperties": False,
        }

    def run(self, parameters: Mapping[str, Any]) -> NoteResult:
        if not isinstance(parameters, Mapping):
            raise TypeError("parameters must be a mapping.")
        values = dict(parameters)
        action = self._required_text(values.pop("action", None), "action")
        allowed_actions = {"create", "read", "update", "search", "list", "summary", "delete"}
        if action not in allowed_actions:
            raise ValueError(f"unsupported note action: {action}")

        with self._lock:
            if action in {"create", "search", "list", "summary"}:
                self._prune_missing_notes()
            if action == "create":
                self._reject_unexpected(values, {"title", "content", "note_type", "tags"})
                return self._create_note(
                    title=values.get("title"),
                    content=values.get("content"),
                    note_type=values.get("note_type", "general"),
                    tags=values.get("tags"),
                )
            if action == "read":
                self._reject_unexpected(values, {"note_id"})
                return self._read_note(self._note_id(values.get("note_id")))
            if action == "update":
                self._reject_unexpected(
                    values,
                    {"note_id", "title", "content", "note_type", "tags"},
                )
                return self._update_note(
                    note_id=self._note_id(values.get("note_id")),
                    title=values.get("title"),
                    content=values.get("content"),
                    note_type=values.get("note_type"),
                    tags=values.get("tags"),
                )
            if action == "search":
                self._reject_unexpected(values, {"query", "limit", "note_type", "tags"})
                return self._search_notes(
                    query=values.get("query"),
                    limit=self._limit(values.get("limit", 10)),
                    note_type=self._optional_note_type(values.get("note_type")),
                    tags=self._optional_tags(values.get("tags")),
                )
            if action == "list":
                self._reject_unexpected(values, {"limit", "note_type", "tags"})
                return self._list_notes(
                    note_type=self._optional_note_type(values.get("note_type")),
                    tags=self._optional_tags(values.get("tags")),
                    limit=self._limit(values.get("limit", 20)),
                )
            if action == "summary":
                self._reject_unexpected(values, set())
                return self._summary()

            self._reject_unexpected(values, {"note_id"})
            return self._delete_note(self._note_id(values.get("note_id")))

    def _create_note(
        self,
        title: Any,
        content: Any,
        note_type: Any = "general",
        tags: Any = None,
    ) -> str:
        if len(self.index) >= self.max_notes:
            raise ValueError(f"note limit reached: {self.max_notes}")
        clean_title = self._bounded_text(title, "title", MAX_TITLE_LENGTH)
        clean_content = self._bounded_text(content, "content", MAX_CONTENT_LENGTH)
        clean_type = self._note_type(note_type)
        clean_tags = self._tags(tags)
        now = datetime.now(timezone.utc)
        note_id = self._new_note_id(now)
        file_path = self._note_path(note_id)
        timestamp = now.isoformat()
        metadata: NoteMetadata = {
            "id": note_id,
            "title": clean_title,
            "type": clean_type,
            "tags": clean_tags,
            "created_at": timestamp,
            "updated_at": timestamp,
        }
        markdown = self._build_markdown(metadata, clean_content)

        self._atomic_write_text(file_path, markdown)
        indexed = {**metadata, "file_path": str(file_path)}
        self.index[note_id] = indexed
        try:
            self._save_index()
        except Exception:
            self.index.pop(note_id, None)
            file_path.unlink(missing_ok=True)
            raise
        return note_id

    def _read_note(self, note_id: str) -> NoteRecord:
        metadata = self._metadata_for(note_id)
        file_path = self._indexed_path(metadata, note_id)
        try:
            raw_content = file_path.read_text(encoding="utf-8")
        except FileNotFoundError as error:
            raise FileNotFoundError(f"note file is missing: {note_id}") from error
        front_matter, content = self._parse_markdown(raw_content)
        if front_matter.get("id") != note_id:
            raise ValueError(f"note metadata ID does not match index: {note_id}")
        self._validate_loaded_metadata(
            {**front_matter, "file_path": str(file_path)},
            note_id,
        )
        return {"metadata": front_matter, "content": content}

    def _update_note(
        self,
        note_id: str,
        title: Any = None,
        content: Any = None,
        note_type: Any = None,
        tags: Any = None,
    ) -> str:
        if title is None and content is None and note_type is None and tags is None:
            raise ValueError("update requires at least one changed field.")

        indexed = self._metadata_for(note_id)
        file_path = self._indexed_path(indexed, note_id)
        original_text = file_path.read_text(encoding="utf-8")
        note = self._read_note(note_id)
        metadata = dict(note["metadata"])
        old_content = note["content"]

        if title is not None:
            metadata["title"] = self._bounded_text(title, "title", MAX_TITLE_LENGTH)
        if content is not None:
            old_content = self._bounded_text(content, "content", MAX_CONTENT_LENGTH)
        if note_type is not None:
            metadata["type"] = self._note_type(note_type)
        if tags is not None:
            metadata["tags"] = self._tags(tags)
        metadata["updated_at"] = datetime.now(timezone.utc).isoformat()

        new_indexed = {**metadata, "file_path": str(file_path)}
        original_indexed = deepcopy(indexed)
        self._atomic_write_text(file_path, self._build_markdown(metadata, old_content))
        self.index[note_id] = new_indexed
        try:
            self._save_index()
        except Exception:
            self.index[note_id] = original_indexed
            self._atomic_write_text(file_path, original_text)
            raise
        return f"✅ 笔记已更新: {metadata['title']}"

    def _search_notes(
        self,
        query: Any,
        limit: int = 10,
        note_type: str | None = None,
        tags: list[str] | None = None,
    ) -> list[NoteRecord]:
        clean_query = self._bounded_text(query, "query", MAX_QUERY_LENGTH)
        query_folded = clean_query.casefold()
        results: list[NoteRecord] = []
        for note_id, metadata in self.index.items():
            if not self._matches_filters(metadata, note_type, tags):
                continue
            try:
                note = self._read_note(note_id)
            except (OSError, ValueError) as error:
                logger.warning("note search skipped %s: %s", note_id, type(error).__name__)
                continue
            content = note["content"]
            title = str(metadata.get("title", ""))
            if query_folded not in title.casefold() and query_folded not in content.casefold():
                continue
            results.append(
                {
                    "note_id": note_id,
                    "title": title,
                    "type": metadata.get("type", "general"),
                    "tags": list(metadata.get("tags", [])),
                    "content": content,
                    "updated_at": metadata.get("updated_at", ""),
                }
            )
        results.sort(key=lambda item: str(item["updated_at"]), reverse=True)
        return results[:limit]

    def _list_notes(
        self,
        note_type: str | None = None,
        tags: list[str] | None = None,
        limit: int = 20,
    ) -> list[NoteRecord]:
        results = [
            deepcopy(metadata)
            for metadata in self.index.values()
            if self._matches_filters(metadata, note_type, tags)
        ]
        results.sort(key=lambda item: str(item.get("updated_at", "")), reverse=True)
        return results[:limit]

    def _summary(self) -> NoteRecord:
        type_counts: dict[str, int] = {}
        for metadata in self.index.values():
            note_type = str(metadata.get("type", "general"))
            type_counts[note_type] = type_counts.get(note_type, 0) + 1
        recent = sorted(
            self.index.values(),
            key=lambda item: str(item.get("updated_at", "")),
            reverse=True,
        )[:5]
        return {
            "total_notes": len(self.index),
            "type_distribution": type_counts,
            "recent_notes": [
                {
                    "id": note["id"],
                    "title": note.get("title", ""),
                    "type": note.get("type", "general"),
                    "updated_at": note.get("updated_at", ""),
                }
                for note in recent
            ],
        }

    def _delete_note(self, note_id: str) -> str:
        metadata = self._metadata_for(note_id)
        file_path = self._indexed_path(metadata, note_id)
        title = str(metadata.get("title", note_id))
        staged_path = self.workspace / f".{note_id}.{uuid.uuid4().hex}.deleting"
        if file_path.exists():
            os.replace(file_path, staged_path)
        del self.index[note_id]
        try:
            self._save_index()
        except Exception:
            self.index[note_id] = metadata
            if staged_path.exists():
                os.replace(staged_path, file_path)
            raise
        staged_path.unlink(missing_ok=True)
        return f"✅ 笔记已删除: {title}"

    def _build_markdown(self, metadata: NoteMetadata, content: str) -> str:
        public_metadata = {key: value for key, value in metadata.items() if key != "file_path"}
        yaml_header = yaml.safe_dump(
            public_metadata,
            allow_unicode=True,
            sort_keys=False,
            default_flow_style=False,
        ).rstrip()
        title = str(public_metadata["title"])
        return f"---\n{yaml_header}\n---\n\n# {title}\n\n{content.rstrip()}\n"

    @staticmethod
    def _parse_markdown(raw_content: str) -> tuple[NoteMetadata, str]:
        if not raw_content.startswith("---\n"):
            return {}, raw_content.strip()
        end = raw_content.find("\n---\n", 4)
        if end < 0:
            raise ValueError("note YAML front matter is not closed.")
        loaded = yaml.safe_load(raw_content[4:end]) or {}
        if not isinstance(loaded, dict):
            raise ValueError("note YAML front matter must be a mapping.")
        metadata = dict(loaded)
        for key in ("created_at", "updated_at"):
            if isinstance(metadata.get(key), datetime):
                metadata[key] = metadata[key].isoformat()
        body = raw_content[end + 5 :].strip()
        expected_heading = f"# {metadata.get('title', '')}"
        if body == expected_heading:
            body = ""
        elif body.startswith(expected_heading + "\n"):
            body = body[len(expected_heading) :].lstrip("\n")
        return metadata, body

    def _load_index(self) -> dict[str, NoteMetadata]:
        if not self.index_path.exists():
            return {}
        try:
            loaded = json.loads(self.index_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as error:
            raise ValueError("notes_index.json is not valid JSON.") from error
        if not isinstance(loaded, dict):
            raise ValueError("notes_index.json must contain an object.")

        validated: dict[str, NoteMetadata] = {}
        for note_id, value in loaded.items():
            if not isinstance(note_id, str) or not NOTE_ID_PATTERN.fullmatch(note_id):
                raise ValueError("notes_index.json contains an invalid note ID.")
            if not isinstance(value, dict) or value.get("id") != note_id:
                raise ValueError(f"notes_index.json entry is invalid: {note_id}")
            metadata = dict(value)
            self._indexed_path(metadata, note_id)
            self._validate_loaded_metadata(metadata, note_id)
            validated[note_id] = metadata
        return validated

    def _save_index(self) -> None:
        serialized = json.dumps(self.index, ensure_ascii=False, indent=2) + "\n"
        self._atomic_write_text(self.index_path, serialized)

    def _prune_missing_notes(self) -> None:
        existing = {
            note_id: metadata
            for note_id, metadata in self.index.items()
            if self._indexed_path(metadata, note_id).is_file()
        }
        if len(existing) == len(self.index):
            return

        original = self.index
        self.index = existing
        try:
            self._save_index()
        except Exception:
            self.index = original
            raise
        logger.warning(
            "removed %d orphaned note index entries",
            len(original) - len(existing),
        )

    def _atomic_write_text(self, target: Path, content: str) -> None:
        target = self._confined_path(target)
        descriptor, temporary_name = tempfile.mkstemp(
            prefix=f".{target.name}.",
            suffix=".tmp",
            dir=self.workspace,
            text=True,
        )
        temporary_path = Path(temporary_name)
        try:
            with os.fdopen(descriptor, "w", encoding="utf-8") as handle:
                handle.write(content)
                handle.flush()
                os.fsync(handle.fileno())
            os.replace(temporary_path, target)
        finally:
            temporary_path.unlink(missing_ok=True)

    def _new_note_id(self, now: datetime) -> str:
        while True:
            timestamp = now.strftime("%Y%m%d_%H%M%S%f")
            note_id = f"note_{timestamp}_{uuid.uuid4().hex[:8]}"
            if note_id not in self.index and not self._note_path(note_id).exists():
                return note_id

    def _note_path(self, note_id: str) -> Path:
        if not NOTE_ID_PATTERN.fullmatch(note_id):
            raise ValueError("note_id has an invalid format.")
        return self._confined_path(self.workspace / f"{note_id}.md")

    def _metadata_for(self, note_id: str) -> NoteMetadata:
        metadata = self.index.get(note_id)
        if metadata is None:
            raise ValueError(f"笔记不存在: {note_id}")
        return deepcopy(metadata)

    def _indexed_path(self, metadata: Mapping[str, Any], note_id: str) -> Path:
        raw_path = metadata.get("file_path")
        if not isinstance(raw_path, str) or not raw_path.strip():
            raise ValueError(f"note index is missing file_path: {note_id}")
        path = self._confined_path(Path(raw_path))
        if path.name != f"{note_id}.md":
            raise ValueError(f"note index path does not match ID: {note_id}")
        return path

    def _confined_path(self, path: Path) -> Path:
        candidate = path.expanduser()
        if not candidate.is_absolute():
            candidate = self.workspace / candidate
        resolved = candidate.resolve(strict=False)
        if not resolved.is_relative_to(self.workspace):
            raise ValueError("note path escapes the configured workspace.")
        return resolved

    @staticmethod
    def _validate_loaded_metadata(metadata: Mapping[str, Any], note_id: str) -> None:
        required = {"id", "title", "type", "tags", "created_at", "updated_at", "file_path"}
        if not required.issubset(metadata):
            raise ValueError(f"notes_index.json entry is incomplete: {note_id}")
        if metadata["type"] not in NOTE_TYPES:
            raise ValueError(f"notes_index.json has an invalid note type: {note_id}")
        if not isinstance(metadata["title"], str) or not isinstance(metadata["tags"], list):
            raise ValueError(f"notes_index.json has invalid metadata: {note_id}")
        title = metadata["title"].strip()
        if not title or len(title) > MAX_TITLE_LENGTH:
            raise ValueError(f"notes_index.json has an invalid title: {note_id}")
        tags = metadata["tags"]
        if len(tags) > MAX_TAGS or any(
            not isinstance(tag, str)
            or not tag.strip()
            or len(tag.strip()) > MAX_TAG_LENGTH
            for tag in tags
        ):
            raise ValueError(f"notes_index.json has invalid tags: {note_id}")
        for key in ("created_at", "updated_at"):
            try:
                parsed = datetime.fromisoformat(str(metadata[key]))
            except ValueError as error:
                raise ValueError(f"notes_index.json has an invalid timestamp: {note_id}") from error
            if parsed.tzinfo is None or parsed.utcoffset() is None:
                raise ValueError(f"notes_index.json timestamp must include a timezone: {note_id}")

    @staticmethod
    def _matches_filters(
        metadata: Mapping[str, Any],
        note_type: str | None,
        tags: list[str] | None,
    ) -> bool:
        if note_type is not None and metadata.get("type") != note_type:
            return False
        if tags:
            note_tags = set(metadata.get("tags", []))
            if note_tags.isdisjoint(tags):
                return False
        return True

    @staticmethod
    def _reject_unexpected(values: Mapping[str, Any], allowed: set[str]) -> None:
        unexpected = set(values) - allowed
        if unexpected:
            raise ValueError("unexpected parameters: " + ", ".join(sorted(unexpected)) + ".")

    @classmethod
    def _note_id(cls, value: Any) -> str:
        note_id = cls._required_text(value, "note_id")
        if not NOTE_ID_PATTERN.fullmatch(note_id):
            raise ValueError("note_id has an invalid format.")
        return note_id

    @classmethod
    def _note_type(cls, value: Any) -> str:
        note_type = cls._required_text(value, "note_type")
        if note_type not in NOTE_TYPES:
            raise ValueError("note_type must be one of: " + ", ".join(sorted(NOTE_TYPES)) + ".")
        return note_type

    @classmethod
    def _optional_note_type(cls, value: Any) -> str | None:
        return None if value is None else cls._note_type(value)

    @classmethod
    def _tags(cls, value: Any) -> list[str]:
        if value is None:
            return []
        if not isinstance(value, list):
            raise TypeError("tags must be a list of strings.")
        if len(value) > MAX_TAGS:
            raise ValueError(f"tags supports at most {MAX_TAGS} values.")
        result: list[str] = []
        seen: set[str] = set()
        for item in value:
            tag = cls._bounded_text(item, "tag", MAX_TAG_LENGTH)
            folded = tag.casefold()
            if folded not in seen:
                result.append(tag)
                seen.add(folded)
        return result

    @classmethod
    def _optional_tags(cls, value: Any) -> list[str] | None:
        return None if value is None else cls._tags(value)

    @staticmethod
    def _limit(value: Any) -> int:
        if isinstance(value, bool) or not isinstance(value, int):
            raise TypeError("limit must be an integer.")
        if not 1 <= value <= MAX_RESULT_LIMIT:
            raise ValueError(f"limit must be between 1 and {MAX_RESULT_LIMIT}.")
        return value

    @classmethod
    def _bounded_text(cls, value: Any, name: str, maximum: int) -> str:
        text = cls._required_text(value, name)
        if len(text) > maximum:
            raise ValueError(f"{name} must not exceed {maximum} characters.")
        return text

    @staticmethod
    def _required_text(value: Any, name: str) -> str:
        if not isinstance(value, str):
            raise TypeError(f"{name} must be a string.")
        text = value.strip()
        if not text:
            raise ValueError(f"{name} must not be empty.")
        return text


__all__ = ["NOTE_TYPES", "NoteTool"]
