"""A failed URL cannot authorize killing arbitrary cloud listeners or live SSH."""

import importlib.util
import os
import signal
from pathlib import Path
from types import SimpleNamespace

import pytest

path = Path(__file__).parents[1] / "scripts/remote-tunnel.py"
spec = importlib.util.spec_from_file_location("remote_tunnel", path)
remote = importlib.util.module_from_spec(spec)
spec.loader.exec_module(remote)


@pytest.fixture
def proc(monkeypatch, tmp_path):
    monkeypatch.setattr(remote, "PROC", tmp_path)
    (tmp_path / "net").mkdir()
    (tmp_path / "net/tcp").write_text(
        "header\n"
        "0: 0100007F:46A5 00000000:0000 0A 00000000:00000000 "
        "00:00000000 00000000 1000 0 11\n"
        "1: 0100007F:0016 0200007F:2345 01 00001000:00000000 "
        "01:00000001 00000003 1000 0 12\n"
    )
    (tmp_path / "net/tcp6").write_text("header\n")
    (tmp_path / "net/unix").write_text("header\n")
    (tmp_path / "uptime").write_text("10000 10000")
    process = tmp_path / "321"
    (process / "task/321").mkdir(parents=True)
    (process / "task/321/children").write_text("")
    (process / "fd").mkdir()
    (process / "fd/4").symlink_to("socket:[12]")
    (process / "fd/7").symlink_to("socket:[11]")
    (process / "comm").write_text("sshd")
    (process / "status").write_text("Uid:\t1000\t1000\t1000\t1000\n")
    (process / "stat").write_text("321 (sshd) S " + "0 " * 18 + "100 0\n")
    return tmp_path


def test_proc_parser_requires_unacknowledged_retransmitted_ssh_transport(proc):
    candidate = remote.session(1000)
    assert candidate == {"pid": 321, "start": 100, "listener": 11, "transport": 12}
    path = proc / "net/tcp"
    path.write_text(path.read_text().replace("00001000:00000000", "00000000:00000000"))
    assert remote.session(1000) is None


@pytest.mark.parametrize(
    "guard",
    ["foreign", "other-user", "shell", "other-forward", "public-bind", "low-retries"],
)
def test_unidentified_or_active_session_is_never_a_cleanup_candidate(proc, guard):
    if guard == "foreign":
        (proc / "321/comm").write_text("caddy")
    elif guard == "other-user":
        (proc / "321/status").write_text("Uid:\t2000\t2000\t2000\t2000\n")
    elif guard == "shell":
        (proc / "321/task/321/children").write_text("456")
    else:
        path = proc / "net/tcp"
        text = path.read_text()
        if guard == "other-forward":
            (proc / "321/fd/8").symlink_to("socket:[13]")
            text += "2: 0100007F:46A7 00000000:0000 0A 0:0 00:0 00000000 1000 0 13\n"
        elif guard == "public-bind":
            text = text.replace("0100007F:46A5", "00000000:46A5")
        else:
            text = text.replace("00000003 1000", "00000000 1000")
        path.write_text(text)
    assert remote.session(1000) is None


def test_healthy_cloud_service_is_preserved_before_process_inspection(monkeypatch):
    monkeypatch.setattr(remote.os, "geteuid", lambda: 0)
    monkeypatch.setattr(remote, "loopback_health", lambda: "healthy")
    monkeypatch.setattr(
        remote, "session", lambda *_: pytest.fail("Healthy SSH was inspected")
    )
    assert remote.cleanup("operator") == {"status": "kept", "reason": "healthy"}


@pytest.mark.parametrize("changed", [False, True])
def test_stale_release_rechecks_process_identity_and_uses_one_pidfd_sigterm(
    monkeypatch, proc, changed
):
    monkeypatch.setattr(remote.os, "geteuid", lambda: 0)
    monkeypatch.setattr(remote, "loopback_health", lambda: "unresponsive")
    monkeypatch.setattr(remote.pwd, "getpwnam", lambda _: SimpleNamespace(pw_uid=1000))
    monkeypatch.setattr(remote.time, "sleep", lambda _: None)
    original = remote.session
    count = [0]

    def session(uid):
        count[0] += 1
        found = original(uid)
        return {**found, "start": 999} if changed and count[0] == 3 else found

    monkeypatch.setattr(remote, "session", session)
    signals = []
    fd = os.open(proc / "321/stat", os.O_RDONLY)
    monkeypatch.setattr(remote.os, "pidfd_open", lambda pid: fd, raising=False)

    def send(pidfd, sig):
        signals.append((pidfd, sig))
        (proc / "321").rename(proc / "terminated")

    monkeypatch.setattr(signal, "pidfd_send_signal", send, raising=False)
    result = remote.cleanup("operator")
    assert result["status"] == ("kept" if changed else "released")
    assert signals == ([] if changed else [(fd, signal.SIGTERM)])
