"""Read-only, workspace-confined terminal access for just-in-time context."""

from __future__ import annotations

import os
import re
import shlex
import signal
import subprocess
import threading
import time
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

from ..base import Tool


MAX_COMMAND_LENGTH = 4096
MAX_PIPELINE_STAGES = 8
MAX_TIMEOUT_SECONDS = 120.0
MAX_OUTPUT_BYTES = 10 * 1024 * 1024
READ_CHUNK_BYTES = 64 * 1024

TRUSTED_EXECUTABLE_DIRS = (
    Path("/bin"),
    Path("/usr/bin"),
    Path("/usr/sbin"),
    Path("/sbin"),
    Path("/usr/local/bin"),
    Path("/opt/homebrew/bin"),
)

ALLOWED_COMMANDS = {
    "cat",
    "cut",
    "df",
    "du",
    "echo",
    "egrep",
    "fgrep",
    "file",
    "find",
    "grep",
    "head",
    "ls",
    "pwd",
    "sort",
    "stat",
    "tail",
    "tr",
    "uniq",
    "wc",
    "whereis",
    "which",
}

_CONTROL_TOKENS = {"|", "||", "&", "&&", ";", ">", ">>", "<", "<<", "(", ")"}
_COMMAND_NAME = re.compile(r"^[A-Za-z0-9_.+-]+$")
_SENSITIVE_NAMES = {
    ".netrc",
    ".npmrc",
    ".pypirc",
    ".git-credentials",
}


class TerminalPolicyError(ValueError):
    """Raised when a command is outside the read-only terminal policy."""


class _BoundedOutput:
    """Drain process pipes while retaining only a bounded byte prefix."""

    def __init__(self, limit: int) -> None:
        self.limit = limit
        self.stdout = bytearray()
        self.stderr = bytearray()
        self.truncated = False
        self._retained = 0
        self._lock = threading.Lock()

    def read_stream(self, stream: Any, destination: str) -> None:
        try:
            while True:
                chunk = stream.read(READ_CHUNK_BYTES)
                if not chunk:
                    return
                with self._lock:
                    remaining = self.limit - self._retained
                    if remaining > 0:
                        retained = chunk[:remaining]
                        getattr(self, destination).extend(retained)
                        self._retained += len(retained)
                    if len(chunk) > remaining:
                        self.truncated = True
        finally:
            stream.close()


class TerminalTool(Tool):
    """Execute a small read-only command language inside one workspace."""

    name = "terminal"
    description = (
        "Explore files inside one configured workspace with validated read-only "
        "commands, bounded pipelines, and persistent directory navigation. "
        "Do not use &&, ;, redirects, substitutions, or write commands; issue "
        "separate calls or one permitted | pipeline."
    )

    def __init__(
        self,
        workspace: str | os.PathLike[str] = ".",
        timeout: float = 30.0,
        max_output_size: int = MAX_OUTPUT_BYTES,
        allow_cd: bool = True,
    ) -> None:
        if isinstance(timeout, bool) or not isinstance(timeout, (int, float)):
            raise TypeError("timeout must be a number.")
        if not 0 < float(timeout) <= MAX_TIMEOUT_SECONDS:
            raise ValueError(f"timeout must be within (0, {MAX_TIMEOUT_SECONDS}].")
        if isinstance(max_output_size, bool) or not isinstance(max_output_size, int):
            raise TypeError("max_output_size must be an integer.")
        if not 0 < max_output_size <= MAX_OUTPUT_BYTES:
            raise ValueError(f"max_output_size must be within [1, {MAX_OUTPUT_BYTES}].")
        if not isinstance(allow_cd, bool):
            raise TypeError("allow_cd must be a boolean.")

        root = Path(workspace).expanduser().resolve(strict=True)
        if not root.is_dir():
            raise NotADirectoryError(f"terminal workspace is not a directory: {root}")

        self.workspace = root
        self.current_dir = root
        self.timeout = float(timeout)
        self.max_output_size = max_output_size
        self.allow_cd = allow_cd
        self._lock = threading.RLock()

    @property
    def parameters(self) -> dict[str, Any]:
        return {
            "type": "object",
            "properties": {
                "command": {
                    "type": "string",
                    "description": (
                        "Read-only command or pipeline to execute inside the configured workspace."
                    ),
                }
            },
            "required": ["command"],
            "additionalProperties": False,
        }

    def run(self, parameters: Mapping[str, Any]) -> str:
        if not isinstance(parameters, Mapping):
            raise TypeError("parameters must be a mapping.")
        if set(parameters) != {"command"}:
            raise ValueError("terminal parameters must contain only 'command'.")
        command = parameters.get("command")
        if not isinstance(command, str):
            raise TypeError("command must be a string.")
        command = command.strip()
        if not command:
            raise ValueError("command must not be empty.")
        if len(command) > MAX_COMMAND_LENGTH:
            raise ValueError(f"command exceeds {MAX_COMMAND_LENGTH} characters.")

        with self._lock:
            try:
                stages = self._parse_pipeline(command)
                if stages[0][0] == "cd":
                    if len(stages) != 1:
                        raise TerminalPolicyError("cd cannot be used in a pipeline")
                    return self._handle_cd(stages[0][1:])
                validated = [self._validate_stage(stage) for stage in stages]
                return self._execute_pipeline(validated)
            except TerminalPolicyError as error:
                return f"❌ 命令被只读策略拒绝: {error}"

    def _parse_pipeline(self, command: str) -> list[list[str]]:
        if "\x00" in command or "\n" in command or "\r" in command:
            raise TerminalPolicyError("命令只能占一行")
        if "`" in command or "$(" in command or "${" in command:
            raise TerminalPolicyError("不允许命令替换或变量展开")

        try:
            lexer = shlex.shlex(command, posix=True, punctuation_chars="|&;<>()")
            lexer.whitespace_split = True
            lexer.commenters = ""
            tokens = list(lexer)
        except ValueError as error:
            raise TerminalPolicyError("命令引号不完整") from error

        stages: list[list[str]] = [[]]
        for token in tokens:
            if token == "|":
                if not stages[-1]:
                    raise TerminalPolicyError("管道阶段不能为空")
                stages.append([])
                continue
            if token in _CONTROL_TOKENS or any(char in token for char in "><;&"):
                raise TerminalPolicyError("不允许重定向或 shell 控制操作符")
            stages[-1].append(token)

        if not stages[-1]:
            raise TerminalPolicyError("管道阶段不能为空")
        if len(stages) > MAX_PIPELINE_STAGES:
            raise TerminalPolicyError(f"管道最多允许 {MAX_PIPELINE_STAGES} 个阶段")
        return stages

    def _validate_stage(self, stage: Sequence[str]) -> list[str]:
        command = stage[0]
        if command not in ALLOWED_COMMANDS:
            allowed = ", ".join(sorted(ALLOWED_COMMANDS | {"cd"}))
            raise TerminalPolicyError(f"不允许命令 {command!r}; 可用命令: {allowed}")

        args = list(stage[1:])
        validator = getattr(self, f"_validate_{command}", None)
        if validator is None and command in {"egrep", "fgrep"}:
            validator = self._validate_grep
        if validator is None:
            raise TerminalPolicyError(f"命令 {command!r} 尚无参数策略")
        validator(args)
        return [str(self._resolve_executable(command)), *args]

    def _resolve_executable(self, command: str) -> Path:
        for directory in TRUSTED_EXECUTABLE_DIRS:
            candidate = directory / command
            if candidate.is_file() and os.access(candidate, os.X_OK):
                resolved = candidate.resolve(strict=True)
                if any(resolved.is_relative_to(root.resolve()) for root in TRUSTED_EXECUTABLE_DIRS):
                    return resolved
        raise TerminalPolicyError(f"当前系统未安装受信任的命令 {command!r}")

    def _handle_cd(self, args: Sequence[str]) -> str:
        if not self.allow_cd:
            return "❌ cd 命令已禁用"
        if len(args) > 1:
            return "❌ cd 只接受一个目录参数"
        if not args:
            return f"当前目录: {self.current_dir}"

        raw = args[0]
        target = self.workspace if raw == "~" else self.current_dir / raw
        try:
            resolved = target.expanduser().resolve(strict=True)
            resolved.relative_to(self.workspace)
        except (FileNotFoundError, RuntimeError):
            return "❌ 目录不存在或无法解析"
        except ValueError:
            return "❌ 不允许访问工作目录外的路径"
        if not resolved.is_dir():
            return "❌ 目标不是目录"
        self.current_dir = resolved
        return f"✅ 切换到目录: {self.current_dir}"

    def _validate_pwd(self, args: list[str]) -> None:
        self._require_no_args("pwd", args)

    def _validate_echo(self, args: list[str]) -> None:
        if args[:1] == ["-e"]:
            raise TerminalPolicyError("echo -e 不在只读文本策略中")

    def _validate_which(self, args: list[str]) -> None:
        self._validate_command_names("which", args)

    def _validate_whereis(self, args: list[str]) -> None:
        self._validate_command_names("whereis", args)

    def _validate_ls(self, args: list[str]) -> None:
        paths = self._collect_flagged_paths(
            "ls", args, short_flags=set("laRhFd1"), long_flags={"--all"}
        )
        self._validate_paths(paths or ["."])

    def _validate_cat(self, args: list[str]) -> None:
        paths = self._collect_flagged_paths("cat", args, short_flags=set("bnsvET"))
        if not paths:
            return
        self._validate_paths(paths, allow_stdin=True)

    def _validate_head(self, args: list[str]) -> None:
        self._validate_head_or_tail("head", args)

    def _validate_tail(self, args: list[str]) -> None:
        self._validate_head_or_tail("tail", args)

    def _validate_find(self, args: list[str]) -> None:
        if not args:
            args.append(".")
        paths: list[str] = []
        index = 0
        while index < len(args) and not args[index].startswith("-"):
            paths.append(args[index])
            index += 1
        if not paths:
            raise TerminalPolicyError("find 必须显式指定工作区内的起始目录")
        self._validate_paths(paths)

        while index < len(args):
            option = args[index]
            if option == "-print":
                index += 1
                continue
            if option in {"-name", "-iname", "-path"}:
                index = self._consume_option_value("find", args, index)
                continue
            if option == "-type":
                index = self._consume_option_value("find", args, index)
                if args[index - 1] not in set("bcdflps"):
                    raise TerminalPolicyError("find -type 参数无效")
                continue
            if option in {"-mindepth", "-maxdepth"}:
                index = self._consume_option_value("find", args, index)
                if not args[index - 1].isdigit():
                    raise TerminalPolicyError(f"find {option} 需要非负整数")
                continue
            raise TerminalPolicyError(f"find 选项 {option!r} 不在只读策略中")

    def _validate_grep(self, args: list[str]) -> None:
        if not args:
            raise TerminalPolicyError("grep 缺少搜索模式")
        pattern_supplied = False
        recursive = False
        paths: list[str] = []
        index = 0
        while index < len(args):
            token = args[index]
            if token == "--":
                index += 1
                break
            if token == "-e":
                index = self._consume_option_value("grep", args, index)
                pattern_supplied = True
                continue
            if token.startswith("--include=") or token.startswith("--exclude=") or token.startswith(
                "--exclude-dir="
            ):
                index += 1
                continue
            if token.startswith("--max-count="):
                value = token.split("=", 1)[1]
                if not value.isdigit():
                    raise TerminalPolicyError("grep --max-count 需要非负整数")
                index += 1
                continue
            if token.startswith("-") and token != "-":
                flags = token[1:]
                if not flags or any(flag not in set("rnilcvHhEF") for flag in flags):
                    raise TerminalPolicyError(f"grep 选项 {token!r} 不在只读策略中")
                recursive = recursive or "r" in flags
                index += 1
                continue
            if not pattern_supplied:
                pattern_supplied = True
            else:
                paths.append(token)
            index += 1

        if index < len(args):
            if not pattern_supplied:
                pattern_supplied = True
                index += 1
            paths.extend(args[index:])
        if not pattern_supplied:
            raise TerminalPolicyError("grep 缺少搜索模式")
        self._validate_paths(paths, allow_stdin=True)
        if recursive:
            args.extend(
                [
                    "--exclude=.env",
                    "--exclude=.env.*",
                    "--exclude=*.pem",
                    "--exclude=*.key",
                    "--exclude=id_rsa*",
                    "--exclude=credentials*.json",
                    "--exclude=secrets*.json",
                ]
            )

    def _validate_wc(self, args: list[str]) -> None:
        paths = self._collect_flagged_paths("wc", args, short_flags=set("lwmcL"))
        self._validate_paths(paths, allow_stdin=True)

    def _validate_sort(self, args: list[str]) -> None:
        paths = self._collect_flagged_paths(
            "sort", args, short_flags=set("rnfuMbdi"), long_flags={"--reverse", "--unique"}
        )
        self._validate_paths(paths, allow_stdin=True)

    def _validate_uniq(self, args: list[str]) -> None:
        paths = self._collect_flagged_paths("uniq", args, short_flags=set("cdui"))
        if len(paths) > 1:
            raise TerminalPolicyError("uniq 的第二个文件参数会写入文件")
        self._validate_paths(paths, allow_stdin=True)

    def _validate_cut(self, args: list[str]) -> None:
        paths: list[str] = []
        index = 0
        selectors = 0
        while index < len(args):
            token = args[index]
            if token in {"-b", "-c", "-f", "-d"}:
                selectors += int(token in {"-b", "-c", "-f"})
                index = self._consume_option_value("cut", args, index)
                continue
            if token in {"-s", "--complement"}:
                index += 1
                continue
            if token.startswith("-") and token != "-":
                raise TerminalPolicyError(f"cut 选项 {token!r} 不在只读策略中")
            paths.append(token)
            index += 1
        if selectors != 1:
            raise TerminalPolicyError("cut 必须且只能指定 -b、-c 或 -f 之一")
        self._validate_paths(paths, allow_stdin=True)

    def _validate_tr(self, args: list[str]) -> None:
        operands = self._collect_flagged_paths("tr", args, short_flags=set("cds"))
        if not 1 <= len(operands) <= 2:
            raise TerminalPolicyError("tr 需要一个或两个字符集合参数")

    def _validate_file(self, args: list[str]) -> None:
        paths = self._collect_flagged_paths("file", args, short_flags=set("bih"))
        if not paths:
            raise TerminalPolicyError("file 需要文件参数")
        self._validate_paths(paths)

    def _validate_stat(self, args: list[str]) -> None:
        paths = self._collect_flagged_paths("stat", args, short_flags=set("Lf"))
        if not paths:
            raise TerminalPolicyError("stat 需要路径参数")
        self._validate_paths(paths)

    def _validate_du(self, args: list[str]) -> None:
        paths = self._collect_flagged_paths("du", args, short_flags=set("ahskd"))
        self._validate_paths(paths or ["."])

    def _validate_df(self, args: list[str]) -> None:
        paths = self._collect_flagged_paths("df", args, short_flags=set("hkiP"))
        self._validate_paths(paths or ["."])

    def _validate_head_or_tail(self, command: str, args: list[str]) -> None:
        paths: list[str] = []
        index = 0
        while index < len(args):
            token = args[index]
            if token in {"-n", "-c"}:
                index = self._consume_option_value(command, args, index)
                value = args[index - 1]
                if not re.fullmatch(r"[+-]?\d+", value):
                    raise TerminalPolicyError(f"{command} {token} 需要整数")
                continue
            if token.startswith("-") and token != "-":
                raise TerminalPolicyError(f"{command} 选项 {token!r} 不在只读策略中")
            paths.append(token)
            index += 1
        self._validate_paths(paths, allow_stdin=True)

    def _collect_flagged_paths(
        self,
        command: str,
        args: Sequence[str],
        *,
        short_flags: set[str],
        long_flags: set[str] | None = None,
    ) -> list[str]:
        paths: list[str] = []
        options_done = False
        for token in args:
            if token == "--" and not options_done:
                options_done = True
                continue
            if not options_done and token.startswith("--"):
                if token not in (long_flags or set()):
                    raise TerminalPolicyError(f"{command} 选项 {token!r} 不在只读策略中")
                continue
            if not options_done and token.startswith("-") and token != "-":
                flags = token[1:]
                if not flags or any(flag not in short_flags for flag in flags):
                    raise TerminalPolicyError(f"{command} 选项 {token!r} 不在只读策略中")
                continue
            paths.append(token)
        return paths

    def _validate_paths(self, paths: Sequence[str], *, allow_stdin: bool = False) -> None:
        for raw in paths:
            if raw == "-" and allow_stdin:
                continue
            if self._is_sensitive_path(raw):
                raise TerminalPolicyError("不允许访问凭据或密钥文件")
            candidate = Path(raw).expanduser()
            if not candidate.is_absolute():
                candidate = self.current_dir / candidate
            try:
                resolved = candidate.resolve(strict=True)
                relative = resolved.relative_to(self.workspace)
            except (FileNotFoundError, RuntimeError):
                raise TerminalPolicyError(f"路径不存在或无法解析: {raw!r}") from None
            except ValueError:
                raise TerminalPolicyError("不允许访问工作目录外的路径") from None
            if self._is_sensitive_path(str(relative)):
                raise TerminalPolicyError("不允许通过链接访问凭据或密钥文件")

    def _is_sensitive_path(self, raw: str) -> bool:
        for part in Path(raw).parts:
            lowered = part.lower()
            if lowered == ".env" or lowered.startswith(".env."):
                return True
            if lowered in _SENSITIVE_NAMES:
                return True
            if lowered.endswith((".pem", ".key")) or lowered.startswith("id_rsa"):
                return True
            if lowered.startswith(("credentials", "secrets")) and lowered.endswith(".json"):
                return True
        return False

    def _validate_command_names(self, command: str, args: Sequence[str]) -> None:
        if not args:
            raise TerminalPolicyError(f"{command} 需要命令名")
        if any(not _COMMAND_NAME.fullmatch(value) for value in args):
            raise TerminalPolicyError(f"{command} 只接受简单命令名")

    def _require_no_args(self, command: str, args: Sequence[str]) -> None:
        if args:
            raise TerminalPolicyError(f"{command} 不接受参数")

    def _consume_option_value(
        self, command: str, args: Sequence[str], index: int
    ) -> int:
        if index + 1 >= len(args):
            raise TerminalPolicyError(f"{command} 选项 {args[index]!r} 缺少参数")
        return index + 2

    def _execute_pipeline(self, stages: Sequence[Sequence[str]]) -> str:
        collector = _BoundedOutput(self.max_output_size)
        processes: list[subprocess.Popen[bytes]] = []
        threads: list[threading.Thread] = []
        previous_stdout: Any = None
        environment = {
            "HOME": str(self.workspace),
            "LANG": "C",
            "LC_ALL": "C",
            "PATH": os.pathsep.join(str(path) for path in TRUSTED_EXECUTABLE_DIRS),
        }

        try:
            for index, argv in enumerate(stages):
                process = subprocess.Popen(
                    argv,
                    cwd=self.current_dir,
                    env=environment,
                    stdin=previous_stdout if previous_stdout is not None else subprocess.DEVNULL,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.PIPE,
                    start_new_session=True,
                )
                if previous_stdout is not None:
                    previous_stdout.close()
                processes.append(process)
                previous_stdout = process.stdout

                if process.stderr is not None:
                    thread = threading.Thread(
                        target=collector.read_stream,
                        args=(process.stderr, "stderr"),
                        daemon=True,
                    )
                    thread.start()
                    threads.append(thread)

            final_stdout = processes[-1].stdout
            if final_stdout is not None:
                thread = threading.Thread(
                    target=collector.read_stream,
                    args=(final_stdout, "stdout"),
                    daemon=True,
                )
                thread.start()
                threads.append(thread)

            deadline = time.monotonic() + self.timeout
            while any(process.poll() is None for process in processes):
                if time.monotonic() >= deadline:
                    self._terminate_processes(processes)
                    for thread in threads:
                        thread.join(timeout=1.0)
                    return f"❌ 命令执行超时（超过 {self.timeout:g} 秒）"
                time.sleep(0.01)

            for thread in threads:
                thread.join(timeout=1.0)
        except OSError as error:
            self._terminate_processes(processes)
            return f"❌ 命令执行失败: {type(error).__name__}"

        stdout = collector.stdout.decode("utf-8", errors="replace")
        stderr = collector.stderr.decode("utf-8", errors="replace")
        output = stdout
        if stderr:
            output += f"\n[stderr]\n{stderr}"
        if collector.truncated:
            output += f"\n\n⚠️ 输出被截断（超过 {self.max_output_size} 字节）"

        return_code = processes[-1].returncode
        if return_code:
            output = f"⚠️ 命令返回码: {return_code}\n\n{output}"
        return output if output else "✅ 命令执行成功（无输出）"

    def _terminate_processes(self, processes: Sequence[subprocess.Popen[bytes]]) -> None:
        for process in processes:
            if process.poll() is not None:
                continue
            try:
                os.killpg(process.pid, signal.SIGKILL)
            except (ProcessLookupError, PermissionError):
                process.kill()
        for process in processes:
            try:
                process.wait(timeout=1.0)
            except subprocess.TimeoutExpired:
                process.kill()


__all__ = ["ALLOWED_COMMANDS", "TerminalPolicyError", "TerminalTool"]
