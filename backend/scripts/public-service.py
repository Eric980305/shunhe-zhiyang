#!/usr/bin/env python3
"""Manage the local API and loopback reverse-SSH ingress with macOS launchd."""

from __future__ import annotations

import argparse
import json
import os
import plistlib
import re
import shlex
import signal
import subprocess
import sys
import time
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent
ROOT = Path(os.environ.get("WELLNESS_BACKEND_ROOT", SCRIPTS.parent))
LABELS = ("site.linkwise.wellness-backend", "site.linkwise.wellness-tunnel")
PUBLIC = "https://health.linkwise.site/api/v1/health"
LOCAL = "http://127.0.0.1:18085/api/v1/health"
PROBE_TIMEOUT = 3.0
STARTUP_TIMEOUT = 30.0


def health(url: str, timeout: float = PROBE_TIMEOUT) -> bool:
    """Bound the entire probe, including stalled DNS, TLS and response reads."""
    if timeout <= 0:
        return False
    try:
        # Desktop proxy settings must not decide this deployment's readiness.
        result = subprocess.run(
            [
                "/usr/bin/curl",
                "--noproxy",
                "*",
                "--silent",
                "--fail",
                "--connect-timeout",
                str(timeout),
                "--max-time",
                str(timeout),
                "--max-filesize",
                "8192",
                "--write-out",
                "\n%{http_code}",
                url,
            ],
            capture_output=True,
            text=True,
            timeout=timeout,
        )
        if result.returncode != 0:
            return False
        payload, _, status = result.stdout.rpartition("\n")
        body = json.loads(payload)
        return (
            status == "200"
            and isinstance(body, dict)
            and body.get("service") == "wellness-backend"
            and body.get("status") == "ok"
        )
    except (OSError, ValueError, subprocess.TimeoutExpired):
        return False


def tunnel_failure(log: Path, offset: int) -> str | None:
    """Classify only new tunnel errors; never print raw authentication logs."""
    try:
        if log.is_symlink():
            return None
        with log.open("rb") as stream:
            size = stream.seek(0, os.SEEK_END)
            stream.seek(max(min(offset, size), size - 8192))
            text = stream.read(8192).decode("utf-8", errors="replace")
    except OSError:
        return None
    failures = {
        "remote port forwarding failed": (
            "Cloud port 18085 is occupied by another or stale SSH forward; "
            "inspect that listener before retrying."
        ),
        "Permission denied": "SSH authentication failed; refresh the login SSH agent.",
        "Host key verification failed": "SSH known-host verification failed.",
        "Connection timed out": "The cloud SSH connection timed out.",
        "Connection refused": "The cloud SSH connection was refused.",
    }
    return next((reason for marker, reason in failures.items() if marker in text), None)


def job_definitions(root: Path, target: str, identity: Path) -> list[dict]:
    if not re.fullmatch(
        r"[A-Za-z0-9_][A-Za-z0-9_.-]*@[A-Za-z0-9][A-Za-z0-9.-]*", target
    ):
        raise ValueError("SSH target must be user@host.")
    shared = {
        # launchd cannot use a protected Documents directory as its working directory.
        "WorkingDirectory": str(Path.home()),
        "RunAtLoad": True,
        "KeepAlive": True,
        "ThrottleInterval": 10,
        "ExitTimeOut": 600,
        "EnvironmentVariables": {"PATH": os.environ.get("PATH", "/usr/bin:/bin")},
    }
    commands = [
        [
            str(root / ".venv/bin/python"),
            "-m",
            "uvicorn",
            "wellness_backend.main:app",
            "--host",
            "127.0.0.1",
            "--port",
            "18085",
            "--workers",
            "1",
            "--no-access-log",
        ],
        [
            "/usr/bin/ssh",
            "-N",
            "-T",
            "-o",
            "BatchMode=yes",
            "-o",
            "StrictHostKeyChecking=yes",
            "-o",
            "IdentitiesOnly=yes",
            "-o",
            "ExitOnForwardFailure=yes",
            "-o",
            "ServerAliveInterval=30",
            "-o",
            "ServerAliveCountMax=3",
            "-o",
            "ConnectTimeout=10",
            "-i",
            str(identity),
            "-R",
            "127.0.0.1:18085:127.0.0.1:18085",
            target,
        ],
    ]
    return [
        {
            **shared,
            "Label": label,
            "ProgramArguments": command,
            "StandardOutPath": str(Path.home() / f"Library/Logs/Wellness/{label}.log"),
            "StandardErrorPath": str(
                Path.home() / f"Library/Logs/Wellness/{label}.log"
            ),
        }
        for label, command in zip(LABELS, commands, strict=True)
    ]



def agent_socket() -> str:
    """Use the project agent after login setup; otherwise retain legacy behavior."""
    directory = Path.home() / "Library/Application Support/Wellness"
    config = directory / "ssh-login.json"
    if not config.exists():
        return os.environ.get("SSH_AUTH_SOCK", "")
    if config.is_symlink():
        raise ValueError("SSH login configuration must not be a symlink.")
    settings = json.loads(config.read_text())
    expected = str(directory / "ssh-agent.sock")
    if settings.get("schemaVersion") != 1 or settings.get("socket") != expected:
        raise ValueError("Unrecognized project SSH agent configuration.")
    return expected


def agent_identity(identity: Path) -> Path:
    """Use the existing login agent so the daemon never opens a Desktop private key."""
    socket = agent_socket()
    if not socket:
        raise ValueError("Run start from a logged-in shell with SSH_AUTH_SOCK.")
    directory = Path.home() / "Library/Application Support/Wellness"
    path = directory / "ssh-identity.pub"
    if path.is_symlink() or directory.is_symlink():
        raise ValueError("Public identity must not be a symlink.")
    managed = (directory / "ssh-login.json").is_file()
    if managed or identity.expanduser().absolute() == path:
        # A scheduled run must never fall back to a protected private-key file.
        subprocess.run(
            ["/usr/bin/ssh-add", "-T", str(path)],
            env={**os.environ, "SSH_AUTH_SOCK": socket},
            capture_output=True,
            check=True,
            timeout=10,
        )
        return path
    subprocess.run(
        ["/usr/bin/ssh-add", str(identity)],
        env={**os.environ, "SSH_AUTH_SOCK": socket},
        capture_output=True,
        check=True,
        timeout=10,
    )
    public = subprocess.run(
        ["/usr/bin/ssh-keygen", "-y", "-f", str(identity)],
        capture_output=True,
        check=True,
        timeout=10,
    ).stdout
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    path.touch(mode=0o600, exist_ok=True)
    path.chmod(0o600)
    path.write_bytes(public)
    return path


def repair_cloud_forward(target: str, identity: Path) -> dict[str, str]:
    """Release only a remote SSH session with affirmative stale-transport proof."""
    job_definitions(ROOT, target, identity)
    remote = shlex.join(
        ["sudo", "-n", "/usr/bin/python3", "-", target.split("@", 1)[0]]
    )
    result = subprocess.run(
        [
            "/usr/bin/ssh",
            "-T",
            "-o",
            "BatchMode=yes",
            "-o",
            "StrictHostKeyChecking=yes",
            "-o",
            "IdentitiesOnly=yes",
            "-o",
            "ConnectTimeout=5",
            "-o",
            "ControlMaster=no",
            "-o",
            "ControlPath=none",
            "-i",
            str(identity),
            target,
            remote,
        ],
        input=(SCRIPTS / "remote-tunnel.py").read_text(),
        env={**os.environ, "SSH_AUTH_SOCK": agent_socket()},
        capture_output=True,
        text=True,
        timeout=15,
    )
    if result.returncode:
        raise ValueError(
            "Cloud inspection unavailable; refresh SSH agent or check sudo access."
        )
    answer = json.loads(result.stdout)
    if not isinstance(answer, dict) or answer.get("status") not in {
        "released",
        "free",
        "kept",
    }:
        raise ValueError("Unrecognized cloud inspection result.")
    return {key: str(answer[key]) for key in ("status", "reason") if key in answer}


def launchctl(*arguments: str, check: bool = False) -> subprocess.CompletedProcess:
    return subprocess.run(
        ["/bin/launchctl", *arguments],
        capture_output=True,
        text=True,
        check=check,
        timeout=10,
    )


def installed(label: str) -> bool:
    return launchctl("print", f"gui/{os.getuid()}/{label}").returncode == 0


def start(target: str, identity: Path) -> None:
    identity = identity.expanduser().absolute()
    if not identity.is_file() or not (ROOT / ".venv/bin/python").is_file():
        raise ValueError(
            "Existing SSH identity and backend Python runtime are required."
        )
    job_definitions(ROOT, target, identity)
    print(
        "Preparing SSH authentication and managed services...",
        file=sys.stderr,
        flush=True,
    )
    tunnel_log = Path.home() / f"Library/Logs/Wellness/{LABELS[1]}.log"
    log_offset = tunnel_log.stat().st_size if tunnel_log.is_file() else 0
    public_identity = agent_identity(identity)
    jobs = job_definitions(ROOT, target, public_identity)
    jobs[1]["EnvironmentVariables"] = {
        **jobs[1]["EnvironmentVariables"],
        "SSH_AUTH_SOCK": agent_socket(),
    }
    agent_dir = Path.home() / "Library/LaunchAgents"
    agent_dir.mkdir(parents=True, exist_ok=True)
    for job in jobs:
        path = agent_dir / f"{job['Label']}.plist"
        if path.is_symlink():
            raise ValueError("LaunchAgent file must not be a symlink.")
        if installed(job["Label"]):
            saved = plistlib.loads(path.read_bytes()) if path.is_file() else {}
            # Both commands are absolute; changing shell PATH needs no restart.
            saved.get("EnvironmentVariables", {}).pop("PATH", None)
            expected = {
                **job,
                "EnvironmentVariables": {
                    key: value
                    for key, value in job["EnvironmentVariables"].items()
                    if key != "PATH"
                },
            }
            if saved != expected:
                raise ValueError(
                    "Managed configuration differs; stop before changing it."
                )
    # Launchd must own the API listener, rather than repeatedly competing with it.
    if not installed(LABELS[0]):
        listeners = subprocess.run(
            ["/usr/sbin/lsof", "-t", "-iTCP:18085", "-sTCP:LISTEN"],
            capture_output=True,
            text=True,
        ).stdout.split()
        if listeners:
            if len(set(listeners)) != 1 or not health(LOCAL):
                raise ValueError("Port 18085 belongs to an unidentified service.")
            pid = int(listeners[0])
            print(
                "Waiting for the previous API to drain (up to 60s)...",
                file=sys.stderr,
                flush=True,
            )
            os.kill(pid, signal.SIGTERM)
            for _ in range(60):
                try:
                    os.kill(pid, 0)
                except ProcessLookupError:
                    break
                time.sleep(1)
            else:
                raise ValueError(
                    "Previous API is still draining; retry after it exits."
                )
    (Path.home() / "Library/Logs/Wellness").mkdir(
        mode=0o700, parents=True, exist_ok=True
    )
    for job in jobs:
        if installed(job["Label"]):
            continue
        path = agent_dir / f"{job['Label']}.plist"
        for name in ("StandardOutPath", "StandardErrorPath"):
            log = Path(job[name])
            if log.is_symlink():
                raise ValueError("Service log must not be a symlink.")
            log.touch(mode=0o600, exist_ok=True)
            log.chmod(0o600)
        path.write_bytes(plistlib.dumps(job))
        path.chmod(0o600)
        launchctl("bootstrap", f"gui/{os.getuid()}", str(path), check=True)
    print(
        "Checking local API and public HTTPS (up to 30s)...",
        file=sys.stderr,
        flush=True,
    )
    started = time.monotonic()
    deadline = started + STARTUP_TIMEOUT
    local = public = False
    inspected = False
    while time.monotonic() < deadline:
        remaining = deadline - time.monotonic()
        local = health(LOCAL, timeout=min(PROBE_TIMEOUT, remaining))
        remaining = deadline - time.monotonic()
        public = remaining > 0 and health(PUBLIC, timeout=min(PROBE_TIMEOUT, remaining))
        print(
            f"[{time.monotonic() - started:.0f}s] "
            f"local={'ready' if local else 'waiting'}, "
            f"public={'ready' if public else 'waiting'}",
            file=sys.stderr,
            flush=True,
        )
        if local and public:
            print(json.dumps({"local": "ok", "public": "ok", "supervised": True}))
            return
        reason = tunnel_failure(tunnel_log, log_offset) if not public else None
        if reason:
            if local and "Cloud port 18085 is occupied" in reason and not inspected:
                inspected = True
                print(
                    "Inspecting cloud port 18085 (up to 15s); "
                    "healthy sessions are preserved...",
                    file=sys.stderr,
                    flush=True,
                )
                repaired = repair_cloud_forward(target, public_identity)
                if repaired["status"] in {"released", "free"}:
                    print(
                        "Cloud port released; reconnecting managed SSH...",
                        file=sys.stderr,
                        flush=True,
                    )
                    launchctl("kill", "SIGTERM", f"gui/{os.getuid()}/{LABELS[1]}")
                    launchctl("kickstart", f"gui/{os.getuid()}/{LABELS[1]}")
                    log_offset = (
                        tunnel_log.stat().st_size if tunnel_log.is_file() else 0
                    )
                    deadline = time.monotonic() + STARTUP_TIMEOUT
                    continue
                refusal = repaired.get("reason", "insufficient proof")
                reason += f" Cleanup refused ({refusal})."
            raise ValueError(
                f"public ingress failed: {reason} Managed jobs remain installed."
            )
        time.sleep(min(1, max(0, deadline - time.monotonic())))
    raise ValueError(
        "Readiness timed out after 30s: "
        f"local={'ready' if local else 'unavailable'}, "
        f"public={'ready' if public else 'unavailable'}. "
        "Managed jobs remain installed; inspect ~/Library/Logs/Wellness, "
        "then use status or stop."
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("start", "stop", "status"))
    parser.add_argument("--ssh-target")
    parser.add_argument("--identity-file", type=Path)
    args = parser.parse_args()
    try:
        if args.action == "start":
            if not args.ssh_target or not args.identity_file:
                parser.error("start requires --ssh-target and --identity-file")
            start(args.ssh_target, args.identity_file)
        elif args.action == "stop":
            for label in reversed(LABELS):
                if installed(label):
                    launchctl("bootout", f"gui/{os.getuid()}/{label}", check=True)
                path = Path.home() / f"Library/LaunchAgents/{label}.plist"
                if path.exists():
                    if (
                        path.is_symlink()
                        or plistlib.loads(path.read_bytes()).get("Label") != label
                    ):
                        raise ValueError(
                            "Refusing to remove an unidentified LaunchAgent."
                        )
                    path.unlink()
            print("Managed API and reverse tunnel stopped.")
        else:
            print(
                json.dumps(
                    {
                        "jobs": {label: installed(label) for label in LABELS},
                        "local": health(LOCAL),
                        "public": health(PUBLIC),
                    }
                )
            )
    except KeyboardInterrupt:
        parser.exit(
            130,
            "Readiness check interrupted. Managed jobs may remain running; "
            "use status or stop.\n",
        )
    except (ValueError, OSError, subprocess.SubprocessError) as error:
        parser.exit(1, f"Service operation failed: {type(error).__name__}: {error}\n")


if __name__ == "__main__":
    main()
