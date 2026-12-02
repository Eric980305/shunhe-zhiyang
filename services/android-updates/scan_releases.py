#!/usr/bin/env python3
"""Publish the highest verified Android build without exposing the upload folder."""

import argparse
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import tempfile

APPLICATION_ID = "site.linkwise.health"
CERTIFICATE_SHA256 = "a15a1be5d1af3c483f74398f7c8e92b18c1c7c3506e93d2df97136fe3ee22687"
PUBLIC_BASE = "https://health.linkwise.site/app-updates"
MAX_APK_BYTES = 512 * 1024 * 1024


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def identity(path, aapt):
    result = subprocess.run(
        [aapt, "dump", "badging", str(path)], capture_output=True, text=True,
        timeout=60, check=True,
    )
    line = next(line for line in result.stdout.splitlines() if line.startswith("package: "))
    values = dict(re.findall(r"(?:^|\s)(name|versionCode|versionName)='([^']*)'", line))
    code = int(values["versionCode"])
    if values["name"] != APPLICATION_ID or not 0 < code <= 2100000000:
        raise ValueError("Different application or invalid version code")
    if not re.fullmatch(r"[0-9]+(?:\.[0-9]+){2}", values["versionName"]):
        raise ValueError("Invalid version name")
    return code, values["versionName"]


def verify_signature(path, apksigner):
    result = subprocess.run(
        [apksigner, "verify", "--print-certs", str(path)], capture_output=True,
        text=True, timeout=60, check=True,
        env={**os.environ, "JAVA_TOOL_OPTIONS": "-Xmx128m"},
    )
    certificates = re.findall(
        r"^Signer #\d+ certificate SHA-256 digest: ([a-fA-F0-9]{64})$",
        result.stdout, re.MULTILINE,
    )
    if [value.lower() for value in certificates] != [CERTIFICATE_SHA256]:
        raise ValueError("Different signing identity")


def release_record(code, name, size, checksum):
    return {
        "versionCode": code, "versionName": name, "size": size, "sha256": checksum,
        "downloadUrl": f"{PUBLIC_BASE}/apk/shunhezhiyang-{code}-{checksum}.apk",
    }


def previous_release(output):
    try:
        metadata = json.loads((output / "latest.json").read_text())
        latest = metadata["latest"]
        if latest and re.fullmatch(r"[a-f0-9]{64}", latest["sha256"]):
            expected = release_record(latest["versionCode"], latest["versionName"],
                                      latest["size"], latest["sha256"])
            artifact = output / "apk" / expected["downloadUrl"].rsplit("/", 1)[1]
            if latest == expected and artifact.is_file() and artifact.stat().st_size == latest["size"]:
                return latest
    except (OSError, ValueError, KeyError, TypeError):
        pass
    return None


def snapshot_upload(path, destination):
    """Never let a changing upload or swapped symlink become a publication."""
    descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(descriptor, "rb") as source:
        before = os.fstat(source.fileno())
        if not stat.S_ISREG(before.st_mode) or not 1024 <= before.st_size <= MAX_APK_BYTES:
            raise ValueError("Not a regular APK of supported size")
        with destination.open("wb") as target:
            shutil.copyfileobj(source, target, 1024 * 1024)
        after = os.fstat(source.fileno())
    current = path.lstat()
    def fields(value):
        return value.st_dev, value.st_ino, value.st_size, value.st_mtime_ns, value.st_ctime_ns
    if fields(before) != fields(after) or fields(before) != fields(current):
        raise ValueError("Upload changed during snapshot")


def scan(source, output, aapt, apksigner):
    output.mkdir(parents=True, exist_ok=True)
    (output / "apk").mkdir(exist_ok=True)
    with (output / ".scan.lock").open("w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        latest = previous_release(output)
        with tempfile.TemporaryDirectory(prefix=".scan-", dir=output) as staging:
            for path in sorted(source.iterdir()):
                if path.suffix.lower() != ".apk" or path.is_symlink():
                    continue
                try:
                    snapshot = Path(staging) / "release.apk"
                    snapshot_upload(path, snapshot)
                    code, name = identity(snapshot, aapt)
                    if latest and code <= latest["versionCode"]:
                        continue
                    verify_signature(snapshot, apksigner)
                    candidate = release_record(code, name, snapshot.stat().st_size, digest(snapshot))
                    artifact = output / "apk" / candidate["downloadUrl"].rsplit("/", 1)[1]
                    snapshot.chmod(0o644)
                    os.replace(snapshot, artifact)
                    latest = candidate
                except (OSError, ValueError, KeyError, StopIteration, subprocess.SubprocessError):
                    print(f"Skipped invalid, incomplete or unsupported upload: {path.name}", flush=True)
            metadata = {
                "schemaVersion": 1, "applicationId": APPLICATION_ID, "platform": "android",
                "latest": latest,
            }
            temporary = Path(staging) / "latest.json"
            temporary.write_text(json.dumps(metadata, ensure_ascii=False, indent=2) + "\n")
            temporary.chmod(0o644)
            os.replace(temporary, output / "latest.json")
        print(f"Published Android version code: {latest['versionCode'] if latest else 'none'}", flush=True)
        return metadata


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=Path("/home/ecs-user/shzy"))
    parser.add_argument("--output", type=Path, default=Path("/var/lib/shzy-updates"))
    parser.add_argument("--aapt", default="/usr/bin/aapt")
    parser.add_argument("--apksigner", default="/usr/bin/apksigner")
    options = parser.parse_args()
    scan(options.source, options.output, options.aapt, options.apksigner)
