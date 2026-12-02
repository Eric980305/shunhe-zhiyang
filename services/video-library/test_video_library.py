"""Use disposable synthetic media only; never modify the owner's volume."""
import json
import os
import shutil
import subprocess
import tempfile
import unittest
from http.client import HTTPResponse
from io import BytesIO
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from urllib.error import HTTPError

import video_library as videos


class MediaTools(unittest.TestCase):
    def test_unavailable_tools_fail_with_an_operator_error(self):
        with patch.object(videos.shutil, "which", return_value=None), patch.object(videos, "MEDIA_TOOL_DIRS", ()), self.assertRaisesRegex(FileNotFoundError, "Required video tool not found: ffmpeg"):
            videos.media_tools()


class PreparationPriority(unittest.TestCase):
    def catalog(self):
        return {"collection": videos.COLLECTION, "courses": [
            {"id": "other", "episodes": [{"id": "quick-1"}, {"id": "quick-2"}]},
            {"id": "neijing-ni", "episodes": [{"id": "menu-1", "contentKind": "disc-menu"}, {"id": "lesson-2"}]},
        ]}

    def test_requested_course_lectures_come_first_without_omitting_disc_menus(self):
        metadata = {key: {"playbackMode": "remux"} for key in ["quick-1", "quick-2"]}
        self.assertEqual(videos.preparation_order(self.catalog(), metadata, ["neijing-ni"]), ["lesson-2", "menu-1", "quick-1", "quick-2"])
        self.assertEqual(videos.preparation_order(self.catalog(), metadata, []), ["quick-1", "quick-2", "menu-1", "lesson-2"])

    def test_worker_reads_changed_priority_between_files(self):
        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory)
            root, cache, playback = base / "sources", base / "cache", base / "compatible"
            root.mkdir()
            catalog = self.catalog()
            catalog_path = base / "catalog.json"
            videos.atomic_json(catalog_path, catalog)
            paths, metadata = {}, {}
            for key in ["quick-1", "quick-2", "menu-1", "lesson-2"]:
                paths[key] = root / (key + ".flv")
                paths[key].write_bytes(b"synthetic")
                metadata[key] = {"playbackMode": "remux" if key.startswith("quick") else "transcode", "playbackState": "pending"}
            videos.atomic_json(cache / "metadata.json", metadata)
            converted = []
            def convert(path, key, info, *args, **kwargs):
                converted.append(key)
                info["playbackState"] = "ready"
                if len(converted) == 1:
                    videos.prioritize_course("neijing-ni", cache, catalog_path)
                return "h264"
            with patch.object(videos, "index_library"), patch.object(videos, "scan", return_value={}), patch.object(videos, "assemble", return_value=(catalog, paths)), patch.object(videos, "make_playback", side_effect=convert):
                videos.prepare_library(root, cache, catalog_path, playback)
            self.assertEqual(converted, ["quick-1", "lesson-2", "menu-1", "quick-2"])
            self.assertEqual(json.loads((cache / "preparation.json").read_text())["ready"], 4)

    def test_unknown_or_old_collection_priority_never_changes_the_queue(self):
        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory)
            catalog_path = base / "catalog.json"
            videos.atomic_json(catalog_path, self.catalog())
            videos.prioritize_course("neijing-ni", base, catalog_path)
            before = (base / "preparation-priority.json").read_bytes()
            with self.assertRaisesRegex(ValueError, "Unknown course"):
                videos.prioritize_course("missing", base, catalog_path)
            self.assertEqual((base / "preparation-priority.json").read_bytes(), before)
            videos.atomic_json(base / "preparation-priority.json", {"collection": "old", "courses": ["neijing-ni"]})
            self.assertEqual(videos.priority_courses(base, self.catalog()), [])


class Ordering(unittest.TestCase):
    def test_real_collection_number_patterns_do_not_use_folder_or_calendar_numbers(self):
        for name, number in [
            ("01.rmvb", 1),
            ("B010倪海厦-人纪-本草48（补充完整了）.mp4", 48),
            ("倪海廈八纲辨证20100904-17.avi", 17),
            ("中里巴人讲座：（05）.mp4", 5),
            ("《百家讲坛》 20180522 黄帝内经（第三部） 1 到底什么是湿.mp4", 1),
        ]:
            self.assertEqual(videos.source_number(name), number)

    def test_source_numbers_parts_and_unnumbered_progression(self):
        folder = Path("01、中医故事")
        names = ["第十集.mp4", "第两百零一集.mp4", "第一集.mp4", "第十一集.mp4", "第九集.mp4"]
        self.assertEqual([videos.source_number(name) for name in sorted(names, key=lambda name: videos.episode_key(folder / name))], [1, 9, 10, 11, 201])
        self.assertEqual(videos.source_number("12. 动画第十集.mp4"), 12)
        self.assertIsNone(videos.source_number("每天睡8小时.mp4"))
        self.assertEqual(sorted(["药王（下）.mp4", "药王（上）.mp4", "药王（中）.mp4"], key=lambda name: videos.episode_key(folder / name)), ["药王（上）.mp4", "药王（中）.mp4", "药王（下）.mp4"])
        heluo = Path("04、河洛小课堂")
        names = ["预防高血压.mp4", "吃水果也有讲究.mp4", "午休很重要.mp4", "望闻问切.mp4", "阴和阳.mp4", "按时吃饭.mp4"]
        self.assertEqual(sorted(names, key=lambda name: videos.episode_key(heluo / name)), ["阴和阳.mp4", "望闻问切.mp4", "按时吃饭.mp4", "吃水果也有讲究.mp4", "午休很重要.mp4", "预防高血压.mp4"])
        self.assertEqual(videos.clean_title("10. 草药的故事 6 00 - 6 0 0 . C o M .mp4"), "草药的故事")

    def test_nested_chapters_never_interleave_duplicate_numbers(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for chapter in ["中医临床简介", "中药临床应用", "中医基础理论", "中药炮制应用", "中药概论"]:
                folder = root / "中医动画合集/06、国语多套中医动画" / chapter
                folder.mkdir(parents=True)
                for number in [10, 2, 1]:
                    (folder / f"{number} {chapter} lesson.mp4").write_bytes(b"video")
            catalog, _ = videos.assemble(videos.scan(root), {})
            episodes = catalog["courses"][0]["episodes"]
            self.assertEqual([episode["chapter"] for episode in episodes[::3]], ["中医基础理论", "中药概论", "中药炮制应用", "中药临床应用", "中医临床简介"])
            self.assertEqual([episode["sourceNumber"] for episode in episodes], [1, 2, 10] * 5)


class ReadOnlyStreaming(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.video_root = self.root / "videos"
        folder = self.video_root / "中医动画合集/01、中医故事"
        folder.mkdir(parents=True)
        self.video = folder / "第1集 中文 空格.mp4"
        self.payload = bytes(range(256)) * 30
        self.video.write_bytes(self.payload)
        self.secret = self.root / "private.mp4"
        self.secret.write_bytes(b"NEVER-SERVE")
        (folder / "第2集 link.mp4").symlink_to(self.secret)
        self.cache = self.root / "cache"
        self.web = self.root / "web"
        self.web.mkdir()
        (self.web / "index.html").write_text("<h1>Learning</h1>")
        (self.web / "escape.mp4").symlink_to(self.secret)
        self.catalog, self.paths = videos.assemble(videos.scan(self.video_root), {})
        self.video_id = next(iter(self.paths))
        videos.atomic_json(self.root / "catalog.json", self.catalog)
        stat = self.video.stat()
        videos.atomic_json(self.cache / "metadata.json", {self.video_id: {"codec": "h264", "pixelFormat": "yuv420p", "audioCodec": "aac", "size": stat.st_size, "mtime": stat.st_mtime_ns}})
        self.library = videos.Library(self.video_root, self.cache, self.root / "catalog.json", self.web)
        self.base = "http://localhost:18086"

    def request(self, path, **kwargs):
        # Exercise the actual HTTP request parser and handler without requiring
        # permission to bind a local TCP listener in the execution sandbox.
        method = kwargs.get("method", "GET")
        headers = {"Host": "localhost", "Connection": "close", **kwargs.get("headers", {})}
        data = kwargs.get("data", b"")
        headers["Content-Length"] = str(len(data))
        raw = (method + " " + path + " HTTP/1.1\r\n" + "".join(key + ": " + value + "\r\n" for key, value in headers.items()) + "\r\n").encode() + data

        class Socket:
            def __init__(self, data):
                self.input, self.output = BytesIO(data), BytesIO()

            def makefile(self, *_):
                return self.input

            def sendall(self, data):
                self.output.write(data)

        connection = Socket(raw)
        videos.Handler(connection, ("127.0.0.1", 1), SimpleNamespace(server_name="localhost", server_port=18086), library=self.library)
        response = HTTPResponse(Socket(connection.output.getvalue()), method=method)
        response.begin()
        if response.status >= 400:
            raise HTTPError(self.base + path, response.status, response.reason, response.headers, response)
        return response

    def test_full_head_seek_suffix_and_unsatisfiable_ranges(self):
        path = f"/learning-media/{self.video_id}.mp4"
        with self.request(path) as response:
            self.assertEqual(response.read(), self.payload)
            self.assertEqual(response.headers["Accept-Ranges"], "bytes")
            self.assertEqual(response.headers["Content-Type"], "video/mp4")
        for value, start, end in [("bytes=0-7", 0, 7), ("bytes=500-", 500, len(self.payload) - 1), ("bytes=-32", len(self.payload) - 32, len(self.payload) - 1), ("bytes=7500-99999", 7500, len(self.payload) - 1)]:
            with self.request(path, headers={"Range": value}) as response:
                self.assertEqual(response.status, 206)
                self.assertEqual(response.read(), self.payload[start:end + 1])
                self.assertEqual(response.headers["Content-Range"], f"bytes {start}-{end}/{len(self.payload)}")
        with self.request(path, method="HEAD", headers={"Range": "bytes=2-9"}) as response:
            self.assertEqual(response.status, 206)
            self.assertEqual(response.read(), b"")
            self.assertEqual(response.headers["Content-Length"], "8")
        for value in ["bytes=99999-", "bytes=50-2", "bytes=-0", "bytes=0-2,7-9", "bytes=--", "items=0-5"]:
            with self.assertRaises(HTTPError) as failure:
                self.request(path, headers={"Range": value})
            self.assertEqual(failure.exception.code, 416)

    def test_health_never_checks_the_video_drive(self):
        with patch.object(self.library, "refresh", side_effect=AssertionError("Drive must not be checked")):
            with self.request("/learning-api/health") as response:
                self.assertEqual(response.status, 200)
                self.assertEqual(json.loads(response.read()), {"service": "wellness-learning-videos", "status": "ok"})
            with self.request("/learning-api/health", method="HEAD") as response:
                self.assertEqual(response.status, 200)
                self.assertEqual(response.read(), b"")

    def test_first_request_scans_even_when_monotonic_clock_starts_at_zero(self):
        with patch.object(videos.time, "monotonic", return_value=0):
            with self.request("/learning-api/catalog") as response:
                self.assertEqual(json.loads(response.read())["availableEpisodeIds"], [self.video_id])
            with self.request(f"/learning-media/{self.video_id}.mp4", headers={"Range": "bytes=0-7"}) as response:
                self.assertEqual(response.status, 206)
                self.assertEqual(response.read(), self.payload[:8])

    def test_compatibility_copy_uses_source_signature_and_stays_volume_bound(self):
        playback = self.cache / "playback" / (self.video_id + ".mp4")
        playback.parent.mkdir(parents=True)
        compatible_bytes = b"compatible-h264-video"
        playback.write_bytes(compatible_bytes)
        stat = self.video.stat()
        metadata = {self.video_id: {"codec": "hevc", "playbackCodec": "h264", "size": stat.st_size, "mtime": stat.st_mtime_ns, "playbackSize": playback.stat().st_size, "playbackMtime": playback.stat().st_mtime_ns}}
        videos.atomic_json(self.cache / "metadata.json", metadata)
        path = f"/learning-media/{self.video_id}.mp4"
        with self.request(path, headers={"Range": "bytes=0-9"}) as response:
            self.assertEqual(response.status, 206)
            self.assertEqual(response.read(), compatible_bytes[:10])
        # Replaced originals never silently play an obsolete cached derivative.
        self.video.write_bytes(self.payload + b"new source bytes")
        with self.assertRaises(HTTPError) as failure:
            self.request(path, headers={"Range": "bytes=0-9"})
        self.assertEqual(failure.exception.code, 404)
        self.video_root.rename(self.root / "offline")
        self.library.scanned = None
        with self.assertRaises(HTTPError) as failure:
            self.request(path)
        self.assertEqual(failure.exception.code, 404)

    def test_verified_remux_is_preferred_over_a_direct_original(self):
        playback = self.cache / "playback" / (self.video_id + ".mp4")
        playback.parent.mkdir(parents=True)
        playback.write_bytes(b"verified-faststart-copy")
        metadata_path = self.cache / "metadata.json"
        metadata = json.loads(metadata_path.read_text())
        metadata[self.video_id].update(playbackCodec="h264", playbackSize=playback.stat().st_size,
                                       playbackMtime=playback.stat().st_mtime_ns)
        videos.atomic_json(metadata_path, metadata)
        path = f"/learning-media/{self.video_id}.mp4"
        with self.request(path) as response:
            self.assertEqual(response.read(), b"verified-faststart-copy")
        # Unverified replacements do not supersede the original.
        playback.write_bytes(b"changed copy")
        with self.request(path) as response:
            self.assertEqual(response.read(), self.payload)

    def test_catalog_paths_posters_read_only_and_unmounted_volume(self):
        with self.request("/learning-api/catalog") as response:
            result = json.loads(response.read())
            self.assertTrue(result["available"])
            self.assertEqual(result["availableEpisodeIds"], [self.video_id])
            self.assertNotIn(str(self.video_root), json.dumps(result))
        posters = self.cache / "posters"
        posters.mkdir(parents=True)
        (posters / f"{self.video_id}.jpg").write_bytes(b"poster")
        with self.request(f"/learning-posters/{self.video_id}.jpg") as response:
            self.assertEqual(response.read(), b"poster")
        for path in ["/../private.mp4", "/%2e%2e/private.mp4", "/escape.mp4", "/learning-media/../../private.mp4", "/learning-media/v-00000000000000000000.mp4", "/learning-posters/v-00000000000000000000.jpg", "/catalog.json"]:
            with self.assertRaises(HTTPError) as failure:
                self.request(path)
            self.assertEqual(failure.exception.code, 404)
        with self.assertRaises(HTTPError) as failure:
            self.request("/learning-api/catalog", method="POST", data=b"overwrite")
        self.assertEqual(failure.exception.code, 501)
        self.assertEqual(self.video.read_bytes(), self.payload)
        self.video_root.rename(self.root / "offline")
        self.library.scanned = None
        with self.request("/learning-api/catalog") as response:
            result = json.loads(response.read())
            self.assertFalse(result["available"])
            self.assertEqual(result["availableEpisodeIds"], [])
            self.assertEqual(result["catalog"], self.catalog)


class Compatibility(unittest.TestCase):
    def test_all_containers_are_catalogued_but_pending_and_failed_sources_are_not_served_as_mp4(self):
        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory)
            root, cache, playback = base / "sources", base / "metadata", base / "external-playback"
            root.mkdir()
            playback.mkdir()
            metadata = {}
            for extension in ["mp4", "rmvb", "rm", "avi", "flv", "mkv", "WMV"]:
                path = root / ("lecture." + extension)
                path.write_bytes(b"synthetic transport payload")
                stat = path.stat()
                key = videos.identity(path.name)
                metadata[key] = {"codec": "h264" if extension == "mp4" else "rv40", "pixelFormat": "yuv420p", "audioCodec": "aac", "size": stat.st_size, "mtime": stat.st_mtime_ns, "playbackState": "pending"}
            (root / "support.doc").write_bytes(b"document")
            videos.atomic_json(cache / "metadata.json", metadata)
            library = videos.Library(root, cache, base / "absent-catalog.json", playback_cache=playback)
            result = library.refresh()
            self.assertEqual(sum(len(course["episodes"]) for course in result["catalog"]["courses"]), 7)
            self.assertEqual(len(result["availableEpisodeIds"]), 1)
            self.assertEqual(len(result["preparingEpisodeIds"]), 6)
            key = videos.identity("lecture.rmvb")
            self.assertIsNone(library.video_path(key))
            target = playback / (key + ".mp4")
            target.write_bytes(b"verified derivative fixture")
            metadata[key].update(playbackCodec="h264", playbackState="ready", playbackSize=target.stat().st_size, playbackMtime=target.stat().st_mtime_ns)
            videos.atomic_json(cache / "metadata.json", metadata)
            library.scanned = None
            self.assertIn(key, library.refresh()["availableEpisodeIds"])
            self.assertEqual(library.video_path(key), target.resolve())
            (root / "lecture.rmvb").write_bytes(b"changed source")
            self.assertIsNone(library.video_path(key), "A source change invalidates its derivative")
            metadata[key]["playbackState"] = "failed"
            videos.atomic_json(cache / "metadata.json", metadata)
            library.scanned = None
            self.assertIn(key, library.refresh()["failedEpisodeIds"])

    @unittest.skipUnless(shutil.which("ffmpeg"), "FFmpeg is required for actual conversion")
    def test_real_conversion_and_verification_work_under_the_minimal_launchd_path(self):
        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory)
            source = base / "lecture.avi"
            ffmpeg, ffprobe = videos.media_tools().values()
            subprocess.run([ffmpeg, "-nostdin", "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=96x64:rate=12:duration=2", "-f", "lavfi", "-i", "sine=frequency=440:duration=2", "-c:v", "mpeg4", "-c:a", "libmp3lame", "-shortest", str(source)], check=True, capture_output=True)
            original = source.read_bytes()
            with patch.dict(os.environ, {"PATH": "/usr/bin:/bin:/usr/sbin:/sbin"}), patch.object(videos, "MEDIA_TOOL_DIRS", (Path(ffmpeg).parent, Path(ffprobe).parent)):
                info = {**videos.probe(source), "size": source.stat().st_size, "mtime": source.stat().st_mtime_ns}
                self.assertEqual(videos.playback_mode(source, info), "transcode")
                self.assertEqual(videos.make_playback(source, "v-" + "a" * 20, info, base), "h264")
                self.assertEqual(videos.probe(base / "playback" / ("v-" + "a" * 20 + ".mp4"))["audioCodec"], "aac")
            target = base / "playback" / ("v-" + "a" * 20 + ".mp4")
            self.assertTrue(videos.verified_copy(info, target))
            self.assertEqual(videos.probe(target)["audioCodec"], "aac")
            self.assertEqual(source.read_bytes(), original)
            self.assertFalse(list(target.parent.glob("*.partial.mp4")))


if __name__ == "__main__":
    unittest.main()
