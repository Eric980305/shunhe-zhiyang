"""Recovery checks never disturb healthy services or recreate shared containers."""

import importlib.util
import plistlib
from pathlib import Path

import pytest

path = Path(__file__).parents[1] / "scripts/check-recover.py"
spec = importlib.util.spec_from_file_location("check_recover", path)
checker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(checker)
HEALTHY = dict.fromkeys(("qdrant", "translation", "local", "public"), True)


@pytest.fixture
def commands(monkeypatch):
    calls = []
    monkeypatch.setattr(checker.time, "sleep", lambda _: None)
    ticks = iter(range(0, 10000, 200))
    monkeypatch.setattr(checker.time, "monotonic", lambda: next(ticks))
    monkeypatch.setattr(checker.service, "installed", lambda _: True)
    monkeypatch.setattr(
        checker.service, "repair_cloud_forward", lambda *args: {"status": "kept"}
    )
    monkeypatch.setattr(checker.shutil, "which", lambda _: "/usr/local/bin/docker")

    def command(arguments, timeout=45):
        calls.append(arguments)
        return "exited" if "inspect" in arguments else "ok"

    monkeypatch.setattr(checker, "command", command)
    monkeypatch.setattr(
        checker.service, "launchctl", lambda *args, **kwargs: calls.append(list(args))
    )
    return calls


def states(monkeypatch, *values):
    sequence = iter(values)
    monkeypatch.setattr(checker, "snapshot", lambda: next(sequence))


@pytest.mark.parametrize("transient", [False, True])
def test_healthy_or_transient_failure_needs_no_mutation(
    monkeypatch, commands, transient
):
    states(monkeypatch, {**HEALTHY, "public": False}, HEALTHY) if transient else states(
        monkeypatch, HEALTHY
    )
    result = checker.recover("operator@example.test", Path("unused-key"))
    assert result["after"] == HEALTHY
    assert commands == []


@pytest.mark.parametrize(
    "component,label",
    [
        ("local", checker.service.LABELS[0]),
        ("public", checker.service.LABELS[1]),
    ],
)
def test_restart_only_affected_managed_process(monkeypatch, commands, component, label):
    bad = {**HEALTHY, component: False}
    states(monkeypatch, bad, bad, HEALTHY)
    result = checker.recover("operator@example.test", Path("unused-key"))
    assert result["after"] == HEALTHY
    assert len(commands) == 1
    assert commands[0][:2] == ["kill", "SIGTERM"]
    assert commands[0][-1].endswith(label)


def test_start_only_stopped_translation_container(monkeypatch, commands):
    bad = {**HEALTHY, "translation": False}
    states(monkeypatch, bad, bad, HEALTHY)
    checker.recover("operator@example.test", Path("unused-key"))
    starts = [args for args in commands if "start" in args]
    assert starts == [
        ["/usr/local/bin/docker", "start", "deepresearch-translation-translator-1"]
    ]
    assert not any("qdrant" in " ".join(args) for args in commands)


def test_running_unhealthy_shared_container_is_not_restarted(monkeypatch, commands):
    bad = {**HEALTHY, "qdrant": False}
    states(monkeypatch, bad, bad, bad)
    monkeypatch.setattr(
        checker, "command", lambda args, timeout=45: commands.append(args) or "running"
    )
    result = checker.recover("operator@example.test", Path("unused-key"))
    assert result["after"] == bad
    assert not any(
        "restart" in args or "start" in args or "kill" in args for args in commands
    )


def test_missing_saved_job_bootstraps_without_duplicate_service(
    monkeypatch, commands, tmp_path
):
    label = checker.service.LABELS[1]
    monkeypatch.setattr(Path, "home", lambda: tmp_path)
    monkeypatch.setattr(checker.service, "installed", lambda value: value != label)
    public = tmp_path / "Library/Application Support/Wellness/ssh-identity.pub"
    job = checker.service.job_definitions(
        checker.ROOT, "operator@example.test", public
    )[1]
    saved = tmp_path / f"Library/LaunchAgents/{label}.plist"
    saved.parent.mkdir(parents=True)
    saved.write_bytes(plistlib.dumps(job))
    bad = {**HEALTHY, "public": False}
    states(monkeypatch, bad, bad, HEALTHY)
    checker.recover("operator@example.test", Path("unused-key"))
    assert len(commands) == 1 and commands[0][0] == "bootstrap"


def test_missing_configuration_uses_existing_start_entry(
    monkeypatch, commands, tmp_path
):
    monkeypatch.setattr(Path, "home", lambda: tmp_path)
    monkeypatch.setattr(checker.service, "installed", lambda _: False)
    bad = {**HEALTHY, "local": False, "public": False}
    states(monkeypatch, bad, bad, HEALTHY)
    checker.recover("operator@example.test", Path("unused-key"))
    assert len(commands) == 1
    assert commands[0][1:3] == [
        str(checker.ROOT / "scripts/public-service.py"),
        "start",
    ]


def test_calendar_missing_jobs_recovers_from_snapshot_without_desktop_identity(
    monkeypatch, commands, tmp_path
):
    monkeypatch.setattr(Path, "home", lambda: tmp_path)
    scripts = tmp_path / "Library/Application Support/Wellness/operations/revision"
    monkeypatch.setattr(checker, "SCRIPTS", scripts)
    monkeypatch.setattr(checker, "ROOT", tmp_path / "Documents/backend")
    monkeypatch.setattr(checker.service, "installed", lambda _: False)
    public = tmp_path / "Library/Application Support/Wellness/ssh-identity.pub"
    bad = {**HEALTHY, "local": False, "public": False}
    states(monkeypatch, bad, bad, HEALTHY)
    checker.recover("operator@example.test", public)
    assert commands[0][1] == str(scripts / "public-service.py")
    assert commands[0][-1] == str(public)
    assert not any("Documents" in arg or "Desktop" in arg for arg in commands[0])


def test_cloud_healthy_but_public_https_broken_preserves_tunnel(monkeypatch, commands):
    bad = {**HEALTHY, "public": False}
    states(monkeypatch, bad, bad, bad)
    monkeypatch.setattr(
        checker.service,
        "repair_cloud_forward",
        lambda *a: {"status": "kept", "reason": "healthy"},
    )
    result = checker.recover("operator@example.test", Path("unused-key"))
    assert commands == []
    assert "cloud forward healthy" in result["errors"][0]


def test_failed_recovery_reports_safe_error_and_failed_health(monkeypatch, commands):
    bad = {**HEALTHY, "public": False}
    states(monkeypatch, bad, bad, bad)

    def fail(*args, **kwargs):
        raise OSError("private connection detail")

    monkeypatch.setattr(checker.service, "launchctl", fail)
    result = checker.recover("operator@example.test", Path("unused-key"))
    assert result["after"] == bad
    assert result["errors"] == ["reconnect SSH: OSError"]
    assert "private" not in str(result)
