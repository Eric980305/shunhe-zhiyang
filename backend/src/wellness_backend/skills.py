from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path

from .config import ConfigurationError

POLICY_ROOT = Path(__file__).resolve().parent / "skills"


@dataclass(frozen=True)
class SkillDefinition:
    id: str
    name: str
    description: str
    system_prompt: str
    version: str
    planning_prompt: str = ""
    answer_prompt: str = ""


def build_skill_registry(policy_root: Path = POLICY_ROOT) -> dict[str, SkillDefinition]:
    """Load only a reviewed app policy, never an installed reference corpus."""
    items = {}
    for identifier in ("nihaixia", "healing", "frontier"):
        path = policy_root / identifier / "SKILL.md"
        if not path.is_file() or path.is_symlink() or path.parent.is_symlink():
            continue
        raw = path.read_text(encoding="utf-8")
        parts = raw.split("---", 2)
        if len(parts) != 3 or parts[0].strip():
            raise ConfigurationError("Invalid reviewed policy format.")
        metadata = dict(re.findall(r"^([a-z]+):\s*(.+)$", parts[1], re.MULTILINE))
        if metadata.get("name") != identifier or not re.fullmatch(
            r"\d+\.\d+\.\d+", metadata.get("version", "")
        ):
            raise ConfigurationError("Invalid reviewed policy name/version.")
        if not metadata.get("description") or not parts[2].strip() or len(raw) > 16000:
            raise ConfigurationError("Invalid reviewed policy content.")
        body = parts[2].strip()
        sections = re.split(r"^## (Shared|Retrieval|Answer)[ \t]*$", body, flags=re.M)
        if len(sections) > 1:
            if sections[1::2] != ["Shared", "Retrieval", "Answer"]:
                raise ConfigurationError("Invalid reviewed policy stages.")
            shared, retrieval, answer = (value.strip() for value in sections[2::2])
            if not all((shared, retrieval, answer)):
                raise ConfigurationError("Empty reviewed policy stage.")
            planning_prompt = f"{shared}\n\n{retrieval}"
            answer_prompt = f"{shared}\n\n{answer}"
        else:
            planning_prompt = answer_prompt = body
        items[identifier] = SkillDefinition(
            id=identifier,
            name=identifier,
            description=metadata["description"],
            system_prompt=body,
            version=metadata["version"],
            planning_prompt=planning_prompt,
            answer_prompt=answer_prompt,
        )
    return items
