#!/usr/bin/env python3
"""Inspect Android uploads only when a client asks for the latest release."""

from http.server import BaseHTTPRequestHandler, HTTPServer
import json
import os
from pathlib import Path
import stat

from scan_releases import scan

ROOT = Path(__file__).resolve().parents[2]
SOURCE = Path(os.environ.get("WELLNESS_APK_UPLOADS", str(ROOT / "var/updates/uploads")))
OUTPUT = Path(os.environ.get("WELLNESS_APK_PUBLIC", str(ROOT / "var/updates/public")))


def upload_fingerprint(source):
    entries = []
    for path in sorted(source.iterdir()):
        if path.suffix.lower() != ".apk":
            continue
        value = path.lstat()
        if stat.S_ISREG(value.st_mode):
            entries.append((path.name, value.st_ino, value.st_size, value.st_mtime_ns, value.st_ctime_ns))
    return tuple(entries)


class UpdateHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path != "/app-updates/latest.json":
            self.send_error(404)
            return
        try:
            fingerprint = upload_fingerprint(self.server.upload_directory)
            # Reuse verified metadata only while all upload identities stay equal.
            # There is no timer/watcher; this comparison runs inside the request.
            if self.server.fingerprint != fingerprint:
                self.server.manifest = scan(self.server.upload_directory, self.server.public_directory,
                                            self.server.aapt, self.server.apksigner)
                self.server.fingerprint = fingerprint
            body = (json.dumps(self.server.manifest, ensure_ascii=False) + "\n").encode()
        except (OSError, ValueError):
            self.send_error(503, "Update service unavailable")
            return
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format, *args):
        pass


def create_server(address=("127.0.0.1", 18187), source=SOURCE, output=OUTPUT,
                  aapt="/usr/bin/aapt", apksigner="/usr/bin/apksigner"):
    server = HTTPServer(address, UpdateHandler)
    server.upload_directory = source
    server.public_directory = output
    server.aapt = aapt
    server.apksigner = apksigner
    server.fingerprint = None
    server.manifest = None
    return server


if __name__ == "__main__":
    create_server().serve_forever()
