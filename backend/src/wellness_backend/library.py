from __future__ import annotations

import json
import shutil
from dataclasses import dataclass
from pathlib import Path
from uuid import uuid4

SUPPORTED_SUFFIXES = frozenset({".md", ".txt", ".pdf", ".docx"})
MAX_UPLOAD_BYTES = 20 * 1024 * 1024
DEFAULT_KNOWLEDGE_BASE_ID = "nihaixia"
DEFAULT_KNOWLEDGE_BASE_NAME = "倪海厦中医知识库"
DEFAULT_EXPERT_LIBRARIES = {
    "nihaixia": (DEFAULT_KNOWLEDGE_BASE_NAME, "integrative"),
    "healing": ("心灵疗愈知识库", "healing"),
    "frontier": ("前沿医学知识库", "frontier"),
}


@dataclass(frozen=True)
class KnowledgeBase:
    id: str
    name: str
    root: Path
    owner_user_id: str | None = None
    expert_ids: tuple[str, ...] = ()


def validate_filename(filename: str) -> str:
    parts = filename.split("/")
    if (
        not filename
        or len(filename) > 500
        or "\\" in filename
        or "\x00" in filename
        or any(not part or len(part) > 200 or part.startswith(".") for part in parts)
        or Path(filename).suffix.lower() not in SUPPORTED_SUFFIXES
    ):
        raise ValueError("文件名无效；仅支持 .md、.txt、.pdf 和 .docx 文件。")
    return filename


def document_path(root: Path, filename: str, *, create_parents: bool = False) -> Path:
    parts = validate_filename(filename).split("/")
    if root.is_symlink():
        raise ValueError("知识库目录不能是符号链接。")
    parent = root
    for part in parts[:-1]:
        parent /= part
        if parent.is_symlink() or (parent.exists() and not parent.is_dir()):
            raise ValueError("文档目录无效。")
        if create_parents:
            parent.mkdir(mode=0o700, exist_ok=True)
    return parent / parts[-1]


def document_paths(root: Path) -> list[Path]:
    if not root.is_dir() or root.is_symlink():
        return []
    return [
        path
        for path in sorted(root.rglob("*"))
        if path.is_file()
        and not path.is_symlink()
        and path.suffix.lower() in SUPPORTED_SUFFIXES
        and all(not part.startswith(".") for part in path.relative_to(root).parts)
        and all(
            not parent.is_symlink()
            for parent in path.parents
            if parent != root and root in parent.parents
        )
    ]


class Library:
    def __init__(self, root: Path) -> None:
        if root.is_symlink() or root.parent.is_symlink():
            raise ValueError("Knowledge-base root must not be a symlink.")
        self.root = root

    def list(self) -> list[KnowledgeBase]:
        if not self.root.is_dir():
            return []
        items = []
        for directory in sorted(
            self.root.iterdir(),
            key=lambda path: (path.name != DEFAULT_KNOWLEDGE_BASE_ID, path.name),
        ):
            if not directory.is_dir() or directory.is_symlink():
                continue
            metadata = directory / "metadata.json"
            if not metadata.is_file() or metadata.is_symlink():
                continue
            try:
                details = json.loads(metadata.read_text(encoding="utf-8"))
                name = details["name"]
            except (OSError, ValueError, KeyError, TypeError):
                continue
            if isinstance(name, str) and name.strip():
                owner = (
                    None
                    if directory.name in DEFAULT_EXPERT_LIBRARIES
                    else details.get("ownerUserId")
                )
                if (
                    directory.name not in DEFAULT_EXPERT_LIBRARIES
                    and "ownerUserId" in details
                    and (not isinstance(owner, str) or not owner)
                ):
                    continue
                bindings = details.get("expertIds", [])
                if directory.name in DEFAULT_EXPERT_LIBRARIES:
                    bindings = [DEFAULT_EXPERT_LIBRARIES[directory.name][1]]
                if not isinstance(bindings, list) or any(
                    not isinstance(value, str)
                    or value not in {"integrative", "healing", "frontier"}
                    for value in bindings
                ):
                    continue
                items.append(
                    KnowledgeBase(
                        directory.name,
                        name,
                        directory / "documents",
                        owner,
                        tuple(dict.fromkeys(bindings)) if owner is None else (),
                    )
                )
        return items

    def get(self, knowledge_base_id: str) -> KnowledgeBase | None:
        return next(
            (item for item in self.list() if item.id == knowledge_base_id), None
        )

    def ensure_default(self) -> KnowledgeBase:
        return self._ensure_shared(DEFAULT_KNOWLEDGE_BASE_ID)

    def ensure_expert_defaults(self) -> None:
        for identifier in DEFAULT_EXPERT_LIBRARIES:
            self._ensure_shared(identifier)

    def _ensure_shared(self, identifier: str) -> KnowledgeBase:
        name, expert_id = DEFAULT_EXPERT_LIBRARIES[identifier]
        directory = self.root / identifier
        directory.mkdir(mode=0o700, parents=True, exist_ok=True)
        if directory.is_symlink():
            raise ValueError("默认知识库目录不能是符号链接。")
        documents = directory / "documents"
        documents.mkdir(mode=0o700, exist_ok=True)
        if documents.is_symlink():
            raise ValueError("默认知识库文档目录不能是符号链接。")
        metadata = directory / "metadata.json"
        if metadata.is_symlink():
            raise ValueError("默认知识库配置不能是符号链接。")
        if not metadata.exists():
            metadata.write_text(
                json.dumps(
                    {"name": name, "expertIds": [expert_id]}, ensure_ascii=False
                ),
                encoding="utf-8",
            )
        return KnowledgeBase(identifier, name, documents, expert_ids=(expert_id,))

    def create(
        self, name: str, owner_user_id: str | None, expert_ids: tuple[str, ...] = ()
    ) -> KnowledgeBase:
        name = name.strip()
        if not 1 <= len(name) <= 80:
            raise ValueError("知识库名称须为 1–80 个字符。")
        if any(
            item.name.casefold() == name.casefold()
            and (
                item.id == DEFAULT_KNOWLEDGE_BASE_ID
                or item.owner_user_id in (None, owner_user_id)
            )
            for item in self.list()
        ):
            raise ValueError("知识库名称已存在。")
        self.root.mkdir(mode=0o700, parents=True, exist_ok=True)
        directory = self.root / uuid4().hex
        directory.mkdir(mode=0o700)
        (directory / "documents").mkdir(mode=0o700)
        (directory / "metadata.json").write_text(
            json.dumps(
                {
                    "name": name,
                    **({"ownerUserId": owner_user_id} if owner_user_id else {}),
                    "expertIds": list(expert_ids) if owner_user_id is None else [],
                },
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )
        return KnowledgeBase(
            directory.name, name, directory / "documents", owner_user_id, expert_ids
        )

    def delete(self, knowledge_base: KnowledgeBase) -> None:
        if knowledge_base.id in DEFAULT_EXPERT_LIBRARIES:
            raise ValueError("默认知识库不能删除。")
        directory = knowledge_base.root.parent
        if directory.parent != self.root or directory.is_symlink():
            raise ValueError("知识库目录无效。")
        shutil.rmtree(directory)

    def documents(self, knowledge_base: KnowledgeBase) -> list[str]:
        return [
            path.relative_to(knowledge_base.root).as_posix()
            for path in document_paths(knowledge_base.root)
        ]
