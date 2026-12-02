"""Failure-path checks use isolated upload folders, never a live release store."""

from contextlib import redirect_stdout
import io
import json
import os
from pathlib import Path
import subprocess
import tempfile
import threading
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import urlopen

import scan_releases as releases
import update_service


class ReleaseScanning(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.source = self.root / "uploads"
        self.output = self.root / "public"
        self.source.mkdir()

    def upload(self, name, code, identity="trusted"):
        path = self.source / name
        path.write_bytes(f"{code}:{identity}:".encode().ljust(2048, b"x"))
        return path

    def tool(self, command, **kwargs):
        content = Path(command[-1]).read_bytes().decode().split(":")
        code, identity = int(content[0]), content[1]
        if command[0] == "aapt":
            package = releases.APPLICATION_ID if identity != "other-app" else "other.app"
            output = f"package: name='{package}' versionCode='{code}' versionName='1.{code}.0' compileSdkVersionCodename='14'\n"
        else:
            if identity == "partial":
                raise subprocess.CalledProcessError(1, command)
            certificate = releases.CERTIFICATE_SHA256 if identity == "trusted" else "f" * 64
            output = f"Signer #1 certificate SHA-256 digest: {certificate}\n"
        return subprocess.CompletedProcess(command, 0, stdout=output, stderr="")

    def scan(self):
        with patch.object(releases.subprocess, "run", side_effect=self.tool), redirect_stdout(io.StringIO()):
            return releases.scan(self.source, self.output, "aapt", "apksigner")

    def test_numeric_version_wins_over_filename_and_upload_time(self):
        newer = self.upload("aaa-1.10.0.apk", 130)
        older = self.upload("zzz-99.0.0.apk", 129)
        os.utime(newer, (1, 1))
        os.utime(older, None)
        result = self.scan()
        self.assertEqual(result["latest"]["versionCode"], 130)
        published = self.output / "apk" / result["latest"]["downloadUrl"].rsplit("/", 1)[1]
        self.assertEqual(published.read_bytes(), newer.read_bytes())
        self.assertTrue(newer.is_file() and older.is_file())
        self.assertEqual(json.loads((self.output / "latest.json").read_text()), result)

    def test_reject_other_apps_signatures_partial_files_and_symlinks(self):
        self.upload("good.apk", 130)
        self.upload("wrong-app.apk", 999, "other-app")
        self.upload("wrong-signature.apk", 998, "other-signer")
        self.upload("incomplete.apk", 997, "partial")
        self.upload("transfer.apk.part", 996)
        (self.source / "too-small.apk").write_bytes(b"PK")
        outside = self.root / "private.apk"
        outside.write_bytes(b"not a release")
        (self.source / "symlink.apk").symlink_to(outside)
        result = self.scan()
        self.assertEqual(result["latest"]["versionCode"], 130)
        self.assertEqual(len(list((self.output / "apk").glob("*.apk"))), 1)

    def test_last_good_release_survives_invalid_upload_and_same_code_replacement(self):
        original = self.upload("good.apk", 130)
        first = self.scan()
        original.write_bytes(original.read_bytes() + b"changed same version")
        self.upload("newer.apk", 131, "partial")
        self.assertEqual(self.scan(), first)
        self.upload("completed.apk", 131)
        self.assertEqual(self.scan()["latest"]["versionCode"], 131)
        self.assertEqual(len(list((self.output / "apk").glob("*.apk"))), 2)

    def test_empty_directory_has_explicit_no_release_and_changed_snapshot_is_rejected(self):
        self.assertIsNone(self.scan()["latest"])
        path = self.upload("changing.apk", 130)
        copy = releases.shutil.copyfileobj

        def change_during_copy(source, target, length):
            copy(source, target, length)
            path.write_bytes(path.read_bytes() + b"not complete")

        with patch.object(releases.shutil, "copyfileobj", side_effect=change_during_copy):
            self.assertIsNone(self.scan()["latest"])

    def test_only_client_requests_scan_and_unchanged_uploads_reuse_verification(self):
        server = update_service.create_server(("127.0.0.1", 0), self.source, self.output)
        self.addCleanup(server.server_close)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(server.shutdown)
        base = f"http://127.0.0.1:{server.server_port}"
        with patch.object(update_service, "scan", return_value={"latest": None}) as scan:
            scan.assert_not_called()
            self.upload("new.apk", 130)
            scan.assert_not_called()
            with self.assertRaises(HTTPError) as error:
                urlopen(base + "/private", timeout=3)
            self.assertEqual(error.exception.code, 404)
            scan.assert_not_called()
            with urlopen(base + "/app-updates/latest.json", timeout=3) as response:
                self.assertEqual(response.headers["Cache-Control"], "no-store")
                self.assertEqual(json.load(response), {"latest": None})
            with urlopen(base + "/app-updates/latest.json", timeout=3) as response:
                self.assertEqual(response.status, 200)
            self.assertEqual(scan.call_count, 1)
            self.upload("newer.apk", 131)
            self.assertEqual(scan.call_count, 1)
            with urlopen(base + "/app-updates/latest.json", timeout=3) as response:
                self.assertEqual(response.status, 200)
            self.assertEqual(scan.call_count, 2)


if __name__ == "__main__":
    unittest.main()
