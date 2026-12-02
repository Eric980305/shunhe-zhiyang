#!/usr/bin/env python3
"""Run over SSH stdin on Linux; conservatively release a dead Wellness forward."""

from __future__ import annotations

import json
import os
import pwd
import signal
import subprocess
import sys
import time
from pathlib import Path

PROC = Path("/proc")
PORT = 18085


def tcp_sockets() -> list[dict]:
    sockets = []
    for name, loopback in (
        ("tcp", "0100007F"),
        ("tcp6", "00000000000000000000000001000000"),
    ):
        for line in (PROC / "net" / name).read_text().splitlines()[1:]:
            fields = line.split()
            address, port = fields[1].split(":")
            sockets.append(
                {
                    "inode": int(fields[9]),
                    "port": int(port, 16),
                    "loopback": address == loopback,
                    "state": fields[3],
                    "queued": int(fields[4].split(":")[0], 16),
                    "retries": int(fields[6], 16),
                    "timer": fields[5].split(":")[0],
                }
            )
    return sockets


def session(uid: int) -> dict | None:
    """Every guard is mandatory; unfamiliar layouts are kept rather than killed."""
    sockets = tcp_sockets()
    listeners = [s for s in sockets if s["port"] == PORT and s["state"] == "0A"]
    if len(listeners) != 1 or not listeners[0]["loopback"]:
        return None
    inode = listeners[0]["inode"]
    owners = []
    for process in PROC.iterdir():
        if not process.name.isdigit():
            continue
        try:
            owned = {
                int(link[8:-1])
                for fd in (process / "fd").iterdir()
                if (link := os.readlink(fd)).startswith("socket:[")
            }
            if inode in owned:
                owners.append((process, owned))
        except (OSError, ValueError):
            continue
    if len(owners) != 1:
        return None
    process, owned = owners[0]
    pid = int(process.name)
    status = (process / "status").read_text().splitlines()
    uids = next(line.split()[1:] for line in status if line.startswith("Uid:"))
    if any(int(value) != uid for value in uids):
        return None
    if (process / "comm").read_text().strip() != "sshd":
        return None
    if (process / "task" / str(pid) / "children").read_text().strip():
        return None
    own_tcp = [s for s in sockets if s["inode"] in owned]
    # A session carrying other forwards/connections is outside this repair's scope.
    if any(s["port"] not in {22, PORT} for s in own_tcp):
        return None
    for line in (PROC / "net/unix").read_text().splitlines()[1:]:
        fields = line.split()
        if int(fields[6]) in owned and int(fields[3], 16) & 0x10000:
            return None
    transport = [s for s in own_tcp if s["port"] == 22 and s["state"] == "01"]
    if len(transport) != 1:
        return None
    transport = transport[0]
    # Failed HTTP alone does not prove a dead SSH client. Require unacknowledged
    # transport data and repeated RTOs, rather than interrupting an active client.
    if not (
        transport["queued"] > 0
        and transport["retries"] >= 2
        and transport["timer"] == "01"
    ):
        return None
    stat = (process / "stat").read_text().rpartition(")")[2].split()
    start = int(stat[19])
    age = float((PROC / "uptime").read_text().split()[0]) - start / os.sysconf(
        "SC_CLK_TCK"
    )
    if age < 10:
        return None
    return {
        "pid": pid,
        "start": start,
        "listener": inode,
        "transport": transport["inode"],
    }


def loopback_health() -> str:
    result = subprocess.run(
        [
            "/usr/bin/curl",
            "--noproxy",
            "*",
            "--silent",
            "--max-time",
            "2",
            "--max-filesize",
            "8192",
            "--write-out",
            "\n%{http_code}",
            "http://127.0.0.1:18085/api/v1/health",
        ],
        capture_output=True,
        text=True,
        timeout=2.5,
    )
    body, _, code = result.stdout.rpartition("\n")
    if code in {"", "000"}:
        return "unresponsive"
    try:
        payload = json.loads(body)
        if (
            code == "200"
            and isinstance(payload, dict)
            and payload.get("service") == "wellness-backend"
            and payload.get("status") == "ok"
        ):
            return "healthy"
    except ValueError:
        pass
    return "foreign-or-responsive"


def cleanup(user: str) -> dict[str, str]:
    if os.geteuid() != 0 or sys.byteorder != "little":
        return {"status": "kept", "reason": "inspection-privileges-or-platform"}
    health = loopback_health()
    if health != "unresponsive":
        return {"status": "kept", "reason": health}
    if not any(s["state"] == "0A" and s["port"] == PORT for s in tcp_sockets()):
        return {"status": "free"}
    uid = pwd.getpwnam(user).pw_uid
    candidate = session(uid)
    if candidate is None:
        return {"status": "kept", "reason": "insufficient-stale-session-proof"}
    time.sleep(1)
    if loopback_health() != "unresponsive" or session(uid) != candidate:
        return {"status": "kept", "reason": "session-changed-or-recovered"}
    # pidfd binds the signal to this process even if its numeric PID is reused.
    fd = os.pidfd_open(candidate["pid"])
    try:
        if session(uid) != candidate:
            return {"status": "kept", "reason": "session-changed-or-recovered"}
        signal.pidfd_send_signal(fd, signal.SIGTERM)
    finally:
        os.close(fd)
    deadline = time.monotonic() + 3
    while time.monotonic() < deadline:
        if not (PROC / str(candidate["pid"])).exists():
            return {"status": "released"}
        time.sleep(0.2)
    return {"status": "kept", "reason": "session-still-draining"}


if __name__ == "__main__":
    try:
        result = cleanup(sys.argv[1])
    except (OSError, ValueError, KeyError, StopIteration, subprocess.SubprocessError):
        result = {"status": "kept", "reason": "inspection-unavailable"}
    print(json.dumps(result))
