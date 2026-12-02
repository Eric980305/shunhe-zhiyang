"""BFCL evaluators for official data and normalized local fixtures."""

from __future__ import annotations

import json
import re
import time
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

from .ast_matcher import canonicalize_call, match_call_lists
from .dataset import BFCLDataset, BFCLNormalizedDataset
from .metrics import compute_bfcl_metrics


class BFCLNormalizedEvaluator:
    """Compare precomputed function calls with a validated local dataset."""

    def __init__(
        self,
        dataset: BFCLNormalizedDataset,
        *,
        category_weights: Mapping[str, float] | None = None,
    ) -> None:
        self.dataset = dataset
        self.category_weights = category_weights
        for sample in dataset:
            for expected_call in sample.ground_truth:
                try:
                    canonicalize_call(expected_call)
                except (TypeError, ValueError) as exc:
                    raise ValueError(
                        f"invalid reference call in BFCL sample {sample.id!r}."
                    ) from exc

    def evaluate(
        self,
        predictions: Mapping[str, Sequence[str | Mapping[str, Any]]],
    ) -> dict[str, Any]:
        unknown_ids = sorted(set(predictions) - {sample.id for sample in self.dataset})
        if unknown_ids:
            raise ValueError(
                f"predictions contain unknown sample ids: {unknown_ids!r}."
            )

        details: list[dict[str, Any]] = []
        for sample in self.dataset:
            predicted = predictions.get(sample.id, ())
            if isinstance(predicted, str) or not all(
                isinstance(call, str | Mapping) for call in predicted
            ):
                raise ValueError(
                    f"prediction for {sample.id!r} must contain calls or call objects."
                )
            predicted_calls = list(predicted)
            is_correct = match_call_lists(predicted_calls, sample.ground_truth)
            details.append(
                {
                    "sample_id": sample.id,
                    "category": sample.category,
                    "predicted_calls": predicted_calls,
                    "expected_calls": list(sample.ground_truth),
                    "is_correct": is_correct,
                }
            )
        return {
            "benchmark": "BFCL",
            **compute_bfcl_metrics(
                details,
                category_weights=self.category_weights,
            ),
            "details": details,
        }


class BFCLEvaluator:
    """Run an Agent over official BFCL records and score possible answers."""

    def __init__(
        self,
        dataset: BFCLDataset,
        *,
        category: str | None = None,
        evaluation_mode: str = "ast",
    ) -> None:
        if evaluation_mode != "ast":
            raise ValueError(
                "official BFCL evaluation_mode currently supports only 'ast'."
            )
        self.dataset = dataset
        self.category = category or dataset.category
        self.evaluation_mode = evaluation_mode

    def evaluate(self, agent: Any, max_samples: int | None = None) -> dict[str, Any]:
        """Evaluate at most ``max_samples`` official records with ``agent.run``."""
        if max_samples is not None and max_samples <= 0:
            raise ValueError("max_samples must be positive or None.")
        samples = self.dataset.load()
        if max_samples is not None:
            samples = samples[:max_samples]

        details = [self.evaluate_sample(agent, sample) for sample in samples]
        correct = sum(detail["success"] for detail in details)
        total = len(details)
        accuracy = correct / total if total else 0.0
        return {
            "benchmark": "BFCL",
            "agent_name": getattr(agent, "name", "Unknown"),
            "category": self.category,
            "evaluation_mode": self.evaluation_mode,
            "total_samples": total,
            "correct_samples": correct,
            "overall_accuracy": accuracy,
            "category_metrics": {
                self.category: {
                    "total": total,
                    "correct": correct,
                    "accuracy": accuracy,
                }
            },
            "detailed_results": details,
        }

    def evaluate_sample(self, agent: Any, sample: Mapping[str, Any]) -> dict[str, Any]:
        """Run and score one official single-turn BFCL sample."""
        question = sample.get("question", [])
        expected = sample.get("ground_truth", [])
        prompt = _build_function_calling_prompt(question, sample.get("function", []))
        started = time.perf_counter()
        try:
            response = _run_isolated(agent, prompt)
            predicted = extract_function_calls(response)
            success, score = match_possible_answers(predicted, expected)
            return {
                "sample_id": sample.get("id", ""),
                "question": question,
                "predicted": predicted,
                "expected": expected,
                "response": response,
                "success": success,
                "score": score,
                "execution_time": time.perf_counter() - started,
            }
        # Agent/provider implementations expose different exception types; one
        # failed sample must not discard the rest of a paid evaluation run.
        except Exception as exc:  # noqa: BLE001
            return {
                "sample_id": sample.get("id", ""),
                "question": question,
                "predicted": [],
                "expected": expected,
                "success": False,
                "score": 0.0,
                "execution_time": time.perf_counter() - started,
                "error": f"{type(exc).__name__}: {exc}",
            }

    def export_to_bfcl_format(
        self,
        results: Mapping[str, Any],
        output_path: str | Path,
    ) -> Path:
        """Write the current BFCL v4 JSONL result contract."""
        target = Path(output_path)
        target.parent.mkdir(parents=True, exist_ok=True)
        with target.open("w", encoding="utf-8") as output:
            for detail in results.get("detailed_results", []):
                item = {
                    "id": detail.get("sample_id", ""),
                    "result": ", ".join(
                        _format_call(call) for call in detail.get("predicted", [])
                    ),
                    "inference_log": [
                        {"role": "user", "content": detail.get("question", [])},
                        {"role": "assistant", "content": detail.get("response", "")},
                    ],
                }
                output.write(json.dumps(item, ensure_ascii=False) + "\n")
        return target


def extract_function_calls(response: str) -> list[dict[str, Any]]:
    """Extract JSON, fenced Python, or plain call expressions without execution."""
    if not isinstance(response, str):
        raise TypeError("agent response must be a string.")
    decoder = json.JSONDecoder()
    for index, character in enumerate(response):
        if character not in "[{":
            continue
        try:
            value, _ = decoder.raw_decode(response[index:])
        except json.JSONDecodeError:
            continue
        calls = value if isinstance(value, list) else [value]
        if all(
            isinstance(call, dict)
            and isinstance(call.get("name"), str)
            and isinstance(call.get("arguments", {}), dict)
            for call in calls
        ):
            return [
                {"name": call["name"], "arguments": call.get("arguments", {})}
                for call in calls
            ]

    fenced_blocks = re.findall(
        r"```(?:python)?[ \t]*\r?\n(.*?)```",
        response,
        flags=re.IGNORECASE | re.DOTALL,
    )
    for block in fenced_blocks:
        calls = _parse_call_lines(block)
        if calls:
            return calls
    return _parse_call_lines(response)


def _parse_call_lines(text: str) -> list[dict[str, Any]]:
    calls: list[dict[str, Any]] = []
    for line in text.splitlines():
        candidate = line.strip()
        if candidate.startswith(("- ", "* ")):
            candidate = candidate[2:].strip()
        if not candidate:
            continue
        try:
            calls.append(canonicalize_call(candidate))
        except (ArithmeticError, TypeError, ValueError):
            continue
    return calls


def match_possible_answers(
    predicted: Sequence[Mapping[str, Any]],
    expected: Sequence[Mapping[str, Any]],
) -> tuple[bool, float]:
    """Match official candidate-value answers as an unordered call collection."""
    if not expected:
        return (not predicted, 1.0 if not predicted else 0.0)
    if len(predicted) != len(expected):
        return False, 0.0

    edges = [
        [index for index, answer in enumerate(expected) if _call_matches(call, answer)]
        for call in predicted
    ]
    matched_predictions: dict[int, int] = {}

    def assign(predicted_index: int, seen: set[int]) -> bool:
        for expected_index in edges[predicted_index]:
            if expected_index in seen:
                continue
            seen.add(expected_index)
            previous = matched_predictions.get(expected_index)
            if previous is None or assign(previous, seen):
                matched_predictions[expected_index] = predicted_index
                return True
        return False

    matches = sum(assign(index, set()) for index in range(len(predicted)))
    return matches == len(expected), matches / len(expected)


def _call_matches(call: Mapping[str, Any], answer: Mapping[str, Any]) -> bool:
    if len(answer) != 1 or not isinstance(call.get("arguments", {}), Mapping):
        return False
    expected_name, expected_arguments = next(iter(answer.items()))
    if call.get("name") != expected_name or not isinstance(expected_arguments, Mapping):
        return False
    arguments = call.get("arguments", {})
    if any(name not in expected_arguments for name in arguments):
        return False
    for name, candidates in expected_arguments.items():
        if name not in arguments:
            if not isinstance(candidates, list) or "" not in candidates:
                return False
            continue
        values = candidates if isinstance(candidates, list) else [candidates]
        if not any(_values_equal(arguments[name], value) for value in values):
            return False
    return True


def _values_equal(left: Any, right: Any) -> bool:
    return left == right or str(left) == str(right)


def _format_call(call: Mapping[str, Any]) -> str:
    arguments = call.get("arguments", {})
    rendered = ", ".join(f"{name}={value!r}" for name, value in arguments.items())
    return f"{call.get('name', '')}({rendered})"


def _build_function_calling_prompt(question: Any, functions: Any) -> str:
    return (
        "Return only a JSON array of function calls. Each call must use the shape "
        '{"name": "function_name", "arguments": {}}. Return [] when no '
        "function should be called.\n\n"
        f"Available functions:\n{json.dumps(functions, ensure_ascii=False)}\n\n"
        f"User conversation:\n{json.dumps(question, ensure_ascii=False)}"
    )


def _run_isolated(agent: Any, prompt: str) -> str:
    """Run one benchmark sample without leaking conversation history."""
    get_history = getattr(agent, "get_history", None)
    clear_history = getattr(agent, "clear_history", None)
    add_message = getattr(agent, "add_message", None)
    if not all(
        callable(method) for method in (get_history, clear_history, add_message)
    ):
        return agent.run(prompt)

    previous_history = get_history()
    clear_history()
    try:
        return agent.run(prompt)
    finally:
        clear_history()
        for message in previous_history:
            add_message(message)


__all__ = [
    "BFCLEvaluator",
    "BFCLNormalizedEvaluator",
    "extract_function_calls",
    "match_possible_answers",
]
