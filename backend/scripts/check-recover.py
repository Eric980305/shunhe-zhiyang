#!/usr/bin/env python3
"""Check Wellness dependencies and selectively recover existing local services."""

from __future__ import annotations

import argparse
import fcntl
import hashlib
import importlib.util
import json
import os
import plistlib
import re
import shutil
import subprocess
import sys
import time
import urllib.request
from datetime import datetime
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location(
    "public_service", SCRIPTS / "public-service.py"
)
service = importlib.util.module_from_spec(spec)
spec.loader.exec_module(service)
ROOT = service.ROOT
DEPENDENCIES = {
    "qdrant": ("doctor_expert_platform-qdrant-1", "http://127.0.0.1:6333/readyz"),
    "translation": (
        "deepresearch-translation-translator-1",
        "http://127.0.0.1:5014/languages",
    ),
}


def dependency_health(name: str, url: str) -> bool:
    try:
        with urllib.request.urlopen(url, timeout=5) as response:
            body = response.read(8192)
            if name == "qdrant":
                return response.status == 200 and b"ready" in body.lower()
            languages = json.loads(body)
            return isinstance(languages, list) and {"en", "zh-Hans"}.issubset(
                {item.get("code") for item in languages if isinstance(item, dict)}
            )
    except (OSError, ValueError, TypeError):
        return False



VIDEO_LABEL = "site.linkwise.wellness-videos"
VIDEO_HEALTH = "http://127.0.0.1:18086/learning-api/health"


def video_configuration() -> Path:
    return Path.home() / "Library/Application Support/Wellness/learning-videos.json"


def video_healthy() -> bool:
    """Check the process only; an absent external drive is not a service failure."""
    if not service.installed(VIDEO_LABEL):
        return False
    try:
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        with opener.open(VIDEO_HEALTH, timeout=3) as response:
            body = json.loads(response.read(8192))
            return (
                response.status == 200
                and isinstance(body, dict)
                and body.get("service") == "wellness-learning-videos"
                and body.get("status") == "ok"
            )
    except (OSError, ValueError):
        return False


def video_stopped(previous_pid) -> bool:
    if service.installed(VIDEO_LABEL):
        return False
    if previous_pid is not None:
        try:
            os.kill(previous_pid, 0)
            return False
        except ProcessLookupError:
            pass
        except PermissionError:
            return False
    listeners = subprocess.run(
        ["/usr/sbin/lsof", "-nP", "-t", "-iTCP:18086", "-sTCP:LISTEN"],
        capture_output=True, text=True, timeout=5, check=False,
    )
    return listeners.returncode == 1 and not listeners.stdout.strip() and not listeners.stderr.strip()


def recover_video() -> None:
    config_path = video_configuration()
    if config_path.is_symlink():
        raise ValueError("Video configuration must not be a symlink")
    config = json.loads(config_path.read_text())
    if not isinstance(config, dict) or not isinstance(config.get("job"), dict):
        raise ValueError("Unrecognized video service configuration")
    job = config["job"]
    args = job.get("ProgramArguments", [])
    if not isinstance(args, list) or not all(isinstance(arg, str) for arg in args):
        raise ValueError("Unrecognized video program arguments")
    options = dict(zip(args[3::2], args[4::2], strict=False))
    if (
        config.get("schemaVersion") != 1
        or job.get("Label") != VIDEO_LABEL
        or job.get("KeepAlive") is not False
        or not job.get("RunAtLoad")
        or len(args) < 3
        or args[2] != "serve"
        or len(args) % 2 != 1
        or options.get("--host") != "127.0.0.1"
        or options.get("--port") != "18086"
        or Path(args[0]).resolve() != Path(sys._base_executable).resolve()
    ):
        raise ValueError("Unrecognized video service configuration")
    program = Path(args[1])
    expected_root = (
        Path.home() / "Library/Application Support/Wellness/operations"
    )
    expected_hash = config.get("programSha256")
    if (
        program.is_symlink()
        or not program.resolve().is_relative_to(expected_root.resolve())
        or hashlib.sha256(program.read_bytes()).hexdigest() != expected_hash
    ):
        raise ValueError("Installed video program was modified")
    path = Path.home() / f"Library/LaunchAgents/{VIDEO_LABEL}.plist"
    if path.is_symlink():
        raise ValueError("Video task must not be a symlink")
    if path.exists() and plistlib.loads(path.read_bytes()) != job:
        raise ValueError("Refusing to replace an unidentified video task")
    previous_pid = None
    if service.installed(VIDEO_LABEL):
        state = service.launchctl("print", f"gui/{os.getuid()}/{VIDEO_LABEL}")
        match = re.search(r"^\s*pid = (\d+)\s*$", state.stdout, re.MULTILINE)
        previous_pid = int(match[1]) if match else None
        service.launchctl("bootout", f"gui/{os.getuid()}/{VIDEO_LABEL}", check=True)
    deadline = time.monotonic() + 35
    while not video_stopped(previous_pid):
        if time.monotonic() >= deadline:
            raise ValueError("Previous video process or port has not stopped")
        time.sleep(0.2)
    if not path.exists():
        path.write_bytes(plistlib.dumps(job))
        path.chmod(0o600)
    service.launchctl("bootstrap", f"gui/{os.getuid()}", str(path), check=True)


def snapshot() -> dict[str, bool]:
    return {
        **{
            name: dependency_health(name, url)
            for name, (_, url) in DEPENDENCIES.items()
        },
        "local": service.health(service.LOCAL),
        "public": service.health(service.PUBLIC),
        **({"video": video_healthy()} if video_configuration().is_file() else {}),
    }


def command(arguments: list[str], timeout: int = 45) -> str:
    return subprocess.run(
        arguments, capture_output=True, text=True, check=True, timeout=timeout
    ).stdout.strip()


def recover(target: str, identity: Path) -> dict:
    before = snapshot()
    actions: list[str] = []
    errors: list[str] = []
    if all(before.values()):
        return {"before": before, "after": before, "actions": actions, "errors": errors}
    time.sleep(2)
    confirmed = snapshot()
    if all(confirmed.values()):
        return {
            "before": before,
            "after": confirmed,
            "actions": actions,
            "errors": errors,
        }

    def attempt(name: str, operation) -> None:
        try:
            operation()
            actions.append(name)
        except (OSError, ValueError, subprocess.SubprocessError) as error:
            # Upstream output can contain private paths or connection details.
            errors.append(f"{name}: {type(error).__name__}")

    if confirmed.get("video") is False:
        attempt("recover video", recover_video)

    cloud_checked = False
    cloud_result: dict[str, str] = {}

    def inspect_cloud() -> None:
        nonlocal cloud_checked, cloud_result
        cloud_checked = True
        public_identity = (
            Path.home() / "Library/Application Support/Wellness/ssh-identity.pub"
        )
        cloud_result = service.repair_cloud_forward(target, public_identity)
        if cloud_result["status"] == "released":
            actions.append("release stale cloud forward")
        if cloud_result.get("reason") == "healthy":
            errors.append(
                "public ingress: cloud forward healthy; inspect Caddy/DNS/TLS"
            )

    docker = shutil.which("docker")
    if any(not confirmed[name] for name in DEPENDENCIES):

        def containers() -> None:
            if not docker:
                raise ValueError("Docker CLI unavailable")
            try:
                command([docker, "info", "--format", "{{.ServerVersion}}"], 10)
            except subprocess.SubprocessError:
                app = next(
                    (
                        path
                        for path in (
                            Path("/Applications/OrbStack.app"),
                            Path("/Applications/Docker.app"),
                        )
                        if path.exists()
                    ),
                    None,
                )
                if app is None:
                    raise ValueError("Docker runtime unavailable") from None
                command(["/usr/bin/open", "-g", "-a", str(app)])
                for _ in range(12):
                    time.sleep(5)
                    try:
                        command([docker, "info", "--format", "{{.ServerVersion}}"], 5)
                        break
                    except subprocess.SubprocessError:
                        continue
                else:
                    raise ValueError("Docker runtime did not become ready")
            for name, (container, _) in DEPENDENCIES.items():
                if confirmed[name]:
                    continue
                state = command(
                    [docker, "inspect", "--format", "{{.State.Status}}", container]
                )
                if state in {"created", "exited"}:
                    command([docker, "start", container])
                    actions.append(f"start {name}")
                elif state != "running":
                    errors.append(f"{name}: container state {state}")
                # Shared running containers may have other callers; do not restart them.

        attempt("check Docker dependencies", containers)

    if confirmed["local"] and not confirmed["public"]:
        attempt("inspect cloud forward", inspect_cloud)

    missing = [label for label in service.LABELS if not service.installed(label)]
    if missing:
        paths = [
            Path.home() / f"Library/LaunchAgents/{label}.plist" for label in missing
        ]
        if all(path.is_file() for path in paths):
            public_identity = (
                Path.home() / "Library/Application Support/Wellness/ssh-identity.pub"
            )
            expected = {
                job["Label"]: job
                for job in service.job_definitions(ROOT, target, public_identity)
            }
            for label, path in zip(missing, paths, strict=True):

                def bootstrap(label=label, path=path) -> None:
                    if path.is_symlink():
                        raise ValueError("Managed job must not be a symlink")
                    saved = plistlib.loads(path.read_bytes())
                    if (
                        saved.get("Label") != label
                        or saved.get("ProgramArguments")
                        != expected[label]["ProgramArguments"]
                    ):
                        raise ValueError("Unrecognized managed job")
                    service.launchctl(
                        "bootstrap", f"gui/{os.getuid()}", str(path), check=True
                    )

                attempt(f"bootstrap {label}", bootstrap)
        else:
            attempt(
                "start managed services",
                lambda: command(
                    [
                        str(Path(sys._base_executable).resolve()),
                        str(SCRIPTS / "public-service.py"),
                        "start",
                        "--ssh-target",
                        target,
                        "--identity-file",
                        str(identity.expanduser()),
                    ],
                    150,
                ),
            )
    else:
        # SIGTERM permits the existing ten-minute drain; never force-kill answers.
        if not confirmed["local"]:
            attempt(
                "recover API",
                lambda: service.launchctl(
                    "kill",
                    "SIGTERM",
                    f"gui/{os.getuid()}/{service.LABELS[0]}",
                    check=True,
                ),
            )
        elif not confirmed["public"] and cloud_result.get("reason") != "healthy":
            attempt(
                "reconnect SSH",
                lambda: service.launchctl(
                    "kill",
                    "SIGTERM",
                    f"gui/{os.getuid()}/{service.LABELS[1]}",
                    check=True,
                ),
            )

    deadline = time.monotonic() + 180
    after = snapshot()
    while not all(after.values()) and time.monotonic() < deadline:
        if after["local"] and not after["public"] and not cloud_checked:
            attempt("inspect cloud forward", inspect_cloud)
            if cloud_result.get("reason") != "healthy" and service.installed(
                service.LABELS[1]
            ):
                attempt(
                    "reconnect SSH",
                    lambda: service.launchctl(
                        "kill",
                        "SIGTERM",
                        f"gui/{os.getuid()}/{service.LABELS[1]}",
                        check=True,
                    ),
                )
        time.sleep(5)
        after = snapshot()
    return {"before": before, "after": after, "actions": actions, "errors": errors}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ssh-target", required=True)
    parser.add_argument("--identity-file", type=Path, required=True)
    args = parser.parse_args()
    service.job_definitions(ROOT, args.ssh_target, args.identity_file)
    directory = Path.home() / "Library/Logs/Wellness"
    directory.mkdir(parents=True, mode=0o700, exist_ok=True)
    lock_fd = os.open(
        directory / "check-recover.lock", os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600
    )
    with os.fdopen(lock_fd, "w") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            print(json.dumps({"status": "already-running"}))
            return
        result = recover(args.ssh_target, args.identity_file)
        result["timestamp"] = datetime.now().astimezone().isoformat(timespec="seconds")
        result["status"] = "ok" if all(result["after"].values()) else "failed"
        line = json.dumps(result)
        log_fd = os.open(
            directory / "check-recover.log",
            os.O_APPEND | os.O_CREAT | os.O_WRONLY | os.O_NOFOLLOW,
            0o600,
        )
        with os.fdopen(log_fd, "a") as log:
            log.write(line + "\n")
        print(line)
        if result["status"] != "ok":
            sys.exit(1)


if __name__ == "__main__":
    main()
