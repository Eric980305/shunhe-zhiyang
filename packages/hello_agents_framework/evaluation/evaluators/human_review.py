"""Validated, reviewer-scoped generated-data review records."""

from __future__ import annotations

import json
from dataclasses import asdict, dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Literal

from .artifacts import atomic_write_json, atomic_write_text

ReviewStatus = Literal["approved", "rejected", "needs_revision"]
REVIEW_STATUSES = {"approved", "rejected", "needs_revision"}
SCORE_FIELDS = ("correctness", "clarity", "difficulty_match", "completeness")


@dataclass(frozen=True, slots=True)
class HumanReview:
    sample_id: str
    reviewer: str
    correctness: int
    clarity: int
    difficulty_match: int
    completeness: int
    status: ReviewStatus
    comments: str
    reviewed_at: str

    @classmethod
    def create(
        cls,
        *,
        sample_id: str,
        reviewer: str,
        correctness: int,
        clarity: int,
        difficulty_match: int,
        completeness: int,
        status: str,
        comments: str,
    ) -> HumanReview:
        return cls.from_record(
            {
                "sample_id": sample_id,
                "reviewer": reviewer,
                "correctness": correctness,
                "clarity": clarity,
                "difficulty_match": difficulty_match,
                "completeness": completeness,
                "status": status,
                "comments": comments,
                "reviewed_at": datetime.now(UTC).isoformat(),
            }
        )

    @classmethod
    def from_record(cls, record: dict[str, Any]) -> HumanReview:
        expected = {
            "sample_id",
            "reviewer",
            *SCORE_FIELDS,
            "status",
            "comments",
            "reviewed_at",
        }
        if set(record) != expected:
            raise ValueError("human review has an invalid schema.")
        for field in ("sample_id", "reviewer", "reviewed_at"):
            value = record[field]
            if not isinstance(value, str) or not value.strip():
                raise ValueError(f"human review {field} must be a non-empty string.")
        if not isinstance(record["comments"], str):
            raise TypeError("human review comments must be a string.")
        for field in SCORE_FIELDS:
            score = record[field]
            if type(score) is not int or not 1 <= score <= 5:
                raise ValueError(f"human review {field} must be an integer from 1 to 5.")
        status = record["status"]
        if status not in REVIEW_STATUSES:
            raise ValueError("human review status is invalid.")
        try:
            reviewed_at = datetime.fromisoformat(record["reviewed_at"])
        except ValueError as exc:
            raise ValueError("human review reviewed_at must be ISO 8601.") from exc
        if reviewed_at.tzinfo is None:
            raise ValueError("human review reviewed_at must include a timezone.")
        return cls(**record)

    @property
    def average_score(self) -> float:
        return sum(getattr(self, field) for field in SCORE_FIELDS) / len(SCORE_FIELDS)


class HumanReviewStore:
    """Persist one latest record per sample and reviewer as atomic JSONL."""

    def __init__(self, path: str | Path) -> None:
        self.path = Path(path)

    def load(self) -> list[HumanReview]:
        if not self.path.is_file():
            return []
        reviews = []
        with self.path.open(encoding="utf-8") as source:
            for line_number, line in enumerate(source, start=1):
                if not line.strip():
                    continue
                try:
                    record = json.loads(line)
                except json.JSONDecodeError as exc:
                    raise ValueError(
                        f"invalid human review JSON on line {line_number}."
                    ) from exc
                if not isinstance(record, dict):
                    raise TypeError(
                        f"human review line {line_number} must be a JSON object."
                    )
                reviews.append(HumanReview.from_record(record))
        keys = [(review.sample_id, review.reviewer) for review in reviews]
        if len(keys) != len(set(keys)):
            raise ValueError("human review store contains duplicate reviewer records.")
        return reviews

    def upsert(self, review: HumanReview) -> Path:
        if not isinstance(review, HumanReview):
            raise TypeError("review must be a HumanReview.")
        records = {
            (item.sample_id, item.reviewer): item for item in self.load()
        }
        records[(review.sample_id, review.reviewer)] = review
        content = "".join(
            json.dumps(asdict(item), ensure_ascii=False) + "\n"
            for _, item in sorted(records.items())
        )
        return atomic_write_text(self.path, content)

    def get(self, sample_id: str, reviewer: str) -> HumanReview | None:
        return next(
            (
                review
                for review in self.load()
                if review.sample_id == sample_id and review.reviewer == reviewer
            ),
            None,
        )

    def export_reviewer_snapshot(
        self,
        reviewer: str,
        path: str | Path,
    ) -> Path:
        if not isinstance(reviewer, str) or not reviewer.strip():
            raise ValueError("reviewer must be a non-empty string.")
        payload = {
            review.sample_id: {
                "problem_id": review.sample_id,
                "reviewer": review.reviewer,
                "scores": {
                    field: getattr(review, field) for field in SCORE_FIELDS
                },
                "total_score": review.average_score,
                "status": review.status,
                "comments": review.comments,
                "verified_at": review.reviewed_at,
            }
            for review in self.load()
            if review.reviewer == reviewer.strip()
        }
        return atomic_write_json(path, payload)


__all__ = ["HumanReview", "HumanReviewStore", "ReviewStatus"]
