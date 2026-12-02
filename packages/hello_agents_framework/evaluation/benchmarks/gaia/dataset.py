"""Validated local and official Hugging Face dataset contracts for GAIA."""

from __future__ import annotations

import json
from collections import Counter
from collections.abc import Iterable, Iterator, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

DEFAULT_DATASET_NAME = "gaia-benchmark/GAIA"
DEFAULT_DATA_DIR = (
    Path(__file__).resolve().parents[4]
    / "examples"
    / "chapter12_evaluation"
    / "data"
    / "gaia"
)
VALID_SPLITS = {"validation", "test"}


def _field(record: dict[str, Any], official: str, normalized: str) -> Any:
    return record[official] if official in record else record.get(normalized)


def _parse_level(value: Any, sample_id: str) -> int:
    if isinstance(value, str) and value.strip().isdigit():
        value = int(value)
    if type(value) is not int or value not in {1, 2, 3}:
        raise ValueError(f"GAIA sample {sample_id!r} level must be 1, 2, or 3.")
    return value


def _resolve_attachment(base_path: Path | None, value: Any) -> Path | None:
    if value in {None, ""}:
        return None
    if not isinstance(value, str):
        raise TypeError("GAIA file_path must be a string or null.")
    path = Path(value)
    if base_path is None:
        return path
    root = base_path.resolve()
    resolved = (root / path).resolve()
    if not resolved.is_relative_to(root):
        raise ValueError("GAIA attachment path must stay inside the dataset snapshot.")
    return resolved


@dataclass(frozen=True, slots=True)
class GAIASample:
    """One GAIA question, optional attachment, and optional private answer."""

    id: str
    level: int
    question: str
    final_answer: str | None
    file_name: str | None = None
    file_path: Path | None = None
    annotator_metadata: dict[str, Any] | None = None

    @classmethod
    def from_record(
        cls,
        record: dict[str, Any],
        *,
        base_path: Path | None = None,
    ) -> GAIASample:
        sample_id = _field(record, "task_id", "id")
        if not isinstance(sample_id, str) or not sample_id.strip():
            raise ValueError("GAIA sample id must be a non-empty string.")

        question = _field(record, "Question", "question")
        if not isinstance(question, str) or not question.strip():
            raise ValueError(f"GAIA sample {sample_id!r} requires a question.")

        final_answer = _field(record, "Final answer", "final_answer")
        if final_answer in {"", "?"}:
            final_answer = None
        if final_answer is not None and not isinstance(final_answer, str):
            final_answer = str(final_answer)

        file_name = record.get("file_name")
        if file_name == "":
            file_name = None
        if file_name is not None and not isinstance(file_name, str):
            raise TypeError("GAIA file_name must be a string or null.")

        metadata = _field(record, "Annotator Metadata", "annotator_metadata")
        if metadata is not None and not isinstance(metadata, dict):
            raise TypeError("GAIA annotator metadata must be an object or null.")

        return cls(
            id=sample_id,
            level=_parse_level(_field(record, "Level", "level"), sample_id),
            question=question,
            final_answer=final_answer,
            file_name=file_name,
            file_path=_resolve_attachment(base_path, record.get("file_path")),
            annotator_metadata=metadata,
        )


class GAIADataset(Sequence[GAIASample]):
    """GAIA records loaded locally or from an official gated Hub snapshot."""

    def __init__(
        self,
        samples: Iterable[GAIASample] | None = None,
        *,
        dataset_name: str = DEFAULT_DATASET_NAME,
        split: str = "validation",
        level: int | None = None,
        data_dir: str | Path = DEFAULT_DATA_DIR,
        revision: str | None = None,
        token: str | None = None,
    ) -> None:
        if split not in VALID_SPLITS:
            raise ValueError("GAIA split must be 'validation' or 'test'.")
        if level is not None and (type(level) is not int or level not in {1, 2, 3}):
            raise ValueError("GAIA level must be 1, 2, 3, or None.")
        if not isinstance(dataset_name, str) or not dataset_name.strip():
            raise ValueError("GAIA dataset_name must be a non-empty string.")

        self.dataset_name = dataset_name
        self.split = split
        self.level = level
        self.data_dir = Path(data_dir).expanduser()
        self.revision = revision
        self._token = token
        self.snapshot_path: Path | None = None
        self._remote_mode = samples is None
        self._samples = tuple(samples or ())
        if not self._remote_mode:
            self._validate_samples(self._samples)

    @staticmethod
    def _validate_samples(samples: tuple[GAIASample, ...]) -> None:
        if not samples:
            raise ValueError("GAIA dataset requires at least one sample.")
        ids = [sample.id for sample in samples]
        if len(ids) != len(set(ids)):
            raise ValueError("GAIA sample ids must be unique.")

    @classmethod
    def from_records(
        cls,
        records: Iterable[dict[str, Any]],
        *,
        base_path: str | Path | None = None,
    ) -> GAIADataset:
        root = Path(base_path) if base_path is not None else None
        return cls(GAIASample.from_record(record, base_path=root) for record in records)

    @classmethod
    def from_jsonl(cls, path: str | Path) -> GAIADataset:
        source_path = Path(path)
        records: list[dict[str, Any]] = []
        with source_path.open(encoding="utf-8") as source:
            for line_number, line in enumerate(source, start=1):
                if not line.strip():
                    continue
                try:
                    record = json.loads(line)
                except json.JSONDecodeError as exc:
                    raise ValueError(f"invalid JSON on line {line_number}.") from exc
                if not isinstance(record, dict):
                    raise TypeError(f"line {line_number} must contain a JSON object.")
                records.append(record)
        return cls.from_records(records, base_path=source_path.parent)

    def load(self) -> list[GAIASample]:
        """Download the gated snapshot when needed and return normalized samples."""
        if not self._remote_mode:
            return list(self._samples)

        try:
            from huggingface_hub import snapshot_download
            from pandas import notna, read_parquet
        except ImportError as exc:
            raise RuntimeError(
                "GAIA Hub loading requires the 'pandas' and 'huggingface-hub' packages."
            ) from exc

        self.data_dir.mkdir(parents=True, exist_ok=True)
        try:
            snapshot = snapshot_download(
                repo_id=self.dataset_name,
                repo_type="dataset",
                revision=self.revision,
                local_dir=self.data_dir,
                token=self._token,
            )
            metadata_name = (
                "metadata.parquet"
                if self.level is None
                else f"metadata.level{self.level}.parquet"
            )
            metadata_path = Path(snapshot) / "2023" / self.split / metadata_name
            if not metadata_path.is_file():
                raise FileNotFoundError(f"GAIA metadata file not found: {metadata_path}")
            frame = read_parquet(metadata_path)
            frame = frame.where(notna(frame), None)
            records = frame.to_dict(orient="records")
        except Exception as exc:
            message = str(exc).lower()
            if any(term in message for term in ("gated", "401", "403", "access")):
                raise PermissionError(
                    "GAIA access failed. Accept the dataset terms and configure HF_TOKEN "
                    "or run `hf auth login`; the token value is never logged."
                ) from exc
            raise RuntimeError(f"failed to load the official GAIA dataset: {exc}") from exc

        self.snapshot_path = Path(snapshot).resolve()
        self._samples = tuple(
            GAIASample.from_record(dict(record), base_path=self.snapshot_path)
            for record in records
        )
        self._validate_samples(self._samples)
        return list(self._samples)

    def level_counts(self) -> dict[int, int]:
        """Return counts for the currently loaded split."""
        counts = Counter(sample.level for sample in self._samples)
        return {level: counts.get(level, 0) for level in (1, 2, 3)}

    def get_statistics(self) -> dict[str, int | dict[int, int]]:
        """Return the sample count and Level 1/2/3 distribution."""
        return {
            "total_samples": len(self._samples),
            "level_distribution": self.level_counts(),
        }

    def __getitem__(self, index: int | slice) -> GAIASample | tuple[GAIASample, ...]:
        return self._samples[index]

    def __len__(self) -> int:
        return len(self._samples)

    def __iter__(self) -> Iterator[GAIASample]:
        return iter(self._samples)


__all__ = ["GAIADataset", "GAIASample"]
