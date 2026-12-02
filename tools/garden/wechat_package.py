"""Audit the complete WeChat export and replace previews without stale files."""

from pathlib import Path
import json
import re
import shutil
import tempfile

MEDIA = re.compile(
    r"\.(png|jpe?g|gif|webp|avif|svg|bmp|mp3|wav|ogg|aac|m4a|flac)$", re.I
)
CLINIC_MEDIA = {
    'pages/herb-garden/static/clinic/interior-v1.jpg',
    'pages/herb-garden/static/clinic/visitors-v1.png',
    'pages/herb-garden/static/clinic/physician-v1.png',
}


def audit(directory):
    files = [p for p in directory.rglob("*") if p.is_file()]
    sizes = {
        name: sum(
            p.stat().st_size
            for p in files
            if p.relative_to(directory).as_posix().startswith("pages/herb-garden/")
            == (name == "game")
        )
        for name in ("main", "game")
    }
    sizes["mediaBytes"] = sum(p.stat().st_size for p in files if MEDIA.search(p.name))
    sizes["mediaFiles"] = sum(bool(MEDIA.search(p.name)) for p in files)
    if any(sizes[name] >= 2 * 1024 * 1024 for name in ("main", "game")):
        raise ValueError("WeChat package exceeds 2 MiB: " + json.dumps(sizes))
    clinic = [p for p in files if p.relative_to(directory).as_posix() in CLINIC_MEDIA]
    clinic_bytes = sum(p.stat().st_size for p in clinic)
    if sizes["mediaBytes"] >= 200000:
        raise ValueError(
            "Complete WeChat media exceeds the 200,000-byte gate: " + json.dumps(sizes)
        )
    sizes['clinicMediaBytes'] = clinic_bytes
    return sizes


def sync_preview(source, target, backup):
    audit(source)
    if backup.exists():
        raise ValueError("Preview backup already exists; preserve it")
    target.parent.mkdir(parents=True, exist_ok=True)
    prepared = Path(tempfile.mkdtemp(prefix=".garden-wechat-", dir=target.parent))
    previous = target / "project.private.config.json"
    private_bytes = previous.read_bytes() if previous.is_file() else None
    try:
        shutil.copytree(source, prepared, dirs_exist_ok=True)
        if private_bytes is not None:
            (prepared / "project.private.config.json").write_bytes(private_bytes)
        audit(prepared)
        backup.parent.mkdir(parents=True, exist_ok=True)
        if target.exists():
            shutil.copytree(target, backup)
        try:
            _replace_contents(prepared, target)
        except BaseException:
            if backup.exists():
                _replace_contents(backup, target)
            raise
        return audit(target)
    finally:
        if prepared.exists():
            shutil.rmtree(prepared)


def _replace_contents(source, target):
    # DevTools watches the live directory and existing child files. Renaming the
    # root disconnects those watchers and can keep previewing an old code index.
    target.mkdir(parents=True, exist_ok=True)
    for path in source.rglob("*"):
        destination = target / path.relative_to(source)
        if path.is_dir():
            destination.mkdir(parents=True, exist_ok=True)
        elif path.is_file():
            if (
                not destination.is_file()
                or path.read_bytes() != destination.read_bytes()
            ):
                shutil.copy2(path, destination)
    for path in sorted(target.rglob("*"), key=lambda p: len(p.parts), reverse=True):
        if not (source / path.relative_to(target)).exists():
            if path.is_dir():
                path.rmdir()
            else:
                path.unlink()
