"""Generated supervisor jobs keep all internal ports on loopback."""

import importlib.util
import json
import plistlib
import socket
import subprocess
import threading
import time
from pathlib import Path
from types import SimpleNamespace

import pytest

path = Path(__file__).parents[1] / "scripts/public-service.py"
spec = importlib.util.spec_from_file_location("public_service", path)
service = importlib.util.module_from_spec(spec)
spec.loader.exec_module(service)


def test_jobs_supervise_one_worker_and_strict_loopback_forward(tmp_path):
    jobs = service.job_definitions(tmp_path, "operator@example.test", tmp_path / "key")
    backend, tunnel = jobs
    api = backend["ProgramArguments"]
    assert api[api.index("--workers") + 1] == "1"
    assert api[api.index("--host") + 1] == "127.0.0.1"
    ssh = tunnel["ProgramArguments"]
    assert ssh[ssh.index("-R") + 1] == "127.0.0.1:18085:127.0.0.1:18085"
    assert "StrictHostKeyChecking=yes" in ssh and "ExitOnForwardFailure=yes" in ssh
    assert "BatchMode=yes" in ssh and "ServerAliveInterval=30" in ssh
    assert all(job["KeepAlive"] and job["ThrottleInterval"] == 10 for job in jobs)
    assert all(job["ExitTimeOut"] == 600 for job in jobs)
    assert all(job["WorkingDirectory"] == str(Path.home()) for job in jobs)
    assert all("Library/Logs/Wellness" in job["StandardErrorPath"] for job in jobs)
    assert all(
        "--no-access-log" in job["ProgramArguments"] or "-N" in job["ProgramArguments"]
        for job in jobs
    )


@pytest.mark.parametrize(
    "target", ["-oProxyCommand=bad", "-F@host", "user@host extra", "host"]
)
def test_target_rejects_ssh_option_injection(tmp_path, target):
    with pytest.raises(ValueError):
        service.job_definitions(tmp_path, target, tmp_path / "key")


@pytest.fixture
def supervised_start(monkeypatch, tmp_path):
    identity = tmp_path / "identity"
    identity.touch()
    runtime = tmp_path / ".venv/bin/python"
    runtime.parent.mkdir(parents=True)
    runtime.touch()
    monkeypatch.setattr(service, "ROOT", tmp_path)
    monkeypatch.setattr(Path, "home", lambda: tmp_path)
    monkeypatch.setenv("SSH_AUTH_SOCK", "/test-agent")
    monkeypatch.setattr(service, "agent_identity", lambda _: identity)
    monkeypatch.setattr(service, "installed", lambda _: True)
    jobs = service.job_definitions(tmp_path, "operator@example.test", identity)
    jobs[1]["EnvironmentVariables"] = {
        **jobs[1]["EnvironmentVariables"],
        "SSH_AUTH_SOCK": "/test-agent",
    }
    agents = tmp_path / "Library/LaunchAgents"
    agents.mkdir(parents=True)
    for job in jobs:
        (agents / f"{job['Label']}.plist").write_bytes(plistlib.dumps(job))
    return identity


def test_startup_public_failure_obeys_wall_clock_budget_and_reports_progress(
    monkeypatch, supervised_start, capsys
):
    clock = [0.0]
    monkeypatch.setattr(
        service,
        "time",
        SimpleNamespace(
            monotonic=lambda: clock[0],
            sleep=lambda delay: clock.__setitem__(0, clock[0] + delay),
        ),
    )

    def health(url, timeout=5):
        if url == service.PUBLIC:
            clock[0] += timeout
            return False
        return True

    monkeypatch.setattr(service, "health", health)
    with pytest.raises(ValueError, match="public"):
        service.start("operator@example.test", supervised_start)
    assert clock[0] <= 30
    assert "local=ready" in capsys.readouterr().err


def test_healthy_repeat_start_preserves_registered_services(
    monkeypatch, supervised_start, capsys
):
    mutations = []
    monkeypatch.setattr(service, "health", lambda *args, **kwargs: True)
    monkeypatch.setattr(
        service, "launchctl", lambda *args, **kwargs: mutations.append(args)
    )
    service.start("operator@example.test", supervised_start)
    assert mutations == []
    assert json.loads(capsys.readouterr().out) == {
        "local": "ok",
        "public": "ok",
        "supervised": True,
    }


def test_repeat_start_ignores_only_irrelevant_shell_path_changes(
    monkeypatch, supervised_start, capsys
):
    monkeypatch.setenv("PATH", "/different/login/shell/path")
    monkeypatch.setattr(service, "health", lambda *args, **kwargs: True)
    service.start("operator@example.test", supervised_start)
    assert json.loads(capsys.readouterr().out)["supervised"] is True
    monkeypatch.setenv("SSH_AUTH_SOCK", "/different-agent")
    with pytest.raises(ValueError, match="configuration differs"):
        service.start("operator@example.test", supervised_start)


def test_health_probe_bounds_a_stalled_http_process(monkeypatch):
    calls = []

    def stalled(arguments, **kwargs):
        calls.append((arguments, kwargs))
        raise subprocess.TimeoutExpired(arguments, kwargs["timeout"])

    monkeypatch.setattr(service.subprocess, "run", stalled)
    assert not service.health(service.PUBLIC)
    assert calls[0][1]["timeout"] <= 3
    assert "--max-time" in calls[0][0]
    assert "--insecure" not in calls[0][0]


@pytest.mark.parametrize("body", ["[]", "null", "bad JSON", '{"status":"ok"}'])
def test_health_rejects_malformed_or_unidentified_service(monkeypatch, body):
    monkeypatch.setattr(
        service.subprocess,
        "run",
        lambda *args, **kwargs: subprocess.CompletedProcess(
            args, 0, body + "\n200", ""
        ),
    )
    assert not service.health(service.LOCAL)


@pytest.mark.parametrize(
    "status,expected", [("200", True), ("302", False), ("503", False)]
)
def test_health_requires_successful_http_and_wellness_identity(
    monkeypatch, status, expected
):
    body = json.dumps({"service": "wellness-backend", "status": "ok"})
    monkeypatch.setattr(
        service.subprocess,
        "run",
        lambda *args, **kwargs: subprocess.CompletedProcess(
            args, 0, body + "\n" + status, ""
        ),
    )
    assert service.health(service.LOCAL) is expected


def test_slow_response_cannot_extend_probe_deadline():
    listener = socket.socket()
    listener.bind(("127.0.0.1", 0))
    listener.listen(1)
    listener.settimeout(2)
    port = listener.getsockname()[1]
    stopped = threading.Event()

    def trickle():
        with listener:
            client, _ = listener.accept()
            with client:
                try:
                    client.sendall(b"HTTP/1.1 200 OK\r\nContent-Length: 5000\r\n\r\n")
                    while not stopped.wait(0.02):
                        client.sendall(b" ")
                except OSError:
                    pass

    server = threading.Thread(target=trickle, daemon=True)
    server.start()
    try:
        started = time.monotonic()
        assert not service.health(f"http://127.0.0.1:{port}", timeout=0.3)
        assert time.monotonic() - started < 1.5
    finally:
        stopped.set()
        server.join(timeout=2)
    assert not server.is_alive()


def test_new_forwarding_failure_exits_early_without_raw_log_disclosure(
    monkeypatch, supervised_start, capsys
):
    log = Path.home() / f"Library/Logs/Wellness/{service.LABELS[1]}.log"

    def unhealthy(url, **kwargs):
        if url == service.PUBLIC:
            log.write_text(
                "private authentication detail\n"
                "Error: remote port forwarding failed for listen port 18085"
            )
            return False
        return True

    monkeypatch.setattr(service, "health", unhealthy)
    monkeypatch.setattr(
        service,
        "repair_cloud_forward",
        lambda *args: {"status": "kept", "reason": "insufficient-stale-session-proof"},
    )
    with pytest.raises(ValueError, match="Cloud port 18085 is occupied") as failure:
        service.start("operator@example.test", supervised_start)
    assert "private" not in str(failure.value)
    assert "public=waiting" in capsys.readouterr().err


def test_old_tunnel_failure_is_not_used_for_the_new_attempt(tmp_path):
    log = tmp_path / "tunnel.log"
    log.write_text("remote port forwarding failed\n")
    offset = log.stat().st_size
    assert service.tunnel_failure(log, offset) is None


def test_forward_conflict_releases_proven_stale_connection_once_then_reconnects(
    monkeypatch, supervised_start, capsys
):
    log = Path.home() / f"Library/Logs/Wellness/{service.LABELS[1]}.log"
    calls = []
    ready = [False]

    def unhealthy(url, **kwargs):
        if url == service.PUBLIC and not ready[0]:
            log.write_text("remote port forwarding failed for listen port 18085")
            return False
        return True

    def cleanup(*args):
        calls.append(args)
        ready[0] = True
        return {"status": "released"}

    monkeypatch.setattr(service, "health", unhealthy)
    monkeypatch.setattr(service, "repair_cloud_forward", cleanup, raising=False)
    monkeypatch.setattr(service, "launchctl", lambda *args, **kw: None)
    monkeypatch.setattr(service.time, "sleep", lambda _: None)
    service.start("operator@example.test", supervised_start)
    assert len(calls) == 1
    assert json.loads(capsys.readouterr().out)["public"] == "ok"


def test_agent_public_identity_recovery_never_opens_the_desktop_key(
    monkeypatch, tmp_path
):
    monkeypatch.setattr(Path, "home", lambda: tmp_path)
    monkeypatch.setenv("SSH_AUTH_SOCK", "/agent")
    public = tmp_path / "Library/Application Support/Wellness/ssh-identity.pub"
    public.parent.mkdir(parents=True)
    public.write_text("public test identity")
    calls = []
    monkeypatch.setattr(
        service.subprocess,
        "run",
        lambda args, **kw: calls.append(args) or subprocess.CompletedProcess(args, 0),
    )
    assert service.agent_identity(public) == public
    assert calls == [["/usr/bin/ssh-add", "-T", str(public)]]


def test_missing_login_agent_never_falls_back_to_a_private_key(monkeypatch, tmp_path):
    # An installed personal login-agent configuration is outside this test case.
    monkeypatch.setattr(service.Path, "home", classmethod(lambda cls: tmp_path))
    monkeypatch.delenv("SSH_AUTH_SOCK", raising=False)
    monkeypatch.setattr(
        service.subprocess, "run", lambda *a, **kw: pytest.fail("Opened key")
    )
    with pytest.raises(ValueError, match="SSH_AUTH_SOCK"):
        service.agent_identity(tmp_path / "ssh-identity.pub")


def test_cloud_inspection_is_bounded_and_strictly_noninteractive(monkeypatch):
    calls = []
    monkeypatch.setattr(
        service.subprocess,
        "run",
        lambda args, **kw: (
            calls.append((args, kw))
            or subprocess.CompletedProcess(
                args, 0, '{"status":"kept","reason":"healthy"}'
            )
        ),
    )
    assert (
        service.repair_cloud_forward("operator@example.test", Path("public.pub"))[
            "reason"
        ]
        == "healthy"
    )
    args, options = calls[0]
    assert options["timeout"] == 15
    assert "BatchMode=yes" in args and "StrictHostKeyChecking=yes" in args
    assert "sudo -n" in args[-1] and "remote-tunnel.py" not in args[-1]
    assert "def cleanup" in options["input"]


def test_interrupt_has_no_traceback_and_explains_supervision(monkeypatch, capsys):
    monkeypatch.setattr(
        service.sys,
        "argv",
        [
            "public-service.py",
            "start",
            "--ssh-target",
            "operator@example.test",
            "--identity-file",
            "unused",
        ],
    )

    def interrupted(*args):
        raise KeyboardInterrupt

    monkeypatch.setattr(service, "start", interrupted)
    with pytest.raises(SystemExit) as exit_info:
        service.main()
    assert exit_info.value.code == 130
    error = capsys.readouterr().err
    assert "Traceback" not in error and "status or stop" in error
