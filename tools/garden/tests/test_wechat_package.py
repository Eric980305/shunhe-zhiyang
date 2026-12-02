"""Regression: subpackages and stale exports must not evade the media check."""

import importlib.util
from pathlib import Path

import pytest

SPEC = importlib.util.spec_from_file_location(
    "garden_wechat_package", Path(__file__).parents[1] / "wechat_package.py"
)
package = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(package)


def test_media_budget_includes_game_subpackage(tmp_path):
    (tmp_path / "static").mkdir()
    (tmp_path / "static/old.jpg").write_bytes(b"a" * 190000)
    game = tmp_path / "pages/herb-garden"
    game.mkdir(parents=True)
    (game / "sprites.png").write_bytes(b"b" * 10000)
    with pytest.raises(ValueError, match="Complete WeChat media"):
        package.audit(tmp_path)


def test_sync_removes_stale_resources_but_preserves_private_preferences(tmp_path):
    source, live, backup = [tmp_path / name for name in ("source", "live", "backup")]
    source.mkdir()
    (source / "app.js").write_text("fresh")
    (live / "static/herb-garden").mkdir(parents=True)
    (live / "static/herb-garden/old.webp").write_bytes(b"old")
    (live / "project.private.config.json").write_text('{"urlCheck":true}')
    inode = live.stat().st_ino
    package.sync_preview(source, live, backup)
    assert live.stat().st_ino == inode, "Preserve the directory DevTools watches"
    assert not (live / "static/herb-garden/old.webp").exists()
    assert (live / "project.private.config.json").read_text() == '{"urlCheck":true}'
    assert (backup / "static/herb-garden/old.webp").read_bytes() == b"old"
    assert (live / "app.js").read_text() == "fresh"


def test_failed_candidate_cannot_replace_working_preview(tmp_path):
    source, live, backup = [tmp_path / name for name in ("source", "live", "backup")]
    source.mkdir()
    live.mkdir()
    (source / "bad.png").write_bytes(b"x" * 200001)
    (live / "app.js").write_text("working")
    with pytest.raises(ValueError):
        package.sync_preview(source, live, backup)
    assert (live / "app.js").read_text() == "working"
    assert not backup.exists()


def test_changed_page_keeps_its_existing_watch_target_and_rollback_copy(tmp_path):
    source, live, backup = [tmp_path / name for name in ("source", "live", "backup")]
    for folder in (source, live):
        (folder / "pages/learning").mkdir(parents=True)
    (source / "pages/learning/history.wxml").write_text("new resume card")
    page = live / "pages/learning/history.wxml"
    page.write_text("old list")
    inode = page.stat().st_ino
    package.sync_preview(source, live, backup)
    assert page.stat().st_ino == inode
    assert page.read_text() == "new resume card"
    assert (backup / "pages/learning/history.wxml").read_text() == "old list"
