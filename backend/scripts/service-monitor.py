#!/usr/bin/env python3
"""Manage daily recovery checks and prevent idle sleep while monitoring."""

from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
import os
import plistlib
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LABEL = "site.linkwise.wellness-check"
AWAKE_LABEL = "site.linkwise.wellness-awake"
TIMES = [
    {"Hour": 9, "Minute": 0},
    {"Hour": 14, "Minute": 30},
    {"Hour": 18, "Minute": 30},
]
spec = importlib.util.spec_from_file_location(
    "public_service", ROOT / "scripts/public-service.py"
)
service = importlib.util.module_from_spec(spec)
spec.loader.exec_module(service)


def operations_directory() -> Path:
    return Path.home() / "Library/Application Support/Wellness/operations"


def install_operations() -> Path:
    """Snapshot executable code only; never copy keys, environment files or data."""
    files = {
        name: (ROOT / "scripts" / name).read_bytes()
        for name in ("public-service.py", "check-recover.py", "remote-tunnel.py")
    }
    revision = hashlib.sha256(b"".join(files.values())).hexdigest()[:16]
    directory = operations_directory() / revision
    for path in (directory.parent.parent, directory.parent, directory):
        if path.is_symlink():
            raise ValueError("Operations directory must not be a symlink")
        path.mkdir(mode=0o700, parents=True, exist_ok=True)
        path.chmod(0o700)
    for name, contents in files.items():
        path = directory / name
        if path.is_symlink():
            raise ValueError("Operations script must not be a symlink")
        if path.exists() and path.read_bytes() != contents:
            raise ValueError("Installed operations snapshot was modified")
        if not path.exists():
            with path.open("xb") as stream:
                stream.write(contents)
            path.chmod(0o600)
    return directory


def job_definition(target: str, identity: Path, directory: Path | None = None) -> dict:
    service.job_definitions(ROOT, target, identity)
    python = Path(sys._base_executable).resolve()
    protected = tuple(
        str(Path.home() / name) + "/" for name in ("Documents", "Desktop", "Downloads")
    )
    if str(python).startswith(protected):
        raise ValueError(
            "Use a base Python installed outside Documents/Desktop/Downloads"
        )
    log = str(Path.home() / "Library/Logs/Wellness/check-schedule.log")
    return {
        "Label": LABEL,
        "ProgramArguments": [
            str(python),
            str((directory or operations_directory()) / "check-recover.py"),
            "--ssh-target",
            target,
            "--identity-file",
            str(Path.home() / "Library/Application Support/Wellness/ssh-identity.pub"),
        ],
        "WorkingDirectory": str(Path.home()),
        "StartCalendarInterval": TIMES,
        "EnvironmentVariables": {
            "PATH": os.environ.get("PATH", "/usr/bin:/bin"),
            "WELLNESS_BACKEND_ROOT": str(ROOT),
            "SSH_AUTH_SOCK": service.agent_socket(),
        },
        "StandardOutPath": log,
        "StandardErrorPath": log,
        "ExitTimeOut": 600,
    }


def keep_awake(enabled: bool) -> bool:
    """Own only an idle-sleep assertion; allow display sleep and battery safeguards."""
    path = Path.home() / f"Library/LaunchAgents/{AWAKE_LABEL}.plist"
    job = {
        "Label": AWAKE_LABEL,
        "ProgramArguments": ["/usr/bin/caffeinate", "-i"],
        "RunAtLoad": True,
        "KeepAlive": True,
        "ThrottleInterval": 10,
    }
    active = service.installed(AWAKE_LABEL)
    if (
        path.is_symlink()
        or (path.exists() and plistlib.loads(path.read_bytes()) != job)
        or (active and not path.exists())
    ):
        raise ValueError("Refusing to change an unidentified keep-awake job")
    if enabled:
        if active:
            return False
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(plistlib.dumps(job))
        path.chmod(0o600)
        try:
            service.launchctl("bootstrap", f"gui/{os.getuid()}", str(path), check=True)
        except (OSError, subprocess.SubprocessError):
            path.unlink(missing_ok=True)
            raise
    else:
        if active:
            service.launchctl("bootout", f"gui/{os.getuid()}/{AWAKE_LABEL}", check=True)
        path.unlink(missing_ok=True)
    return not active if enabled else active


def verify_backend_access() -> None:
    """Check the real launchd Python identity while the operator is present."""
    label = "site.linkwise.wellness-preflight"
    path = Path.home() / f"Library/LaunchAgents/{label}.plist"
    log = Path.home() / "Library/Logs/Wellness/preflight.log"
    if path.is_symlink() or path.exists() or service.installed(label):
        raise ValueError("A backend preflight is already present")
    log.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    fd = os.open(log, os.O_CREAT | os.O_TRUNC | os.O_WRONLY | os.O_NOFOLLOW, 0o600)
    os.close(fd)
    code = (
        "import sys\n"
        "try:\n"
        " from wellness_backend.main import app\n"
        " print('backend-access-ok', flush=True)\n"
        "except Exception as error:\n"
        " print(type(error).__name__, flush=True)\n"
        " sys.exit(1)\n"
    )
    job = {
        "Label": label,
        "ProgramArguments": [str(ROOT / ".venv/bin/python"), "-c", code],
        "WorkingDirectory": str(Path.home()),
        "StandardOutPath": str(log),
        "StandardErrorPath": str(log),
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(plistlib.dumps(job))
    path.chmod(0o600)
    try:
        service.launchctl("bootstrap", f"gui/{os.getuid()}", str(path), check=True)
        service.launchctl("kickstart", f"gui/{os.getuid()}/{label}", check=True)
        deadline = time.monotonic() + 15
        while time.monotonic() < deadline:
            if "backend-access-ok" in log.read_text():
                return
            time.sleep(0.25)
        raise ValueError(
            "Backend background access did not pass. macOS must allow this Python "
            "to access Documents once; check ~/Library/Logs/Wellness/preflight.log, "
            "then run start again. The daily schedule is not enabled."
        )
    finally:
        if service.installed(label):
            service.launchctl("bootout", f"gui/{os.getuid()}/{label}")
        path.unlink(missing_ok=True)


def enable(target: str, identity: Path) -> None:
    service.job_definitions(ROOT, target, identity)
    path = Path.home() / f"Library/LaunchAgents/{LABEL}.plist"
    if path.is_symlink():
        raise ValueError("Schedule must not be a symlink")
    if path.exists() and plistlib.loads(path.read_bytes()).get("Label") != LABEL:
        raise ValueError("Refusing to replace an unidentified schedule")
    active = service.installed(LABEL)
    if active:
        saved = plistlib.loads(path.read_bytes())
        args = saved.get("ProgramArguments", [])
        if "--ssh-target" not in args or args[args.index("--ssh-target") + 1] != target:
            raise ValueError("Stop before changing the active schedule")
    # Prepare authentication while the operator is present, never at calendar time.
    service.agent_identity(identity.expanduser())
    job = job_definition(target, identity, install_operations())
    if active and saved == job:
        keep_awake(True)
        print(
            "Daily recovery checks already enabled: 09:00, 14:30, 18:30 local time. "
            "Idle sleep prevented; display sleep allowed (including on battery)."
        )
        return
    if active:
        service.launchctl("bootout", f"gui/{os.getuid()}/{LABEL}", check=True)
    print("Verifying backend access from launchd (up to 15s)...", flush=True)
    try:
        verify_backend_access()
    except (ValueError, OSError, subprocess.SubprocessError):
        path.unlink(missing_ok=True)
        keep_awake(False)
        raise
    logs = Path.home() / "Library/Logs/Wellness"
    logs.mkdir(parents=True, mode=0o700, exist_ok=True)
    log = logs / "check-schedule.log"
    if log.is_symlink():
        raise ValueError("Schedule log must not be a symlink")
    log.touch(mode=0o600, exist_ok=True)
    log.chmod(0o600)
    path.parent.mkdir(parents=True, exist_ok=True)
    awake_started = keep_awake(True)
    try:
        path.write_bytes(plistlib.dumps(job))
        path.chmod(0o600)
        service.launchctl("bootstrap", f"gui/{os.getuid()}", str(path), check=True)
    except (OSError, subprocess.SubprocessError):
        path.unlink(missing_ok=True)
        if awake_started:
            keep_awake(False)
        raise
    print(
        "Daily recovery checks enabled: 09:00, 14:30, 18:30 local time. "
        "Idle sleep prevented; display sleep allowed (including on battery)."
    )


def disable() -> None:
    path = Path.home() / f"Library/LaunchAgents/{LABEL}.plist"
    if path.is_symlink() or (
        path.exists() and plistlib.loads(path.read_bytes()).get("Label") != LABEL
    ):
        raise ValueError("Refusing to remove an unidentified schedule")
    if service.installed(LABEL):
        service.launchctl("bootout", f"gui/{os.getuid()}/{LABEL}", check=True)
    path.unlink(missing_ok=True)
    keep_awake(False)
    print(
        "Daily checks and idle-sleep prevention stopped. "
        "API, SSH and shared containers remain running."
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("start", "stop", "status", "check"))
    parser.add_argument("--ssh-target", default="ecs-user@8.148.226.254")
    parser.add_argument(
        "--identity-file",
        type=Path,
        default=Path.home() / "Desktop/Server/pair_key.pem",
    )
    args = parser.parse_args()
    try:
        if args.action == "start":
            enable(args.ssh_target, args.identity_file)
        elif args.action == "stop":
            disable()
        elif args.action == "status":
            print(
                json.dumps(
                    {
                        "enabled": service.installed(LABEL),
                        "prevent_idle_sleep": service.installed(AWAKE_LABEL),
                        "times": ["09:00", "14:30", "18:30"],
                        "timezone": "system local time",
                    }
                )
            )
        else:
            service.agent_identity(args.identity_file.expanduser())
            job = job_definition(
                args.ssh_target, args.identity_file, install_operations()
            )
            raise SystemExit(
                subprocess.run(
                    job["ProgramArguments"],
                    check=False,
                    env={**os.environ, **job["EnvironmentVariables"]},
                ).returncode
            )
    except ValueError as error:
        parser.exit(1, f"Schedule operation failed: {error}\n")
    except (OSError, subprocess.SubprocessError) as error:
        parser.exit(1, f"Schedule operation failed: {type(error).__name__}\n")


if __name__ == "__main__":
    main()
