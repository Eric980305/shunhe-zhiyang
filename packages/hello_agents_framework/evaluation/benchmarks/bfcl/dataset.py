"""Validated local contract for textbook-style BFCL records."""

from __future__ import annotations

import json
from collections.abc import Iterable, Iterator, Mapping, Sequence
from copy import deepcopy
from dataclasses import dataclass
from pathlib import Path
from typing import Any

BFCL_CATEGORIES = frozenset({"simple", "multiple", "parallel", "irrelevance"})
BFCL_CATEGORY_FILES = {
    "simple_python": "BFCL_v4_simple_python",
    "simple_java": "BFCL_v4_simple_java",
    "simple_javascript": "BFCL_v4_simple_javascript",
    "multiple": "BFCL_v4_multiple",
    "parallel": "BFCL_v4_parallel",
    "parallel_multiple": "BFCL_v4_parallel_multiple",
    "irrelevance": "BFCL_v4_irrelevance",
    "live_simple": "BFCL_v4_live_simple",
    "live_multiple": "BFCL_v4_live_multiple",
    "live_parallel": "BFCL_v4_live_parallel",
    "live_parallel_multiple": "BFCL_v4_live_parallel_multiple",
    "live_irrelevance": "BFCL_v4_live_irrelevance",
    "live_relevance": "BFCL_v4_live_relevance",
    "multi_turn_base": "BFCL_v4_multi_turn_base",
    "multi_turn_miss_func": "BFCL_v4_multi_turn_miss_func",
    "multi_turn_miss_param": "BFCL_v4_multi_turn_miss_param",
    "multi_turn_long_context": "BFCL_v4_multi_turn_long_context",
    "memory": "BFCL_v4_memory",
    "web_search": "BFCL_v4_web_search",
}


def _validate_functions(sample_id: str, value: Any) -> tuple[dict[str, Any], ...]:
    if not isinstance(value, list) or not value:
        raise ValueError(f"BFCL sample {sample_id!r} requires a function list.")
    functions: list[dict[str, Any]] = []
    names: set[str] = set()
    for function in value:
        if not isinstance(function, Mapping):
            raise TypeError("BFCL function definitions must be objects.")
        name = function.get("name")
        description = function.get("description")
        parameters = function.get("parameters")
        if not isinstance(name, str) or not name.strip():
            raise ValueError("BFCL function name must be a non-empty string.")
        if name in names:
            raise ValueError(f"duplicate BFCL function name: {name!r}.")
        if not isinstance(description, str):
            raise TypeError(f"BFCL function {name!r} description must be a string.")
        if not isinstance(parameters, Mapping):
            raise TypeError(f"BFCL function {name!r} parameters must be an object.")
        names.add(name)
        functions.append(deepcopy(dict(function)))
    return tuple(functions)


def _validate_ground_truth(
    sample_id: str,
    category: str,
    value: Any,
    function_names: set[str],
) -> tuple[dict[str, Any], ...]:
    if not isinstance(value, list):
        raise TypeError(f"BFCL sample {sample_id!r} ground_truth must be a list.")
    expected_count = len(value)
    if category == "simple" and expected_count != 1:
        raise ValueError("simple samples require exactly one function call.")
    if category in {"multiple", "parallel"} and expected_count < 2:
        raise ValueError(f"{category} samples require at least two function calls.")
    if category == "irrelevance" and expected_count:
        raise ValueError("irrelevance samples must not call a function.")

    calls: list[dict[str, Any]] = []
    for call in value:
        if not isinstance(call, Mapping) or set(call) != {"name", "arguments"}:
            raise ValueError(
                "BFCL ground-truth calls require exactly name and arguments."
            )
        name = call["name"]
        arguments = call["arguments"]
        if not isinstance(name, str) or name not in function_names:
            raise ValueError(f"unknown ground-truth function: {name!r}.")
        if not isinstance(arguments, Mapping):
            raise TypeError("BFCL ground-truth arguments must be an object.")
        calls.append({"name": name, "arguments": deepcopy(dict(arguments))})
    return tuple(calls)


@dataclass(frozen=True, slots=True)
class BFCLSample:
    """One BFCL question, its available functions, and expected calls."""

    id: str
    category: str
    question: str
    functions: tuple[dict[str, Any], ...]
    ground_truth: tuple[dict[str, Any], ...]

    @classmethod
    def from_record(
        cls,
        record: Mapping[str, Any],
        *,
        default_category: str | None = None,
    ) -> BFCLSample:
        if not isinstance(record, Mapping):
            raise TypeError("BFCL records must be objects.")
        sample_id = record.get("id")
        category = record.get("category", default_category)
        question = record.get("question")
        if not isinstance(sample_id, str) or not sample_id.strip():
            raise ValueError("BFCL sample id must be a non-empty string.")
        if category not in BFCL_CATEGORIES:
            raise ValueError(f"unsupported BFCL category: {category!r}.")
        if not isinstance(question, str) or not question.strip():
            raise ValueError(f"BFCL sample {sample_id!r} requires a question.")
        functions = _validate_functions(sample_id, record.get("function"))
        ground_truth = _validate_ground_truth(
            sample_id,
            category,
            record.get("ground_truth"),
            {function["name"] for function in functions},
        )
        return cls(sample_id, category, question, functions, ground_truth)


class BFCLNormalizedDataset(Sequence[BFCLSample]):
    """Validated in-memory BFCL sample collection."""

    def __init__(self, samples: Iterable[BFCLSample]) -> None:
        self._samples = tuple(samples)
        if not self._samples:
            raise ValueError("BFCL dataset requires at least one sample.")
        ids = [sample.id for sample in self._samples]
        if len(ids) != len(set(ids)):
            raise ValueError("BFCL sample ids must be unique.")

    @classmethod
    def from_records(
        cls,
        records: Iterable[Mapping[str, Any]],
        *,
        default_category: str | None = None,
    ) -> BFCLNormalizedDataset:
        return cls(
            BFCLSample.from_record(record, default_category=default_category)
            for record in records
        )

    @classmethod
    def from_jsonl(
        cls,
        path: str | Path,
        *,
        default_category: str | None = None,
    ) -> BFCLNormalizedDataset:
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
        return cls.from_records(records, default_category=default_category)

    def __getitem__(self, index: int | slice) -> BFCLSample | tuple[BFCLSample, ...]:
        return self._samples[index]

    def __len__(self) -> int:
        return len(self._samples)

    def __iter__(self) -> Iterator[BFCLSample]:
        return iter(self._samples)


def _read_jsonl(path: Path) -> list[dict[str, Any]]:
    records: list[dict[str, Any]] = []
    with path.open(encoding="utf-8") as source:
        for line_number, line in enumerate(source, start=1):
            if not line.strip():
                continue
            try:
                record = json.loads(line)
            except json.JSONDecodeError as exc:
                raise ValueError(
                    f"invalid JSON in {path.name} line {line_number}."
                ) from exc
            if not isinstance(record, dict):
                raise TypeError(f"{path.name} line {line_number} must be an object.")
            records.append(record)
    return records


class BFCLDataset(Sequence[dict[str, Any]]):
    """Load one BFCL v4 category from an official repository checkout."""

    CATEGORY_MAPPING = BFCL_CATEGORY_FILES

    def __init__(
        self,
        bfcl_data_dir: str | Path = (
            "./temp_gorilla/berkeley-function-call-leaderboard/bfcl_eval/data"
        ),
        category: str | None = None,
    ) -> None:
        self.bfcl_data_dir = Path(bfcl_data_dir).expanduser()
        self.answer_dir = self.bfcl_data_dir / "possible_answer"
        self.category = category or "simple_python"
        self.data: list[dict[str, Any]] = []
        self.ground_truth: dict[str, list[dict[str, Any]]] = {}

    def load(self) -> list[dict[str, Any]]:
        """Load questions and merge matching possible answers by sample ID."""
        filename = self.CATEGORY_MAPPING.get(self.category)
        if filename is None:
            raise ValueError(
                f"unsupported BFCL category {self.category!r}; "
                f"choose one of {self.get_available_categories()!r}."
            )
        question_file = self.bfcl_data_dir / f"{filename}.json"
        if not question_file.is_file():
            raise FileNotFoundError(
                f"BFCL question file not found: {question_file}. "
                "Clone the official BFCL repository or pass its bfcl_eval/data "
                "directory through bfcl_data_dir."
            )

        questions = _read_jsonl(question_file)
        question_ids = _index_records(questions, source=question_file)
        answer_file = self.answer_dir / f"{filename}.json"
        self.ground_truth = {}
        if answer_file.is_file():
            answers = _read_jsonl(answer_file)
            answer_ids = _index_records(answers, source=answer_file)
            if set(question_ids) != set(answer_ids):
                raise ValueError(
                    "BFCL questions and ground truth must have identical ids."
                )
            self.ground_truth = {
                sample_id: deepcopy(record.get("ground_truth", []))
                for sample_id, record in answer_ids.items()
            }

        self.data = []
        for question in questions:
            sample = deepcopy(question)
            sample_id = sample["id"]
            if sample_id in self.ground_truth:
                sample["ground_truth"] = deepcopy(self.ground_truth[sample_id])
            self.data.append(sample)
        return self.data

    def get_available_categories(self) -> list[str]:
        """Return BFCL v4 categories supported by this loader."""
        return list(self.CATEGORY_MAPPING)

    def get_ground_truth(self, sample_id: str) -> list[dict[str, Any]]:
        """Return one sample's possible answers, or an empty list."""
        return deepcopy(self.ground_truth.get(sample_id, []))

    def get_sample(self, index: int) -> dict[str, Any]:
        """Return one loaded sample; load lazily on first access."""
        if not self.data:
            self.load()
        return deepcopy(self.data[index]) if index < len(self.data) else {}

    def __getitem__(self, index: int | slice) -> dict[str, Any] | list[dict[str, Any]]:
        if not self.data:
            self.load()
        return deepcopy(self.data[index])

    def __len__(self) -> int:
        if not self.data:
            self.load()
        return len(self.data)

    def __iter__(self) -> Iterator[dict[str, Any]]:
        if not self.data:
            self.load()
        return iter(deepcopy(self.data))


def _index_records(
    records: Iterable[dict[str, Any]], *, source: Path
) -> dict[str, dict[str, Any]]:
    indexed: dict[str, dict[str, Any]] = {}
    for record in records:
        sample_id = record.get("id")
        if not isinstance(sample_id, str) or not sample_id:
            raise ValueError(f"BFCL records in {source.name} require string ids.")
        if sample_id in indexed:
            raise ValueError(f"duplicate BFCL id {sample_id!r} in {source.name}.")
        indexed[sample_id] = record
    return indexed


__all__ = [
    "BFCL_CATEGORIES",
    "BFCL_CATEGORY_FILES",
    "BFCLDataset",
    "BFCLNormalizedDataset",
    "BFCLSample",
]
