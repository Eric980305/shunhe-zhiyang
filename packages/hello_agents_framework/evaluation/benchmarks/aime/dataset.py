"""Validated local and Hugging Face contracts for the AIME benchmark."""

from __future__ import annotations

import json
from collections.abc import Iterable, Iterator, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

DEFAULT_DATASET_NAME = "TianHongZXY/aime-1983-2025"
DEFAULT_DATA_DIR = (
    Path(__file__).resolve().parents[4]
    / "examples"
    / "chapter12_evaluation"
    / "data"
    / "aime"
)
DEFAULT_SPLIT = "test"
ALLOWED_TOPICS = {
    "Algebra",
    "Geometry",
    "Number Theory",
    "Combinatorics",
    "Probability",
}


@dataclass(frozen=True, slots=True)
class AIMESample:
    """One problem and answer, with an optional worked solution."""

    id: str
    problem: str
    answer: str
    solution: str | None = None
    topic: str | None = None
    reference_id: str | None = None

    @classmethod
    def from_record(
        cls,
        record: dict[str, Any],
        *,
        generated_id: str | None = None,
    ) -> AIMESample:
        sample_id = record.get("id", generated_id)
        if sample_id is not None and not isinstance(sample_id, str):
            if isinstance(sample_id, bool):
                raise TypeError("AIME id must be a string or integer.")
            sample_id = str(sample_id)
        if not isinstance(sample_id, str) or not sample_id.strip():
            raise ValueError("AIME id must be a non-empty string.")

        problem = record.get("problem")
        if not isinstance(problem, str) or not problem.strip():
            raise ValueError(f"AIME sample {sample_id!r} requires a problem.")

        answer = record.get("answer")
        if answer is not None and not isinstance(answer, str):
            answer = str(answer)
        if not isinstance(answer, str) or not answer.strip():
            raise ValueError(f"AIME sample {sample_id!r} requires an answer.")

        solution = record.get("solution")
        if solution is not None and (
            not isinstance(solution, str) or not solution.strip()
        ):
            raise ValueError(
                f"AIME sample {sample_id!r} solution must be non-empty when present."
            )

        topic = record.get("topic")
        if topic is not None and topic not in ALLOWED_TOPICS:
            raise ValueError(
                f"AIME sample {sample_id!r} topic must be one of {sorted(ALLOWED_TOPICS)!r}."
            )

        reference_id = record.get("reference_id")
        if reference_id is not None and (
            not isinstance(reference_id, str) or not reference_id.strip()
        ):
            raise ValueError(
                f"AIME sample {sample_id!r} reference_id must be non-empty when present."
            )

        return cls(
            id=sample_id.strip(),
            problem=problem.strip(),
            answer=answer.strip(),
            solution=solution.strip() if solution is not None else None,
            topic=topic,
            reference_id=reference_id.strip() if reference_id is not None else None,
        )

    def require_generated_package(self) -> None:
        """Fail when a generated package lacks a solution or canonical answer."""
        if self.solution is None:
            raise ValueError(
                f"generated AIME sample {self.id!r} requires a worked solution."
            )
        if not self.answer.isascii() or not self.answer.isdigit():
            raise ValueError(
                f"generated AIME sample {self.id!r} answer must be an integer from 0 to 999."
            )
        if self.topic not in ALLOWED_TOPICS:
            raise ValueError(
                f"generated AIME sample {self.id!r} requires a supported topic."
            )
        if not 0 <= int(self.answer) <= 999:
            raise ValueError(
                f"generated AIME sample {self.id!r} answer must be an integer from 0 to 999."
            )


class AIMEDataset(Sequence[AIMESample]):
    """AIME-style records loaded locally or from a Hub Parquet snapshot."""

    def __init__(
        self,
        samples: Iterable[AIMESample] | None = None,
        *,
        dataset_name: str = DEFAULT_DATASET_NAME,
        split: str = DEFAULT_SPLIT,
        data_dir: str | Path = DEFAULT_DATA_DIR,
        revision: str | None = None,
        token: str | None = None,
    ) -> None:
        if not isinstance(dataset_name, str) or not dataset_name.strip():
            raise ValueError("AIME dataset_name must be a non-empty string.")
        if not isinstance(split, str) or not split.strip():
            raise ValueError("AIME split must be a non-empty string.")

        self.dataset_name = dataset_name
        self.split = split
        self.data_dir = Path(data_dir).expanduser()
        self.revision = revision
        self._token = token
        self.snapshot_path: Path | None = None
        self._remote_mode = samples is None
        self._samples = tuple(samples or ())
        if not self._remote_mode:
            self._validate_samples(self._samples)

    @staticmethod
    def _validate_samples(samples: tuple[AIMESample, ...]) -> None:
        if not samples:
            raise ValueError("AIME dataset requires at least one sample.")
        ids = [sample.id for sample in samples]
        if len(ids) != len(set(ids)):
            raise ValueError("AIME sample ids must be unique.")

    @classmethod
    def from_records(cls, records: Iterable[dict[str, Any]]) -> AIMEDataset:
        return cls(AIMESample.from_record(record) for record in records)

    @classmethod
    def from_jsonl(cls, path: str | Path) -> AIMEDataset:
        records: list[dict[str, Any]] = []
        with Path(path).open(encoding="utf-8") as source:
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
        return cls.from_records(records)

    @classmethod
    def from_json(cls, path: str | Path) -> AIMEDataset:
        """Load a generated artifact containing a list or a `problems` array."""
        try:
            payload = json.loads(Path(path).read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            raise ValueError("generated AIME artifact must be valid JSON.") from exc
        if isinstance(payload, dict):
            schema_version = payload.get("schema_version")
            if schema_version is not None and schema_version != "aime-generated.v1":
                raise ValueError("generated AIME artifact has an incompatible schema.")
            records = payload.get("problems")
        else:
            records = payload
        if not isinstance(records, list) or not all(
            isinstance(record, dict) for record in records
        ):
            raise ValueError("generated AIME artifact requires a problems array.")
        return cls.from_records(records)

    def load(self) -> list[AIMESample]:
        """Download the configured snapshot when needed and normalize its split."""
        if not self._remote_mode:
            return list(self._samples)

        try:
            from huggingface_hub import snapshot_download
            from pandas import notna, read_parquet
        except ImportError as exc:
            raise RuntimeError(
                "AIME Hub loading requires pandas and huggingface-hub."
            ) from exc

        self.data_dir.mkdir(parents=True, exist_ok=True)
        try:
            snapshot = Path(
                snapshot_download(
                    repo_id=self.dataset_name,
                    repo_type="dataset",
                    revision=self.revision,
                    local_dir=self.data_dir,
                    token=self._token,
                    max_workers=1,
                )
            )
            records: list[dict[str, Any]] = []
            parquet_files = sorted((snapshot / "data").glob(f"{self.split}-*.parquet"))
            jsonl_path = snapshot / f"{self.split}.jsonl"
            if parquet_files:
                for frame in (read_parquet(path) for path in parquet_files):
                    if not {"problem", "answer"}.issubset(frame.columns):
                        raise ValueError(
                            "AIME Hub schema requires problem and answer columns."
                        )
                    clean = frame.where(notna(frame), None)
                    records.extend(clean.to_dict(orient="records"))
            else:
                jsonl_files = sorted(snapshot.glob("*.jsonl"))
                if not jsonl_path.is_file() and len(jsonl_files) == 1:
                    jsonl_path = jsonl_files[0]
            if not parquet_files and jsonl_path.is_file():
                with jsonl_path.open(encoding="utf-8") as source:
                    for line_number, line in enumerate(source, start=1):
                        if not line.strip():
                            continue
                        record = json.loads(line)
                        if not isinstance(record, dict):
                            raise TypeError(
                                f"AIME Hub line {line_number} must be a JSON object."
                            )
                        if not {"problem", "answer"}.issubset(record):
                            raise ValueError(
                                "AIME Hub schema requires problem and answer fields."
                            )
                        records.append(record)
            elif not parquet_files:
                raise FileNotFoundError(
                    f"AIME split {self.split!r} was not found under {snapshot}."
                )
        except Exception as exc:
            raise RuntimeError(f"failed to load the AIME reference dataset: {exc}") from exc

        self.snapshot_path = snapshot.resolve()
        self._samples = tuple(
            AIMESample.from_record(
                dict(record),
                generated_id=f"{self.split}-{index:04d}",
            )
            for index, record in enumerate(records)
        )
        self._validate_samples(self._samples)
        return list(self._samples)

    def get_statistics(self) -> dict[str, Any]:
        """Report corpus size and non-canonical AIME answer strings."""
        noncanonical = [
            sample.id
            for sample in self._samples
            if not (
                sample.answer.isascii()
                and sample.answer.isdigit()
                and 0 <= int(sample.answer) <= 999
            )
        ]
        return {
            "total_samples": len(self._samples),
            "with_solutions": sum(sample.solution is not None for sample in self._samples),
            "topic_distribution": {
                topic: sum(sample.topic == topic for sample in self._samples)
                for topic in sorted(ALLOWED_TOPICS)
                if any(sample.topic == topic for sample in self._samples)
            },
            "noncanonical_answer_ids": noncanonical,
        }

    def __getitem__(self, index: int | slice) -> AIMESample | tuple[AIMESample, ...]:
        return self._samples[index]

    def __len__(self) -> int:
        return len(self._samples)

    def __iter__(self) -> Iterator[AIMESample]:
        return iter(self._samples)


__all__ = ["ALLOWED_TOPICS", "AIMEDataset", "AIMESample"]
