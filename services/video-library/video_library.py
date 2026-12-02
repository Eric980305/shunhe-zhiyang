"""Read-only, seekable access to the owner's video drive; no business API state."""

from __future__ import annotations

import argparse
import fcntl
import hashlib
import json
import math
import mimetypes
import os
import re
import shutil
import signal
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from functools import partial
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

REPO = Path(__file__).resolve().parents[2]
CLIENT = REPO / "mobile"
ROOT = Path(os.environ.get("WELLNESS_VIDEO_ROOT", "/Volumes/OutSpace/yangsheng"))
PLAYBACK = Path(os.environ.get("WELLNESS_VIDEO_PLAYBACK", "/Volumes/OutSpace/yangsheng-playback"))
COLLECTION = "yangsheng-v1"
CACHE = Path(os.environ.get("WELLNESS_VIDEO_CACHE", str(REPO / "var/cache/video-library")))
BUNDLED_CATALOG = CLIENT / "common/learning-catalog.json"
CATALOG = CACHE / "catalog.json"
POSTER_SELECTIONS = Path(__file__).with_name("poster-selections.json")
VIDEO_EXTENSIONS = {".mp4", ".m4v", ".mov", ".webm", ".rmvb", ".rm", ".avi", ".flv", ".mkv", ".wmv", ".mpeg", ".mpg", ".ts", ".vob", ".3gp", ".asf", ".mts"}
MEDIA_TOOL_DIRS = (Path("/opt/homebrew/bin"), Path("/usr/local/bin"))
CATEGORY_STAGE = {"basics": "foundations", "daily": "everyday", "diet": "everyday", "practice": "everyday", "classics": "classics", "topics": "further", "stories": "further"}
# Source folder numbers identify series, not the pedagogical order.
# code, id, category, title, English title, seal, lecturer
COURSE_PLAN = [
    ("138", "neijing-bj1", "basics", "黄帝内经·第一部", "Inner Canon: Part One", "启", ""),
    ("139", "neijing-bj2", "basics", "黄帝内经·第二部", "Inner Canon: Part Two", "理", ""),
    ("222", "neijing-bj3", "basics", "黄帝内经·第三部", "Inner Canon: Part Three", "知", "翟双庆"),
    ("090", "bagang-ni", "basics", "八纲辨证", "Eight-Principle Differentiation", "纲", "倪海厦"),
    ("271", "healthy-sleep", "daily", "睡出健康来", "Understanding Healthy Sleep", "眠", "赵之心"),
    ("311", "constitution", "daily", "改善你的体质", "Understanding Constitution", "养", ""),
    ("178", "wellness-prevention", "daily", "养生防病中医谈", "Chinese Medicine and Everyday Wellness", "常", "金宏柱"),
    ("300", "seasonal-wellness", "daily", "四季养生", "Wellness Through the Seasons", "时", ""),
    ("164", "summer-wellness", "daily", "夏季讲养生", "Summer Wellness Lectures", "夏", "王恒"),
    ("288", "spring-wellness", "daily", "四季养生·春季", "Spring Wellness Lectures", "春", "朱鹤亭"),
    ("289", "autumn-winter", "daily", "四季养生·秋冬", "Autumn and Winter Wellness", "冬", "朱鹤亭"),
    ("268", "seasonal-methods", "daily", "季节养生法", "Seasonal Wellness Perspectives", "节", "赵之心"),
    ("293", "wellness-compendium", "daily", "中华养生宝典", "Chinese Wellness Collection", "养", ""),
    ("215", "table-herbs", "diet", "餐桌上的中药", "Traditional Ingredients at the Table", "食", "王宪龄"),
    ("307", "food-vitality", "diet", "吃出活力与健康", "Food and Everyday Vitality", "膳", ""),
    ("292", "traditional-meals", "diet", "中华传世养生药膳", "Traditional Food and Herbal Meals", "膳", ""),
    ("308", "alcohol-talk", "diet", "喝酒与解酒", "Lectures on Alcohol", "饮", "陈效亮"),
    ("270", "healthy-movement", "practice", "如何运动才健康", "Understanding Healthy Movement", "动", "赵之心"),
    ("249", "zhongli-essentials", "practice", "养生秘籍·精编版", "Selected Wellness Lectures", "练", "中里巴人"),
    ("250", "zhongli-movement", "practice", "求医不如求己·动作篇", "Self-Care Lectures: Movements", "行", "中里巴人"),
    ("251", "zhongli-self-care", "practice", "求医不如求己", "Self-Care Lecture Series", "养", "中里巴人"),
    ("252", "zhongli-mind", "practice", "万药心药医", "Mind and Wellness Lectures", "心", "中里巴人"),
    ("299", "cheng-wellness", "practice", "百年程氏养生经", "Cheng Family Wellness Lectures", "经", ""),
    ("309", "moxa-lectures", "practice", "养生有艾更健康", "Moxibustion Lecture Series", "艾", "汤立新"),
    ("065", "neijing-ni", "classics", "黄帝内经·人纪", "Inner Canon: Classical Lectures", "内", "倪海厦"),
    ("066", "bencao-ni", "classics", "神农本草经·人纪", "Shennong Materia Medica Lectures", "草", "倪海厦"),
    ("067", "shanghan-ni", "classics", "伤寒论·人纪", "Treatise on Cold Damage Lectures", "寒", "倪海厦"),
    ("077", "jingui-ni", "classics", "金匮要略·人纪", "Golden Cabinet Lectures", "匮", "倪海厦"),
    ("179", "anxiety-seminar", "topics", "老年焦虑障碍", "Late-Life Anxiety Seminar", "研", "张建新"),
    ("194", "depression-seminar", "topics", "抑郁症中西医诊治进展", "Depression Research Seminar", "研", "沈小珩"),
    ("196", "stroke-seminar", "topics", "中医药防治中风及进展", "Stroke Research Seminar", "研", "夏韵"),
    ("197", "oncology-seminar", "topics", "中医治疗肿瘤的优势及前景", "Traditional Medicine and Oncology Seminar", "研", "李培训"),
    ("198", "dementia-seminar", "topics", "中医药治疗老年痴呆的研究进展", "Dementia Research Seminar", "研", "颜乾麟"),
    ("135", "great-physicians", "stories", "大国医", "Great Physicians", "史", "百家讲坛"),
    ("136", "tcm-cultural-stories", "stories", "千古中医故事", "Stories from Chinese Medical History", "医", "百家讲坛"),
    ("137", "yijing-mysteries", "stories", "易经的奥秘", "Perspectives on the Book of Changes", "易", ""),
    ("298", "wellness-culture", "stories", "养身体生财气", "Wellness and Prosperity: Cultural Lectures", "文", "赵晓声"),
]
CATEGORY_DESCRIPTIONS = {
    "basics": ("先理解基础概念，再循原集序学习。", "Begin with key concepts, then follow the original lesson order."),
    "daily": ("围绕起居、季节与日常养护的原系列讲座。", "Source lectures on daily routines, seasons and everyday wellness."),
    "diet": ("围绕食材与饮食文化的原系列讲座。", "Source lectures on ingredients, food traditions and dietary perspectives."),
    "practice": ("运动与传统调养主题讲座，按自身情况量力学习。", "Lectures on movement and traditional practices; respect your own limits."),
    "classics": ("经典长课分段研读，建议先完成基础学习。", "Study the classical lectures in groups after building a foundation."),
    "topics": ("专题学术讲座，反映讲授时的观点与研究进展。", "Specialist seminars reflecting the views and research of their recording period."),
    "stories": ("中医历史与传统文化拓展，保留原讲座观点。", "Optional medical history and cultural lectures, preserving the speakers' perspectives."),
}
COURSES = {}
for _rank, (_code, _id, _category, _title, _english, _mark, _teacher) in enumerate(COURSE_PLAN):
    COURSES[_code] = {"id": _id, "category": _category, "title": _title, "titleEn": _english,
        "description": CATEGORY_DESCRIPTIONS[_category][0], "descriptionEn": CATEGORY_DESCRIPTIONS[_category][1],
        "mark": _mark, "language": "Mandarin", "rank": _rank, "stage": CATEGORY_STAGE[_category], "teacher": _teacher}

CHINESE_DIGITS = {c: i for i, c in enumerate("零一二三四五六七八九")}


def chinese_number(value):
    if value.isdigit():
        return int(value)
    total = current = 0
    for char in value.replace("两", "二").replace("〇", "零"):
        if char in CHINESE_DIGITS:
            current = CHINESE_DIGITS[char]
        elif char in "十百千":
            total += (current or 1) * {"十": 10, "百": 100, "千": 1000}[char]
            current = 0
        else:
            return None
    return total + current


def source_number(name):
    stem = Path(name).stem
    for pattern in [r"^\s*(\d{1,3})(?=\D|$)", r"第\s*([\d零〇一二两三四五六七八九十百千]+)\s*[集期课讲]", r"部[）)]\s*(\d{1,3})(?=\s)", r"[-_]([0-9]{1,3})$", r"[（(](\d{1,3})[）)]$", r"(?:本草|伤寒论|金匮|内经)(\d{1,3})[（(]", r"[A-Za-z\u4e00-\u9fff](\d{1,3})(?:i|_[a-z]{3,6})?$"]:
        match = re.search(pattern, stem)
        if match:
            return chinese_number(match[1])
    return None


def clean_title(name):
    title = Path(name).stem
    title = re.sub(r"\s*6\s*0\s*0\s*-\s*6\s*0\s*0\s*\.\s*c\s*o\s*m\s*$", "", title, flags=re.IGNORECASE)
    title = re.sub(r"^\s*\d+\s*(?:[.、．]\s*|\s+)", "", title)
    title = re.sub(r"^《(?:中医故事|Lily寻医)》\s*第\s*\d+\s*集\s*", "", title)
    return title.strip(" _.-") or Path(name).stem


def natural_key(text):
    return tuple((0, int(part)) if part.isdigit() else (1, part.casefold()) for part in re.split(r"(\d+)", text))


def episode_key(path):
    # Editorial order is used only where the source provides no complete sequence.
    topic_orders = {
        "249": ["动作要领", "养生保健方法", "地板上", "夏季驱寒", "任督", "最强补肾", "求医不如求己(下)"],
        "250": ["（动作篇）", "金鸡独立", "跪膝", "撞丹田", "铜头撞树"],
        "292": ["春补", "夏补", "秋补", "冬补", "养肝", "健脾", "益肺", "补肾", "饮茶"],
        "299": ["百会", "风穴", "大椎", "肩井", "华佗夹脊", "膻中", "神阙", "内外关"],
    }
    prefix = re.match(r"^【(\d+)】", path.parent.name)
    if prefix and prefix[1] in topic_orders:
        order = topic_orders[prefix[1]]
        rank = next((i for i, token in enumerate(order) if token in path.stem), len(order))
        return (-1, rank, natural_key(path.name))
    number = source_number(path.name)
    if number is not None:
        return (0, number, natural_key(path.name))
    part = re.search(r"[（(]\s*([上中下])\s*[）)]", path.stem)
    if part:
        return (1, "上中下".index(part[1]), natural_key(path.name))
    # These source files are unnumbered. Place concepts before diagnosis.
    ranks = [("阴和阳", 0), ("望闻问切", 1), ("按时吃饭", 2), ("吃水果", 3), ("午休", 4), ("高血压", 5)]
    if "河洛" in str(path.parent):
        for token, rank in ranks:
            if token in path.stem:
                return (2, rank, natural_key(path.name))
    return (3, 0, natural_key(path.name))


def identity(relative):
    return "v-" + hashlib.sha256(relative.encode("utf-8")).hexdigest()[:20]


def scan(root):
    """Resolve and contain paths before indexing; no arbitrary file routes."""
    root = root.resolve()
    groups = {}
    if not root.is_dir():
        return groups
    for path in root.rglob("*"):
        if path.suffix.lower() not in VIDEO_EXTENSIONS or any(part.startswith(".") for part in path.relative_to(root).parts):
            continue
        try:
            resolved = path.resolve(strict=True)
            if not resolved.is_relative_to(root) or not resolved.is_file():
                continue
            relative = path.relative_to(root)
            # The collection's actual course folder may be under one wrapper.
            folder = next((part for part in relative.parts[:-1] if re.match(r"^(?:【\d+】|\d+[、.])", part)), relative.parts[0])
            if folder == relative.parts[0] and len(relative.parts) == 2 and "扁鹊" in path.name:
                folder = "00、扁鹊故事"
            groups.setdefault(folder, []).append((path, identity(relative.as_posix())))
        except OSError:
            continue
    return groups


def media_tool(name):
    """Resolve installed tools even under launchd's minimal, non-shell PATH."""
    if name not in {"ffmpeg", "ffprobe"}:
        raise ValueError("Unsupported video tool: " + name)
    found = shutil.which(name)
    candidates = ([Path(found)] if found else []) + [folder / name for folder in MEDIA_TOOL_DIRS]
    for candidate in candidates:
        if candidate.is_file() and os.access(candidate, os.X_OK):
            return str(candidate.resolve())
    raise FileNotFoundError("Required video tool not found: " + name + " (checked PATH and Homebrew locations)")


def media_tools():
    return {name: media_tool(name) for name in ("ffmpeg", "ffprobe")}


def probe(path):
    result = subprocess.run([media_tool("ffprobe"), "-v", "error", "-show_entries", "format=duration,format_name:stream=codec_type,codec_name,width,height,pix_fmt,duration", "-of", "json", str(path)], capture_output=True, text=True, errors="replace", timeout=45, check=True)
    data = json.loads(result.stdout)
    video = next(stream for stream in data["streams"] if stream["codec_type"] == "video")
    audio = next((stream for stream in data["streams"] if stream["codec_type"] == "audio"), {})
    duration = float(data["format"].get("duration") or video.get("duration") or 0)
    if not math.isfinite(duration) or duration <= 0:
        raise ValueError("No finite video duration")
    return {"duration": round(duration, 3), "width": video["width"], "height": video["height"], "codec": video["codec_name"],
        "pixelFormat": video.get("pix_fmt", ""), "audioCodec": audio.get("codec_name", ""), "container": data["format"].get("format_name", "")}


def playback_mode(path, info):
    video_ok = info.get("codec") == "h264" and info.get("pixelFormat", "yuv420p") in {"yuv420p", "yuvj420p"}
    if path.suffix.lower() in {".mp4", ".m4v"} and video_ok and info.get("audioCodec", "aac") in {"aac", ""}:
        return "direct"
    return "remux" if video_ok else "transcode"


def read_json(path, fallback):
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError):
        return fallback


def atomic_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")
    temporary.replace(path)


def assemble(groups, metadata):
    courses, paths = [], {}
    for folder, files in groups.items():
        prefix = re.match(r"^[【\[]?(\d+)", folder)
        code = prefix[1] if prefix else ""
        details = COURSES.get(code) or {"id": "series-" + hashlib.sha256(folder.encode()).hexdigest()[:12], "category": "topics", "title": folder, "titleEn": "Additional source lectures", "description": "按原文件顺序学习。", "descriptionEn": "Study in the original source sequence.", "mark": "学", "language": "Mandarin", "rank": 999, "stage": "further", "teacher": ""}
        episodes = []
        chapters = {"中医基础理论": 0, "中药概论": 1, "中药炮制应用": 2, "中药临床应用": 3, "中医临床简介": 4}
        for path, video_id in sorted(files, key=lambda item: (chapters.get(item[0].parent.name, 0), episode_key(item[0]))):
            stat = path.stat()
            cached = metadata.get(video_id, {})
            valid = cached.get("size") == stat.st_size and cached.get("mtime") == stat.st_mtime_ns
            number = None if code in {"249", "250", "292", "299"} else source_number(path.name)
            title = clean_title(path.name)
            if re.fullmatch(r"\d+|[A-Za-z]+\d+i?", title) or title.startswith("B010"):
                title = details["title"] + (f" · 原片{number:02d}" if number is not None else " · " + title)
            kind = cached.get("contentKind", "lecture") if valid else "lecture"
            if kind == "disc-menu":
                title = "光盘导览" + (f" · 原片{number:02d}" if number is not None else "")
            chapter = path.parent.name if path.parent.name in chapters else ""
            if details["category"] == "classics" and len(files) >= 40 and number is not None:
                begin = ((number - 1) // 10) * 10 + 1
                chapter = f"原序 {begin:02d}–{min(begin + 9, len(files)):02d}"
            part = re.search(r"[（(]\s*([上中下])\s*[）)]", path.stem)
            episodes.append({"id": video_id, "title": title, "sourceNumber": number, "part": part[1] if part else "", "chapter": chapter, "contentKind": kind,
                **({key: cached[key] for key in ("duration", "width", "height", "codec") if key in cached} if valid else {})})
            paths[video_id] = path
        courses.append({**details, "episodes": episodes, "discMenus": sum(episode["contentKind"] == "disc-menu" for episode in episodes), "supplementCount": len(list(files[0][0].parent.glob("*.doc"))) if files else 0})
    courses.sort(key=lambda course: (course["rank"], course["title"]))
    return {"version": 1, "collection": COLLECTION, "courses": courses}, paths


def frame_score(path):
    """Reject flat/black/white frames; favor structured, readable interior scenes."""
    raw = subprocess.run([media_tool("ffmpeg"), "-nostdin", "-v", "error", "-i", str(path), "-vf", "scale=96:72,format=gray", "-frames:v", "1", "-f", "rawvideo", "-"], capture_output=True, check=True, timeout=10).stdout
    count = len(raw)
    if not count:
        return -100
    hist = [raw.count(value) for value in range(256)]
    entropy = -sum((n / count) * math.log2(n / count) for n in hist if n)
    extreme = (sum(hist[:20]) + sum(hist[240:])) / count
    mean = sum(raw) / count
    deviation = math.sqrt(sum(n * (value - mean) ** 2 for value, n in enumerate(hist)) / count)
    return entropy + min(deviation, 65) / 40 - extreme * 3


def make_poster(path, video_id, metadata, cache, force=False, selected_time=None):
    poster = cache / "posters" / (video_id + ".jpg")
    if poster.is_file() and not force and (selected_time is None or metadata.get("posterTime") == selected_time):
        return metadata.get("posterTime")
    duration = metadata["duration"]
    candidates = []
    poster.parent.mkdir(parents=True, exist_ok=True)
    times = [selected_time] if selected_time is not None else [duration * fraction for fraction in (0.18, 0.37, 0.56)]
    for index, second in enumerate(times + [0]):
        second = max(0, min(duration - 0.1, second))
        candidate = poster.with_name(video_id + f"-candidate-{index}.jpg")
        try:
            subprocess.run([media_tool("ffmpeg"), "-nostdin", "-v", "error", "-threads", "1", "-ss", f"{second:.3f}", "-i", str(path), "-frames:v", "1", "-vf", "scale=480:480:force_original_aspect_ratio=decrease", "-q:v", "3", "-y", str(candidate)], check=True, timeout=45, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
            candidates.append((frame_score(candidate), second, candidate))
        except (subprocess.SubprocessError, OSError):
            candidate.unlink(missing_ok=True)
        if candidates and (selected_time is not None or index >= 2):
            break
    if not candidates:
        raise ValueError("No decodable poster frame")
    _, second, chosen = max(candidates)
    chosen.replace(poster)
    for _, _, candidate in candidates:
        candidate.unlink(missing_ok=True)
    return round(second, 3)


def verified_copy(info, target):
    try:
        stat = target.stat()
        return (info.get("playbackCodec") == "h264" and stat.st_size > 0
                and info.get("playbackSize") == stat.st_size
                and info.get("playbackMtime") == stat.st_mtime_ns)
    except OSError:
        return False


def conversion_command(path, target, mode):
    command = [media_tool("ffmpeg"), "-nostdin", "-v", "warning", "-threads", "2", "-fflags", "+genpts+discardcorrupt", "-i", str(path), "-map", "0:v:0", "-map", "0:a:0?"]
    command += ["-c:v", "copy"] if mode == "remux" else ["-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2", "-pix_fmt", "yuv420p", "-threads", "2"]
    return command + ["-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", "-y", str(target)]


def verify_playback(path, duration):
    info = probe(path)
    if (info["codec"] != "h264" or info["pixelFormat"] not in {"yuv420p", "yuvj420p"}
            or info["audioCodec"] not in {"aac", ""}
            or abs(info["duration"] - duration) > max(2, duration * .01)):
        raise ValueError("Compatibility output failed codec/duration verification")
    for fraction in [0, .5, .9]:
        result = subprocess.run([media_tool("ffmpeg"), "-nostdin", "-v", "error", "-xerror", "-threads", "1", "-ss", str(info["duration"] * fraction), "-i", str(path), "-t", "1", "-map", "0:v:0", "-map", "0:a:0?", "-f", "null", "-", "-progress", "pipe:1"], check=True, timeout=60, capture_output=True, text=True, errors="replace")
        frames = [int(value) for value in re.findall(r"^frame=(\d+)$", result.stdout, re.MULTILINE)]
        if not frames or max(frames) == 0:
            raise ValueError("Compatibility output contains no decodable frames at a checked position")
    return info


def make_playback(path, video_id, metadata, cache, force=False, playback_cache=None):
    """Commit a complete, verified MP4; source files are always read-only."""
    mode = playback_mode(path, metadata)
    if mode == "direct":
        metadata["playbackState"] = "ready"
        return metadata["codec"]
    target = (playback_cache or cache / "playback") / (video_id + ".mp4")
    if not force and verified_copy(metadata, target):
        metadata["playbackState"] = "ready"
        return "h264"
    target.parent.mkdir(parents=True, exist_ok=True)
    reserve = max(path.stat().st_size * 2, metadata["duration"] * 180000) + 2 * 1024**3
    if shutil.disk_usage(target.parent).free < reserve:
        raise OSError("Insufficient free space in the external playback cache")
    temporary = target.with_suffix(".partial.mp4")
    try:
        warning = ""
        for attempt in ([mode, "transcode"] if mode == "remux" else [mode]):
            result = subprocess.run(conversion_command(path, temporary, attempt), stdout=subprocess.DEVNULL,
                stderr=subprocess.PIPE, timeout=max(600, metadata["duration"] * 4), check=False)
            warning = result.stderr.decode("utf-8", errors="replace")[-6000:]
            try:
                if result.returncode:
                    raise ValueError("FFmpeg conversion failed: " + warning[-2500:])
                verify_playback(temporary, metadata["duration"])
                break
            except (ValueError, subprocess.SubprocessError):
                if attempt == "transcode":
                    raise
        current = path.stat()
        if current.st_size != metadata["size"] or current.st_mtime_ns != metadata["mtime"]:
            raise ValueError("Source changed during conversion; output was not committed")
        temporary.replace(target)
        stat = target.stat()
        metadata.update(playbackCodec="h264", playbackState="ready", playbackSize=stat.st_size, playbackMtime=stat.st_mtime_ns)
        if warning:
            metadata["conversionWarnings"] = warning
        metadata.pop("conversionError", None)
    finally:
        temporary.unlink(missing_ok=True)
    return "h264"


def index_library(root=ROOT, cache=CACHE, catalog_path=CATALOG, posters=True, playback_cache=None):
    if not root.is_dir():
        raise ValueError("Video volume is not mounted; previous catalog was preserved.")
    old = read_json(cache / "metadata.json", {})
    selections = read_json(POSTER_SELECTIONS, {})
    annotations = read_json(cache.parents[1] / "ops/learning-videos/content-annotations.json", {})
    groups = scan(root)
    all_files = [item for files in groups.values() for item in files]
    metadata, failures = dict(old), []
    playback_cache = playback_cache or cache / "playback"

    def inspect(item):
        path, video_id = item
        stat = path.stat()
        info = dict(old.get(video_id, {}))
        changed = info.get("size") != stat.st_size or info.get("mtime") != stat.st_mtime_ns
        if changed or "audioCodec" not in info:
            info = {**probe(path), "size": stat.st_size, "mtime": stat.st_mtime_ns}
        annotation = annotations.get(video_id, {})
        if annotation.get("sourceSize") == info["size"] and annotation.get("sourceMtime") == info["mtime"]:
            info["contentKind"] = annotation["contentKind"]
        else:
            info.pop("contentKind", None)
        mode = playback_mode(path, info)
        info["playbackMode"] = mode
        if mode == "direct" or verified_copy(info, playback_cache / (video_id + ".mp4")):
            info["playbackState"] = "ready"
        elif info.get("playbackState") != "failed":
            info["playbackState"] = "pending"
        if posters:
            selection = selections.get(video_id, {})
            second = selection.get("seconds")
            valid = (selection.get("sourceSize") == info["size"] and selection.get("sourceDuration") == info["duration"]
                     and isinstance(second, (int, float)) and math.isfinite(second) and 0 <= second < info["duration"])
            try:
                info["posterTime"] = make_poster(path, video_id, info, cache, force=changed, selected_time=second if valid else None)
                info.pop("posterError", None)
            except (OSError, ValueError, KeyError, TypeError, StopIteration, subprocess.SubprocessError) as error:
                info["posterError"] = str(error)[:1000]
        return video_id, info

    from concurrent.futures import as_completed
    with ThreadPoolExecutor(max_workers=3) as pool:
        futures = {pool.submit(inspect, item): item for item in all_files}
        for i, future in enumerate(as_completed(futures), 1):
            item = futures[future]
            try:
                video_id, info = future.result()
                metadata[video_id] = info
            except (OSError, ValueError, KeyError, TypeError, StopIteration, subprocess.SubprocessError) as error:
                metadata[item[1]] = {"size": item[0].stat().st_size, "mtime": item[0].stat().st_mtime_ns, "playbackState": "failed", "conversionError": str(error)[:2000]}
                failures.append({"path": str(item[0].relative_to(root)), "error": str(error)[:2000]})
            if i % 25 == 0:
                atomic_json(cache / "metadata.json", metadata)
                print(f"Indexed {i}/{len(all_files)} videos", flush=True)
    atomic_json(cache / "metadata.json", metadata)
    catalog, _ = assemble(groups, metadata)
    atomic_json(catalog_path, catalog)
    result = {"courses": len(catalog["courses"]), "videos": len(all_files), "failures": failures}
    atomic_json(cache / "index-result.json", result)
    print(json.dumps(result, ensure_ascii=False), flush=True)
    return result


def priority_courses(cache, catalog):
    data = read_json(cache / "preparation-priority.json", {})
    allowed = {course["id"] for course in catalog.get("courses", [])}
    requested = data.get("courses", []) if isinstance(data, dict) and data.get("collection") == COLLECTION else []
    return list(dict.fromkeys(item for item in requested if isinstance(item, str) and item in allowed)) if isinstance(requested, list) else []


def prioritize_course(course_id, cache=CACHE, catalog_path=CATALOG):
    catalog = read_json(catalog_path, {})
    if catalog.get("collection") != COLLECTION or not any(course.get("id") == course_id for course in catalog.get("courses", [])):
        raise ValueError("Unknown course in the current video collection: " + course_id)
    courses = [course_id] + [item for item in priority_courses(cache, catalog) if item != course_id]
    atomic_json(cache / "preparation-priority.json", {"collection": COLLECTION, "courses": courses, "updatedAt": time.time()})
    return {"priorityCourse": course_id, "priorityCourses": courses, "takesEffect": "before the next file in a priority-aware worker"}


def preparation_order(catalog, metadata, priorities):
    rows = [(course["id"], episode) for course in catalog["courses"] for episode in course["episodes"]]
    ranks = {course_id: index for index, course_id in enumerate(priorities)}
    def rank(row):
        course_id, episode = row
        if course_id in ranks:
            return (0, ranks[course_id], episode.get("contentKind") == "disc-menu")
        return (1, 0, metadata.get(episode["id"], {}).get("playbackMode") != "remux")
    # Stable sorting keeps the original lesson order; disc menus remain included.
    return [episode["id"] for _, episode in sorted(rows, key=rank)]


def prepare_library(root, cache, catalog_path, playback_cache, retry_failed=False):
    """A resumable, single-worker conversion queue independent of HTTP requests."""
    if playback_cache.resolve().is_relative_to(root.resolve()):
        raise ValueError("Playback cache must be outside the read-only source directory")
    if not root.is_dir():
        return  # An absent drive is not a process-health failure.
    playback_cache.mkdir(parents=True, exist_ok=True)
    index_library(root, cache, catalog_path, True, playback_cache)
    metadata = read_json(cache / "metadata.json", {})
    catalog, paths = assemble(scan(root), metadata)
    ordered = [episode["id"] for course in catalog["courses"] for episode in course["episodes"]]
    remaining = set(ordered)
    report = {"collection": COLLECTION, "total": len(ordered), "completed": 0, "failed": [], "current": None}
    while remaining:
        priorities = priority_courses(cache, catalog)
        video_id = next(key for key in preparation_order(catalog, metadata, priorities) if key in remaining)
        remaining.remove(video_id)
        report["priorityCourses"] = priorities
        path = paths[video_id]
        info = metadata[video_id]
        if info.get("playbackState") == "failed" and not retry_failed:
            report["failed"].append({"path": str(path.relative_to(root)), "error": info.get("conversionError", "Source inspection failed")})
            continue
        if not root.is_dir():
            break
        report["current"] = str(path.relative_to(root))
        atomic_json(cache / "preparation.json", report)
        try:
            if info.get("playbackMode") != "direct" and not verified_copy(info, playback_cache / (video_id + ".mp4")):
                print("Preparing " + report["current"], flush=True)
                info["playbackCodec"] = make_playback(path, video_id, info, cache, playback_cache=playback_cache)
            report["completed"] += 1
        except OSError as error:
            report["blocked"] = str(error)
            break
        except (ValueError, KeyError, TypeError, StopIteration, subprocess.SubprocessError) as error:
            if not root.is_dir():
                report["blocked"] = "Source volume became unavailable; unfinished videos remain pending"
                break
            info["playbackState"] = "failed"
            info["conversionError"] = str(error)[-3000:]
            report["failed"].append({"path": report["current"], "error": info["conversionError"]})
        atomic_json(cache / "metadata.json", metadata)
    report["current"] = None
    report["ready"] = sum(metadata[key].get("playbackState") == "ready" for key in ordered)
    report["pending"] = len(ordered) - report["ready"] - len(report["failed"])
    atomic_json(cache / "preparation.json", report)
    print(json.dumps(report, ensure_ascii=False), flush=True)


class Library:
    def __init__(self, root=ROOT, cache=CACHE, catalog=CATALOG, web_root=None, playback_cache=None):
        self.root, self.cache, self.web_root = root.resolve(), cache.resolve(), web_root.resolve() if web_root else None
        self.playback_cache = (playback_cache or self.cache / "playback").resolve()
        self.fallback = read_json(catalog, read_json(BUNDLED_CATALOG, {"version": 1, "collection": COLLECTION, "courses": []}))
        self.metadata = read_json(cache / "metadata.json", {})
        self.lock, self.scanned = threading.Lock(), None
        self.catalog, self.paths = self.fallback, {}
        self.ready_ids, self.failed_ids, self.pending_ids = [], [], []

    def refresh(self):
        with self.lock:
            now = time.monotonic()
            if self.scanned is None or now - self.scanned > 10:
                self.metadata = read_json(self.cache / "metadata.json", self.metadata)
                groups = scan(self.root)
                self.catalog, self.paths = assemble(groups, self.metadata) if self.root.is_dir() else (self.fallback, {})
                self.scanned = now
                self.ready_ids = [key for key in self.paths if self.resolved_video(key) is not None]
                ready = set(self.ready_ids)
                self.failed_ids = [key for key in self.paths if self.metadata.get(key, {}).get("playbackState") == "failed" and key not in ready]
                failed = set(self.failed_ids)
                self.pending_ids = [key for key in self.paths if key not in ready and key not in failed]
            return {"service": "wellness-learning-videos", "available": self.root.is_dir(), "catalog": self.catalog,
                "availableEpisodeIds": self.ready_ids, "preparingEpisodeIds": self.pending_ids, "failedEpisodeIds": self.failed_ids}

    def resolved_video(self, video_id):
        path = self.paths.get(video_id)
        if path:
            try:
                resolved = path.resolve(strict=True)
                if not resolved.is_relative_to(self.root) or not resolved.is_file():
                    return None
                info = self.metadata.get(video_id, {})
                stat = resolved.stat()
                current = info.get("size") == stat.st_size and info.get("mtime") == stat.st_mtime_ns
                if not current:
                    return None
                compatible = (self.playback_cache / (video_id + ".mp4")).resolve()
                if compatible.is_relative_to(self.playback_cache) and compatible.is_file() and verified_copy(info, compatible):
                    return compatible
                if playback_mode(resolved, info) == "direct":
                    return resolved
            except OSError:
                pass
        return None

    def video_path(self, video_id):
        self.refresh()
        return self.resolved_video(video_id)


def byte_range(value, size):
    if not value:
        return 0, size - 1
    match = re.fullmatch(r"bytes=(\d*)-(\d*)", value.strip())
    if not match or not any(match.groups()) or size <= 0:
        raise ValueError("Unsupported range")
    start, end = match.groups()
    if not start:
        suffix = int(end)
        if suffix <= 0:
            raise ValueError("Empty suffix")
        return max(0, size - suffix), size - 1
    start, end = int(start), min(int(end), size - 1) if end else size - 1
    if start >= size or start > end:
        raise ValueError("Unsatisfiable range")
    return start, end


class Handler(BaseHTTPRequestHandler):
    def __init__(self, *args, library, **kwargs):
        self.library = library
        super().__init__(*args, **kwargs)

    def log_message(self, *_):
        pass

    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Expose-Headers", "Content-Range, Accept-Ranges, Content-Length")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Range, Content-Type")
        self.end_headers()

    def do_HEAD(self):
        self.serve(head=True)

    def do_GET(self):
        self.serve(head=False)

    def serve(self, head):
        path = unquote(urlsplit(self.path).path)
        if path in {"/learning-api/health", "/learning-api/catalog"}:
            payload = {"service": "wellness-learning-videos", "status": "ok"} if path.endswith("/health") else self.library.refresh()
            data = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            if not head:
                self.wfile.write(data)
            return
        media = re.fullmatch(r"/learning-media/(v-[0-9a-f]{20})\.mp4", path)
        poster = re.fullmatch(r"/learning-posters/(v-[0-9a-f]{20})\.jpg", path)
        if media:
            target = self.library.video_path(media[1])
            if target:
                self.send_file(target, head, video=True)
                return
            self.send_error(404, "Video unavailable; check the mounted volume")
            return
        if poster:
            self.library.refresh()
            target = self.library.cache / "posters" / (poster[1] + ".jpg")
            if poster[1] in self.library.paths and target.is_file():
                self.send_file(target, head)
                return
            self.send_error(404)
            return
        if self.library.web_root:
            target = (self.library.web_root / (path.lstrip("/") or "index.html")).resolve()
            if target.is_relative_to(self.library.web_root) and target.is_file() and not any(part.startswith(".") for part in Path(path).parts):
                self.send_file(target, head)
                return
        self.send_error(404)

    def send_file(self, path, head, video=False):
        try:
            with path.open("rb") as file:
                size = path.stat().st_size
                range_header = self.headers.get("Range") if video else None
                try:
                    start, end = byte_range(range_header, size)
                except ValueError:
                    self.send_response(416)
                    self.send_header("Content-Range", f"bytes */{size}")
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return
                self.send_response(206 if range_header else 200)
                self.send_header("Content-Type", "video/mp4" if video else (mimetypes.guess_type(path.name)[0] or "application/octet-stream"))
                self.send_header("Content-Length", str(max(0, end - start + 1)))
                self.send_header("Cache-Control", "private, max-age=3600" if video or path.suffix == ".jpg" else "no-cache")
                if video:
                    self.send_header("Accept-Ranges", "bytes")
                    if range_header:
                        self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
                self.end_headers()
                if not head:
                    file.seek(start)
                    remaining = end - start + 1
                    while remaining > 0:
                        chunk = file.read(min(256 * 1024, remaining))
                        if not chunk:
                            break
                        self.wfile.write(chunk)
                        remaining -= len(chunk)
        except (BrokenPipeError, ConnectionResetError):
            pass  # Normal when seeking or changing episodes.
        except OSError:
            self.close_connection = True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("index", "prepare", "serve", "prioritize"))
    parser.add_argument("--root", type=Path, default=ROOT)
    parser.add_argument("--cache", type=Path, default=CACHE)
    parser.add_argument("--playback-cache", type=Path, default=PLAYBACK)
    parser.add_argument("--catalog", type=Path, default=CATALOG)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=18086)
    parser.add_argument("--web-root", type=Path, default=CLIENT / "unpackage/dist/build/h5")
    parser.add_argument("--no-posters", action="store_true")
    parser.add_argument("--prepare-media", choices=("on", "off"), default="off")
    parser.add_argument("--retry-failed", action="store_true")
    parser.add_argument("--course")
    args = parser.parse_args()
    if args.command == "prioritize":
        if not args.course:
            parser.error("prioritize requires --course")
        print(json.dumps(prioritize_course(args.course, args.cache, args.catalog), ensure_ascii=False))
        return
    if args.command in {"index", "prepare"}:
        args.cache.mkdir(parents=True, exist_ok=True)
        with (args.cache / "preparation.lock").open("a") as lock:
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                print("A media preparation job is already running; no duplicate was started.", flush=True)
                return
            if args.command == "index":
                index_library(args.root, args.cache, args.catalog, not args.no_posters, args.playback_cache)
            else:
                prepare_library(args.root, args.cache, args.catalog, args.playback_cache, args.retry_failed)
        return
    library = Library(args.root, args.cache, args.catalog, args.web_root, args.playback_cache)
    library.refresh()
    server = ThreadingHTTPServer((args.host, args.port), partial(Handler, library=library))
    worker = None
    if args.prepare_media == "on" and args.root.is_dir():
        worker = subprocess.Popen([sys.executable, str(Path(__file__).resolve()), "prepare", "--root", str(args.root),
            "--cache", str(args.cache), "--playback-cache", str(args.playback_cache), "--catalog", str(args.catalog)], start_new_session=True)
    def stop_server(*_):
        raise KeyboardInterrupt
    signal.signal(signal.SIGTERM, stop_server)
    print(f"Learning video service: http://{args.host}:{args.port}/#/pages/learning/learning", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
        if worker is not None and worker.poll() is None:
            os.killpg(worker.pid, signal.SIGTERM)
            try:
                worker.wait(timeout=10)
            except subprocess.TimeoutExpired:
                os.killpg(worker.pid, signal.SIGKILL)


if __name__ == "__main__":
    main()
