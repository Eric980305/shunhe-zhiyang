"""GAIA leaderboard-compatible quasi-exact final-answer scoring."""

from __future__ import annotations

import re
import string

LIST_SEPARATOR = re.compile(r"\s*[,;]\s*")
WHITESPACE = re.compile(r"\s+")
NUMBER_MARKERS = str.maketrans("", "", "$%,")
ASCII_PUNCTUATION = str.maketrans("", "", string.punctuation)


def normalize_answer(answer: str, *, remove_punctuation: bool = True) -> str:
    """Apply the official scalar-string normalization."""
    if not isinstance(answer, str):
        raise TypeError("answer must be a string.")
    normalized = WHITESPACE.sub("", answer).lower()
    if remove_punctuation:
        normalized = normalized.translate(ASCII_PUNCTUATION)
    return normalized


def _number(answer: str) -> float | None:
    try:
        return float(answer.translate(NUMBER_MARKERS))
    except (TypeError, ValueError):
        return None


def _is_number(answer: str) -> bool:
    return _number(answer) is not None


def quasi_exact_match(predicted: str, expected: str) -> bool:
    """Reproduce the type-dependent comparison in the official GAIA scorer."""
    if not isinstance(predicted, str) or not isinstance(expected, str):
        raise TypeError("predicted and expected answers must be strings.")

    if _is_number(expected):
        predicted_number = _number(predicted)
        return predicted_number is not None and predicted_number == _number(expected)

    if "," in expected or ";" in expected:
        expected_items = LIST_SEPARATOR.split(expected)
        predicted_items = LIST_SEPARATOR.split(predicted)
        if len(predicted_items) != len(expected_items):
            return False
        for predicted_item, expected_item in zip(
            predicted_items, expected_items, strict=True
        ):
            if _is_number(expected_item):
                if _number(predicted_item) != _number(expected_item):
                    return False
            elif normalize_answer(
                predicted_item, remove_punctuation=False
            ) != normalize_answer(expected_item, remove_punctuation=False):
                return False
        return True

    return normalize_answer(predicted) == normalize_answer(expected)


__all__ = ["normalize_answer", "quasi_exact_match"]
