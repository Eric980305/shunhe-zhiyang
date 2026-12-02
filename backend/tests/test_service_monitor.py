"""Native calendar control preserves the separate public-service lifecycle."""

import importlib.util
import json
import os
import plistlib
import subprocess
from pathlib import Path

import pytest

path = Path(__file__).parents[1] / "scripts/service-monitor.py"
spec = importlib.util.spec_from_file_location("service_monitor", path)
monitor = importlib.util.module_from_spec(spec)
spec.loader.exec_module(monitor)


def test_calendar_runs_exactly_three_times_without_continuous_restart():
    job = monitor.job_definition("operator@example.test", Path("/tmp/key"))
    assert job["StartCalendarInterval"] == [
        {"Hour": 9, "Minute": 0},
        {"Hour": 14, "Minute": 30},
        {"Hour": 18, "Minute": 30},
    ]
    assert "KeepAlive" not in job and "RunAtLoad" not in job
    assert job["WorkingDirectory"] == str(Path.home())
    assert "check-recover.py" in job["ProgramArguments"][1]


def test_calendar_never_opens_documents_scripts_or_desktop_private_key():
    job = monitor.job_definition(
        "operator@example.test", Path.home() / "Desktop/Server/private.pem"
    )
    protected = tuple(
        str(Path.home() / name) + "/" for name in ("Documents", "Desktop")
    )
    assert not any(arg.startswith(protected) for arg in job["ProgramArguments"])
    assert "Application Support/Wellness" in job["ProgramArguments"][1]
    assert job["ProgramArguments"][-1].endswith("ssh-identity.pub")


@pytest.fixture
def native_jobs(monkeypatch, tmp_path):
    monkeypatch.setattr(Path, "home", lambda: tmp_path)
    installed = set()
    calls = []
    monkeypatch.setattr(monitor.service, "installed", lambda label: label in installed)
    monkeypatch.setattr(monitor.service, "agent_identity", lambda identity: identity)
    monkeypatch.setattr(monitor, "verify_backend_access", lambda: None)

    def launchctl(*args, **kwargs):
        calls.append(args)
        if args[0] == "bootstrap":
            installed.add(plistlib.loads(Path(args[2]).read_bytes())["Label"])
        else:
            installed.discard(args[1].rsplit("/", 1)[-1])

    monkeypatch.setattr(monitor.service, "launchctl", launchctl)
    return installed, calls


def test_start_is_idempotent_and_stop_preserves_public_services(native_jobs, tmp_path):
    installed, calls = native_jobs
    installed.update(monitor.service.LABELS)
    monitor.enable("operator@example.test", Path("/tmp/key"))
    monitor.enable("operator@example.test", Path("/tmp/key"))
    assert len(calls) == 2
    awake = tmp_path / f"Library/LaunchAgents/{monitor.AWAKE_LABEL}.plist"
    job = plistlib.loads(awake.read_bytes())
    assert job["ProgramArguments"] == ["/usr/bin/caffeinate", "-i"]
    assert job["KeepAlive"] and job["RunAtLoad"]
    with pytest.raises(ValueError):
        monitor.enable("other@example.test", Path("/tmp/key"))
    monitor.disable()
    monitor.disable()
    assert len(calls) == 4
    assert installed == set(monitor.service.LABELS)
    assert not (tmp_path / f"Library/LaunchAgents/{monitor.LABEL}.plist").exists()
    assert not awake.exists()


def test_repeat_start_adds_missing_idle_sleep_prevention_without_replacing_timer(
    native_jobs, tmp_path
):
    installed, calls = native_jobs
    monitor.enable("operator@example.test", Path("/tmp/key"))
    installed.remove(monitor.AWAKE_LABEL)
    (tmp_path / f"Library/LaunchAgents/{monitor.AWAKE_LABEL}.plist").unlink()
    calls.clear()
    monitor.enable("operator@example.test", Path("/tmp/key"))
    assert len(calls) == 1 and calls[0][0] == "bootstrap"
    assert calls[0][2].endswith(f"{monitor.AWAKE_LABEL}.plist")
    assert installed == {monitor.LABEL, monitor.AWAKE_LABEL}


def test_calendar_install_failure_releases_new_keep_awake_job(
    native_jobs, monkeypatch, tmp_path
):
    installed, _ = native_jobs
    native = monitor.service.launchctl

    def fail_calendar(*args, **kwargs):
        if args[0] == "bootstrap" and args[2].endswith(f"{monitor.LABEL}.plist"):
            raise subprocess.SubprocessError("calendar install failed")
        return native(*args, **kwargs)

    monkeypatch.setattr(monitor.service, "launchctl", fail_calendar)
    with pytest.raises(subprocess.SubprocessError):
        monitor.enable("operator@example.test", Path("/tmp/key"))
    assert not installed
    assert not list((tmp_path / "Library/LaunchAgents").glob("*.plist"))


def test_failed_keep_awake_install_leaves_no_next_login_job(
    native_jobs, monkeypatch, tmp_path
):
    installed, _ = native_jobs

    def failed(*args, **kwargs):
        raise subprocess.SubprocessError("keep-awake install failed")

    monkeypatch.setattr(monitor.service, "launchctl", failed)
    with pytest.raises(subprocess.SubprocessError):
        monitor.enable("operator@example.test", Path("/tmp/key"))
    assert not installed
    assert not list((tmp_path / "Library/LaunchAgents").glob("*.plist"))


def test_monitor_refuses_to_replace_unidentified_keep_awake_job(native_jobs, tmp_path):
    _, calls = native_jobs
    path = tmp_path / "Library/LaunchAgents/site.linkwise.wellness-awake.plist"
    path.parent.mkdir(parents=True)
    other = {"Label": "other.service", "ProgramArguments": ["/bin/other"]}
    path.write_bytes(plistlib.dumps(other))
    with pytest.raises(ValueError, match="unidentified"):
        monitor.enable("operator@example.test", Path("/tmp/key"))
    assert not calls and plistlib.loads(path.read_bytes()) == other


def test_stop_preserves_unidentified_keep_awake_job(native_jobs, tmp_path):
    _, calls = native_jobs
    path = tmp_path / "Library/LaunchAgents/site.linkwise.wellness-awake.plist"
    path.parent.mkdir(parents=True)
    other = {"Label": "other.service"}
    path.write_bytes(plistlib.dumps(other))
    with pytest.raises(ValueError, match="unidentified"):
        monitor.disable()
    assert not calls and plistlib.loads(path.read_bytes()) == other


def test_status_reports_schedule_and_keep_awake_separately(
    native_jobs, monkeypatch, capsys
):
    installed, _ = native_jobs
    installed.add(monitor.LABEL)
    monkeypatch.setattr("sys.argv", ["service-monitor.py", "status"])
    monitor.main()
    status = json.loads(capsys.readouterr().out)
    assert status["enabled"] is True and status["prevent_idle_sleep"] is False


def test_failed_upgrade_preflight_releases_idle_sleep_prevention(
    native_jobs, monkeypatch, tmp_path
):
    installed, _ = native_jobs
    monitor.enable("operator@example.test", Path("/tmp/key"))
    monkeypatch.setenv("PATH", "/changed/path")

    def denied():
        raise ValueError("background access denied")

    monkeypatch.setattr(monitor, "verify_backend_access", denied)
    with pytest.raises(ValueError, match="denied"):
        monitor.enable("operator@example.test", Path("/tmp/key"))
    assert not installed
    assert not list((tmp_path / "Library/LaunchAgents").glob("*.plist"))


def test_stop_refuses_unidentified_job(monkeypatch, tmp_path):
    monkeypatch.setattr(Path, "home", lambda: tmp_path)
    path = tmp_path / f"Library/LaunchAgents/{monitor.LABEL}.plist"
    path.parent.mkdir(parents=True)
    path.write_bytes(plistlib.dumps({"Label": "other.service"}))
    with pytest.raises(ValueError):
        monitor.disable()
    assert path.exists()


def test_existing_protected_schedule_is_upgraded_and_scripts_keep_backend_root(
    monkeypatch, tmp_path
):
    monkeypatch.setattr(Path, "home", lambda: tmp_path)
    monkeypatch.setattr(monitor.service, "agent_identity", lambda identity: identity)
    monkeypatch.setattr(monitor, "verify_backend_access", lambda: None)
    source = monitor.ROOT
    path = tmp_path / f"Library/LaunchAgents/{monitor.LABEL}.plist"
    path.parent.mkdir(parents=True)
    path.write_bytes(
        plistlib.dumps(
            {
                "Label": monitor.LABEL,
                "ProgramArguments": [
                    str(source / ".venv/bin/python"),
                    str(source / "scripts/check-recover.py"),
                    "--ssh-target",
                    "operator@example.test",
                    "--identity-file",
                    str(tmp_path / "Desktop/private.pem"),
                ],
                "StartCalendarInterval": monitor.TIMES,
            }
        )
    )
    calls = []
    monkeypatch.setattr(
        monitor.service, "installed", lambda label: label == monitor.LABEL
    )
    monkeypatch.setattr(monitor.service, "launchctl", lambda *a, **kw: calls.append(a))
    monitor.enable("operator@example.test", tmp_path / "Desktop/private.pem")
    saved = plistlib.loads(path.read_bytes())
    script = Path(saved["ProgramArguments"][1])
    assert script.is_file() and "Application Support/Wellness/operations" in str(script)
    assert {p.name for p in script.parent.iterdir()} == {
        "public-service.py",
        "check-recover.py",
        "remote-tunnel.py",
    }
    assert calls[0][0] == "bootout"
    assert [call[0] for call in calls[1:]] == ["bootstrap", "bootstrap"]
    monkeypatch.setenv("WELLNESS_BACKEND_ROOT", str(source))
    spec = importlib.util.spec_from_file_location("installed_checker", script)
    checker = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(checker)
    assert checker.ROOT == source and checker.SCRIPTS == script.parent
    assert os.stat(script.parent).st_mode & 0o777 == 0o700


def test_failed_background_permission_preflight_does_not_enable_calendar(
    monkeypatch, tmp_path
):
    monkeypatch.setattr(Path, "home", lambda: tmp_path)
    monkeypatch.setattr(monitor.service, "installed", lambda _: False)
    monkeypatch.setattr(monitor.service, "agent_identity", lambda identity: identity)

    def denied():
        raise ValueError("background Documents permission missing")

    monkeypatch.setattr(monitor, "verify_backend_access", denied)
    monkeypatch.setattr(
        monitor.service, "launchctl", lambda *a, **kw: pytest.fail("timer enabled")
    )
    with pytest.raises(ValueError, match="permission"):
        monitor.enable("operator@example.test", tmp_path / "key")
    assert not (tmp_path / f"Library/LaunchAgents/{monitor.LABEL}.plist").exists()


def test_check_runs_once_without_installing_timer(monkeypatch):
    calls = []
    monkeypatch.setattr("sys.argv", ["service-monitor.py", "check"])
    monkeypatch.setattr(monitor.service, "agent_identity", lambda identity: identity)
    monkeypatch.setattr(monitor, "install_operations", monitor.operations_directory)
    monkeypatch.setattr(
        monitor.subprocess,
        "run",
        lambda args, **kwargs: (
            calls.append(args) or type("Result", (), {"returncode": 1})()
        ),
    )
    with pytest.raises(SystemExit) as result:
        monitor.main()
    assert result.value.code == 1
    assert len(calls) == 1 and "check-recover.py" in calls[0][1]
