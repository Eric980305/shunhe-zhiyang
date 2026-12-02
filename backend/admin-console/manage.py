"""Open the admin page or maintain its shared wellness API service."""

import argparse
import json
import os
import plistlib
import re
import socket
import sqlite3
import subprocess
import sys
import time
import webbrowser
from pathlib import Path
from urllib.error import URLError
from urllib.request import ProxyHandler, build_opener

ROOT = Path(__file__).resolve().parent.parent
CONSOLE_ROOT = ROOT / "admin-console"
LABEL = "site.linkwise.wellness-backend"
PORT = 18085
LOCAL = f"http://127.0.0.1:{PORT}"
CONSOLE_URL = LOCAL + "/api/v1/admin/console"
VERSION = "1.5.0"


def fetch(path):
    try:
        with build_opener(ProxyHandler({})).open(LOCAL + path, timeout=2) as response:
            return json.loads(response.read(8192))
    except (OSError, URLError, ValueError):
        return None


def ready():
    health = fetch("/api/v1/health")
    return bool(
        health
        and health.get("service") == "wellness-backend"
        and health.get("status") == "ok"
    )


def settings():
    sys.path.insert(0, str(ROOT / "src"))
    from wellness_backend.config import load_settings

    return load_settings(project_root=ROOT)


def service():
    path = Path.home() / f"Library/LaunchAgents/{LABEL}.plist"
    job = plistlib.loads(path.read_bytes())
    if (
        job.get("Label") != LABEL
        or not job.get("KeepAlive")
        or job.get("ProgramArguments", [])[:4]
        != [
            str(ROOT / ".venv/bin/python"),
            "-m",
            "uvicorn",
            "wellness_backend.main:app",
        ]
    ):
        raise ValueError("托管服务与这个 wellness-backend 目录不匹配，未操作服务。")
    return job


def pid():
    process = subprocess.run(
        ["/bin/launchctl", "print", f"gui/{os.getuid()}/{LABEL}"],
        capture_output=True,
        text=True,
        check=False,
        timeout=5,
    )
    match = re.search(r"^\s*pid = (\d+)\s*$", process.stdout, re.MULTILINE)
    return int(match.group(1)) if not process.returncode and match else None


def idle():
    data = settings().project_root / "data/auth.sqlite3"
    with sqlite3.connect(data.as_uri() + "?mode=ro", uri=True, timeout=5) as db:
        tables = {
            row[0]
            for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")
        }
        for table in ("conversation_turns", "health_profile_updates"):
            if (
                table in tables
                and db.execute(
                    f"SELECT 1 FROM {table} WHERE state IN ('queued','running') LIMIT 1"
                ).fetchone()
            ):
                raise ValueError("有问诊任务正在处理，请完成后再重启；未发送退出信号。")


def wait_ready(previous_pid=None, policy=None, console_version=VERSION):
    deadline = time.monotonic() + 45
    while time.monotonic() < deadline:
        health = fetch("/api/v1/health")
        version = (
            fetch("/api/v1/admin/console/version.json") if console_version else None
        )
        if (
            health
            and health.get("status") == "ok"
            and health.get("service") == "wellness-backend"
            and (policy is None or health.get("skillPolicyVersion") == policy)
            and (
                console_version is None
                or version
                and version.get("version") == console_version
            )
            and (previous_pid is None or pid() not in (None, previous_pid))
        ):
            return
        time.sleep(0.5)
    raise ValueError("45 秒内未确认后台就绪。源码和数据已保留，请检查后台日志。")


def restart(console_version=VERSION):
    service()
    idle()
    previous = pid()
    if previous is None:
        raise ValueError("当前托管后台未运行，请先使用 start。")
    health = fetch("/api/v1/health")
    result = subprocess.run(
        ["/bin/launchctl", "kill", "SIGTERM", f"gui/{os.getuid()}/{LABEL}"],
        capture_output=True,
        text=True,
        check=False,
        timeout=5,
    )
    if result.returncode:
        raise ValueError("系统拒绝重启。请在你自己的终端执行本命令；未尝试其他信号。")
    wait_ready(
        previous, health.get("skillPolicyVersion") if health else None, console_version
    )


def start():
    if not ready():
        service()
        result = subprocess.run(
            ["/bin/launchctl", "kickstart", f"gui/{os.getuid()}/{LABEL}"],
            capture_output=True,
            text=True,
            check=False,
            timeout=5,
        )
        if result.returncode:
            raise ValueError(
                "未能启动已有服务。请先恢复托管服务，或用 serve 在前台运行。"
            )
        wait_ready()
    version = fetch("/api/v1/admin/console/version.json")
    if not version or version.get("version") != VERSION:
        raise ValueError(
            "后台已运行，管理界面尚未载入新版本。请执行 manage.py restart。"
        )
    info = fetch("/api/v1/support/info")
    if not info or not info.get("enabled"):
        raise ValueError("管理员尚未启用，请先执行 manage.py setup 指定已有账号。")


def setup(username):
    from dotenv import dotenv_values, set_key

    config = settings()
    name = username or input("请输入你现有的管理员账号用户名：").strip()
    database = config.project_root / "data/auth.sqlite3"
    with sqlite3.connect(database.as_uri() + "?mode=ro", uri=True, timeout=5) as db:
        db.row_factory = sqlite3.Row
        row = db.execute(
            "SELECT id,password_enabled,disabled_at FROM users WHERE username_key=?",
            (name.strip().casefold(),),
        ).fetchone()
    if row is None or not row["password_enabled"] or row["disabled_at"] is not None:
        raise ValueError("请选择已注册、未停用且可用用户名密码登录的账号。")
    if config.admin_user_id and config.admin_user_id != row["id"]:
        raise ValueError("已指定其他管理员，本命令不会替换现有身份。")
    path = ROOT / ".env"
    if path.is_symlink() or not path.is_file():
        raise ValueError("项目 .env 必须为已存在的普通文件。")
    job = service()
    override = job.get("EnvironmentVariables", {}).get("WELLNESS_ADMIN_USER_ID")
    manager = subprocess.run(
        ["/bin/launchctl", "getenv", "WELLNESS_ADMIN_USER_ID"],
        capture_output=True,
        text=True,
        check=False,
        timeout=5,
    ).stdout.strip()
    if override not in (None, row["id"]) or manager not in ("", row["id"]):
        raise ValueError("launchd 的管理员设置与所选账号冲突，请先移除该覆盖。")
    idle()
    if dotenv_values(path).get("WELLNESS_ADMIN_USER_ID") != row["id"]:
        set_key(str(path), "WELLNESS_ADMIN_USER_ID", row["id"], quote_mode="never")
        path.chmod(0o600)
        if dotenv_values(path).get("WELLNESS_ADMIN_USER_ID") != row["id"]:
            raise ValueError("管理员设置未写入，请检查项目配置。")
        if pid() is not None:
            restart()
    start()


def print_location():
    print(f"管理页面源码：{CONSOLE_ROOT}")
    print(f"运行环境：{ROOT / '.venv/bin/python'}")
    print(f"访问地址：{CONSOLE_URL}")
    print(f"共享 API 服务：{LABEL}，端口 {PORT}；问诊和管理页面共用一个进程")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "command",
        nargs="?",
        choices=("start", "status", "restart", "setup", "serve"),
        default="start",
    )
    parser.add_argument("--username")
    parser.add_argument("--no-open", action="store_true")
    args = parser.parse_args()
    try:
        print_location()
        if args.command == "status":
            print(
                json.dumps(
                    {
                        "backendRunning": ready(),
                        "consoleVersion": fetch("/api/v1/admin/console/version.json"),
                        "adminConfigured": bool(settings().admin_user_id),
                    },
                    ensure_ascii=False,
                )
            )
            return 0
        if args.command == "serve":
            try:
                with socket.create_connection(("127.0.0.1", PORT), timeout=1):
                    raise ValueError(
                        "18085 已有服务，未重复启动。查看界面请执行 start。"
                    )
            except (ConnectionRefusedError, TimeoutError):
                pass
            return subprocess.call(
                [
                    str(ROOT / ".venv/bin/python"),
                    "-m",
                    "uvicorn",
                    "wellness_backend.main:app",
                    "--host",
                    "127.0.0.1",
                    "--port",
                    str(PORT),
                    "--workers",
                    "1",
                ],
                cwd=ROOT,
            )
        if args.command == "setup":
            setup(args.username)
        elif args.command == "restart":
            restart()
        else:
            start()
        print("管理页面已就绪，无需单独启动网页服务。登录状态保留 7 天。")
        if not args.no_open:
            webbrowser.open(CONSOLE_URL)
    except (OSError, ValueError, sqlite3.Error, subprocess.SubprocessError) as error:
        print(str(error), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
