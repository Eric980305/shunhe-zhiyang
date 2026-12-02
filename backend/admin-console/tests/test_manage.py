"""Canonical launcher checks never open real browsers or signal live services."""

import importlib.util
import json
import plistlib
import sqlite3
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest


@pytest.fixture
def launcher(tmp_path, monkeypatch):
    spec = importlib.util.spec_from_file_location(
        "admin_manage", Path(__file__).resolve().parents[1] / "manage.py"
    )
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    monkeypatch.setattr(module, "ROOT", tmp_path)
    monkeypatch.setattr(module, "CONSOLE_ROOT", tmp_path / "admin-console")
    monkeypatch.setattr(
        module,
        "settings",
        lambda: SimpleNamespace(project_root=tmp_path, admin_user_id=""),
    )
    (tmp_path / "data").mkdir()
    with sqlite3.connect(tmp_path / "data/auth.sqlite3") as db:
        db.executescript("""
            CREATE TABLE users(id TEXT,username_key TEXT,
                password_enabled INTEGER,disabled_at INTEGER);
            INSERT INTO users VALUES('owner-id','owner',1,NULL);
            INSERT INTO users VALUES('disabled-id','disabled',1,123);
            INSERT INTO users VALUES('wx-id','wechat',0,NULL);
            CREATE TABLE conversation_turns(state TEXT);
            CREATE TABLE health_profile_updates(state TEXT);
        """)
    return module


def test_start_reuses_healthy_api(launcher, monkeypatch):
    def fetch(path):
        if path.endswith("health"):
            return {"service": "wellness-backend", "status": "ok"}
        return (
            {"version": "1.5.0"} if path.endswith("version.json") else {"enabled": True}
        )

    monkeypatch.setattr(launcher, "fetch", fetch)

    def no_process(*args, **kwargs):
        pytest.fail("Healthy API must not be duplicated or restarted.")

    monkeypatch.setattr(launcher.subprocess, "run", no_process)
    launcher.start()


def test_start_explains_old_version_and_missing_admin(launcher, monkeypatch):
    monkeypatch.setattr(launcher, "ready", lambda: True)
    monkeypatch.setattr(launcher, "fetch", lambda path: {"version": "1.0.0"})
    with pytest.raises(ValueError, match="restart"):
        launcher.start()
    monkeypatch.setattr(
        launcher,
        "fetch",
        lambda path: (
            {"version": "1.5.0"}
            if path.endswith("version.json")
            else {"enabled": False}
        ),
    )
    with pytest.raises(ValueError, match="setup"):
        launcher.start()


def test_service_rejects_other_checkout(launcher, monkeypatch):
    folder = launcher.ROOT / "Library/LaunchAgents"
    folder.mkdir(parents=True)
    (folder / f"{launcher.LABEL}.plist").write_bytes(
        plistlib.dumps(
            {
                "Label": launcher.LABEL,
                "KeepAlive": True,
                "ProgramArguments": [
                    "/different/python",
                    "-m",
                    "uvicorn",
                    "wellness_backend.main:app",
                ],
            }
        )
    )
    monkeypatch.setattr(Path, "home", lambda: launcher.ROOT)
    with pytest.raises(ValueError, match="不匹配"):
        launcher.service()


def test_restart_refuses_active_paid_work(launcher, monkeypatch):
    monkeypatch.setattr(launcher, "service", lambda: {})
    with sqlite3.connect(launcher.ROOT / "data/auth.sqlite3") as db:
        db.execute("INSERT INTO conversation_turns VALUES('running')")

    def no_signal(*args, **kwargs):
        pytest.fail("Pending work must prevent a signal.")

    monkeypatch.setattr(launcher.subprocess, "run", no_signal)
    with pytest.raises(ValueError, match="问诊任务"):
        launcher.restart()


def test_restart_rejection_never_tries_another_signal(launcher, monkeypatch):
    monkeypatch.setattr(launcher, "service", lambda: {})
    monkeypatch.setattr(launcher, "pid", lambda: 123)
    monkeypatch.setattr(launcher, "fetch", lambda path: {"skillPolicyVersion": "1.3.2"})
    calls = []

    def refused(arguments, **kwargs):
        calls.append(arguments)
        return SimpleNamespace(returncode=1)

    monkeypatch.setattr(launcher.subprocess, "run", refused)
    with pytest.raises(ValueError, match="拒绝重启"):
        launcher.restart()
    assert len(calls) == 1 and "SIGTERM" in calls[0]


def test_setup_preserves_ai_settings_and_has_no_default_password(launcher, monkeypatch):
    path = launcher.ROOT / ".env"
    original = "LLM_MODEL_ID=gpt-5.6-sol\nLLM_REASONING_EFFORT=medium\n"
    path.write_text(original)
    monkeypatch.setattr(launcher, "service", lambda: {})
    monkeypatch.setattr(launcher, "pid", lambda: None)
    monkeypatch.setattr(launcher, "start", lambda: None)
    monkeypatch.setattr(
        launcher.subprocess,
        "run",
        lambda *args, **kwargs: SimpleNamespace(stdout="", returncode=0),
    )
    launcher.setup("owner")
    assert path.read_text().startswith(original)
    assert "WELLNESS_ADMIN_USER_ID=owner-id" in path.read_text()
    assert "password" not in path.read_text().lower()
    assert path.stat().st_mode & 0o777 == 0o600


@pytest.mark.parametrize("name", ["missing", "disabled", "wechat"])
def test_setup_requires_existing_active_password_account(launcher, name):
    with pytest.raises(ValueError, match="请选择"):
        launcher.setup(name)


def test_status_prints_project_without_opening_browser(launcher, monkeypatch, capsys):
    monkeypatch.setattr(sys, "argv", ["manage.py", "status"])
    monkeypatch.setattr(launcher, "ready", lambda: True)
    monkeypatch.setattr(launcher, "fetch", lambda path: {"version": "1.5.0"})

    def no_browser(*args, **kwargs):
        pytest.fail("Status is read-only.")

    monkeypatch.setattr(launcher.webbrowser, "open", no_browser)
    assert launcher.main() == 0
    output = capsys.readouterr().out
    assert str(launcher.ROOT / "admin-console") in output and "18085" in output
    assert '"adminConfigured": false' in output
    assert json.loads(output.splitlines()[-1])["backendRunning"]
