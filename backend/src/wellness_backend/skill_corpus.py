"""Eligibility and provenance for the reviewed installed-skill snapshot."""

from __future__ import annotations

import hashlib

PREFIX = "skill-materials/"
ARCHIVE_REASONS = {
    "references/distilled/README.md": "Navigation instructions, not evidence.",
    "references/distilled/audit-notes.md": "Maintenance audit, not evidence.",
    "references/research/03-expression-dna.md": "Persona imitation, not evidence.",
    "references/research/combined_reference.md": "Combined research duplicate.",
    "references/research/08-clinical-cases.md": "Explicitly superseded summary.",
    "references/distilled/05-clinical-dose-quickref.md": (
        "Dosage conversions require independent review."
    ),
    "references/distilled/06-clinical-dose-c99.md": (
        "Dosage conversions require independent review."
    ),
}


def archive_reason(source: str) -> str | None:
    return (
        ARCHIVE_REASONS.get(source.removeprefix(PREFIX)) if is_managed(source) else None
    )


def is_managed(source: str) -> bool:
    return source.startswith(PREFIX)


def text_identity(text: str) -> str:
    """Bound deduplication memory without claiming semantic equivalence."""
    return hashlib.sha256(" ".join(text.split()).encode("utf-8")).hexdigest()


def source_limitation(source: str) -> str | None:
    if not is_managed(source):
        return None
    category = source.removeprefix(PREFIX).split("/", 1)[0]
    kind = {"modules": "教学资料", "references": "二次整理", "cases": "历史医案"}
    return (
        f"安装 Skill 的{kind.get(category, '历史资料')}快照；"
        "未经独立临床验证或原典校勘。案例疗效、剂量和分类是原资料的描述，"
        "不能推导为用户的诊断、处方、停药建议或疗效承诺。"
    )
