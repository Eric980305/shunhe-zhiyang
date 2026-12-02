from __future__ import annotations

import hashlib
import hmac
import json
import re
import secrets
import sqlite3
import time
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from uuid import uuid4

from .chat_images import purge_orphan_files
from .health_memory import HealthMemory

SESSION_SECONDS = 7 * 24 * 60 * 60
PASSWORD_ITERATIONS = 310_000
USERNAME_PATTERN = re.compile(r"^[\w-]{2,64}$", re.UNICODE)


def initial_nickname() -> str:
    """Generate display text; account uniqueness comes from the verified identity."""
    return (
        secrets.choice(("清风", "青山", "云间", "竹影", "溪畔", "暖阳", "南山", "星河"))
        + secrets.choice(("", "小"))
        + secrets.choice(("舟", "鹿", "竹", "茶", "行者", "听雨", "知夏", "拾光"))
    )


class AccountStore:
    """Persist local accounts and opaque cross-platform sessions in one SQLite file."""

    def __init__(self, path: Path) -> None:
        self.path = path
        path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        with self._connect() as connection:
            connection.executescript(
                """
                CREATE TABLE IF NOT EXISTS users (
                    id TEXT PRIMARY KEY,
                    username TEXT NOT NULL,
                    username_key TEXT NOT NULL UNIQUE,
                    salt BLOB NOT NULL,
                    password_hash BLOB NOT NULL,
                    save_consultations INTEGER NOT NULL DEFAULT 1
                );
                CREATE TABLE IF NOT EXISTS sessions (
                    token_hash TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    expires_at INTEGER NOT NULL
                );
                CREATE TABLE IF NOT EXISTS wechat_identities (
                    appid TEXT NOT NULL,
                    openid TEXT NOT NULL,
                    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    PRIMARY KEY (appid, openid),
                    UNIQUE (appid, user_id)
                );
                CREATE TABLE IF NOT EXISTS wechat_login_codes (
                    code_hash TEXT PRIMARY KEY,
                    used_at INTEGER NOT NULL
                );
                CREATE TABLE IF NOT EXISTS health_memories (
                    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
                    notes TEXT NOT NULL,
                    updated_at INTEGER NOT NULL,
                    revision INTEGER NOT NULL DEFAULT 0,
                    generation INTEGER NOT NULL DEFAULT 0
                );
                CREATE TABLE IF NOT EXISTS health_profile_updates (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    state TEXT NOT NULL,
                    request TEXT NOT NULL,
                    updated_at INTEGER NOT NULL
                );
                CREATE INDEX IF NOT EXISTS health_updates_owner
                    ON health_profile_updates(user_id);
                CREATE TABLE IF NOT EXISTS birth_profiles (
                    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
                    input TEXT NOT NULL,
                    solar_date TEXT NOT NULL
                );
                """
            )
            connection.execute("BEGIN IMMEDIATE")
            memory_columns = {
                row[1]
                for row in connection.execute("PRAGMA table_info(health_memories)")
            }
            if "revision" not in memory_columns:
                connection.execute(
                    "ALTER TABLE health_memories ADD COLUMN revision "
                    "INTEGER NOT NULL DEFAULT 0"
                )
            if "generation" not in memory_columns:
                connection.execute(
                    "ALTER TABLE health_memories ADD COLUMN generation "
                    "INTEGER NOT NULL DEFAULT 0"
                )
            columns = {row[1] for row in connection.execute("PRAGMA table_info(users)")}
            if "save_consultations" not in columns:
                connection.execute(
                    "ALTER TABLE users ADD COLUMN save_consultations "
                    "INTEGER NOT NULL DEFAULT 1"
                )
            for name, definition in (
                ("password_enabled", "INTEGER NOT NULL DEFAULT 1"),
                ("nickname", "TEXT NOT NULL DEFAULT ''"),
                ("avatar", "BLOB"),
                ("phone_number", "TEXT NOT NULL DEFAULT ''"),
                ("created_at", "INTEGER NOT NULL DEFAULT 0"),
                ("disabled_at", "INTEGER"),
            ):
                if name not in columns:
                    connection.execute(
                        f"ALTER TABLE users ADD COLUMN {name} {definition}"
                    )
            if connection.execute("PRAGMA user_version").fetchone()[0] < 1:
                # Enable the new default once; preserve later privacy withdrawals.
                connection.execute("UPDATE users SET save_consultations = 1")
                connection.execute("PRAGMA user_version = 1")
        path.chmod(0o600)

    @contextmanager
    def _connect(self) -> Iterator[sqlite3.Connection]:
        connection = sqlite3.connect(self.path, timeout=10)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
        try:
            with connection:
                yield connection
        finally:
            connection.close()

    def register(self, username: str, password: str) -> dict[str, str | bool]:
        username = username.strip()
        if not USERNAME_PATTERN.fullmatch(username):
            raise ValueError("用户名需为 2–64 位字母、数字、下划线或连字符。")
        if not password:
            raise ValueError("密码不能为空。")
        user = {"id": str(uuid4()), "username": username}
        salt = secrets.token_bytes(16)
        password_hash = hashlib.pbkdf2_hmac(
            "sha256", password.encode("utf-8"), salt, PASSWORD_ITERATIONS
        )
        try:
            with self._connect() as connection:
                connection.execute(
                    (
                        "INSERT INTO users (id, username, username_key, salt, "
                        "password_hash, save_consultations, created_at) "
                        "VALUES (?, ?, ?, ?, ?, 1, ?)"
                    ),
                    (
                        user["id"],
                        username,
                        username.casefold(),
                        salt,
                        password_hash,
                        int(time.time()),
                    ),
                )
        except sqlite3.IntegrityError as error:
            raise ValueError("该用户名已被使用。") from error
        with self._connect() as connection:
            return self._user(connection, user["id"])

    def authenticate(
        self, username: str, password: str
    ) -> dict[str, str | bool] | None:
        with self._connect() as connection:
            row = connection.execute(
                (
                    "SELECT id, username, salt, password_hash, "
                    "save_consultations, password_enabled, disabled_at FROM users "
                    "WHERE username_key = ?"
                ),
                (username.strip().casefold(),),
            ).fetchone()
        salt = row["salt"] if row else bytes(16)
        expected = row["password_hash"] if row else bytes(32)
        actual = hashlib.pbkdf2_hmac(
            "sha256", password.encode("utf-8"), salt, PASSWORD_ITERATIONS
        )
        if (
            not hmac.compare_digest(actual, expected)
            or row is None
            or not row["password_enabled"]
            or row["disabled_at"] is not None
        ):
            return None
        with self._connect() as connection:
            return self._user(connection, row["id"])

    @staticmethod
    def _user(connection: sqlite3.Connection, user_id: str) -> dict[str, str | bool]:
        row = connection.execute(
            """SELECT id, username, save_consultations, nickname, phone_number,
            avatar IS NOT NULL AS has_avatar,
            EXISTS(SELECT 1 FROM wechat_identities WHERE user_id = users.id) AS linked
            FROM users WHERE id = ?""",
            (user_id,),
        ).fetchone()
        return {
            "id": row["id"],
            "username": row["username"],
            "saveConsultations": bool(row["save_consultations"]),
            "nickname": row["nickname"],
            "hasAvatar": bool(row["has_avatar"]),
            "wechatLinked": bool(row["linked"]),
            "phoneMasked": "****" + row["phone_number"][-4:]
            if row["phone_number"]
            else "",
        }

    def wechat_account(
        self, app_id: str, open_id: str, code: str, *, link_user_id: str | None = None
    ) -> dict[str, str | bool]:
        """Consume a verified identity atomically without merging accounts."""
        now = int(time.time())
        with self._connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            connection.execute(
                "DELETE FROM wechat_login_codes WHERE used_at < ?", (now - 600,)
            )
            code_hash = self._token_hash(f"{app_id}:{code}")
            if connection.execute(
                "SELECT 1 FROM wechat_login_codes WHERE code_hash = ?", (code_hash,)
            ).fetchone():
                raise ValueError("WeChat login code expired; please try again.")
            row = connection.execute(
                "SELECT user_id FROM wechat_identities WHERE appid = ? AND openid = ?",
                (app_id, open_id),
            ).fetchone()
            if row and link_user_id and row["user_id"] != link_user_id:
                raise RuntimeError("This WeChat identity is linked to another account.")
            if row:
                user_id = row["user_id"]
            else:
                user_id = link_user_id or str(uuid4())
                if link_user_id:
                    if connection.execute(
                        "SELECT 1 FROM wechat_identities "
                        "WHERE appid = ? AND user_id = ?",
                        (app_id, user_id),
                    ).fetchone():
                        raise RuntimeError(
                            "This account already has a WeChat identity."
                        )
                else:
                    connection.execute(
                        """INSERT INTO users
                        (id, username, username_key, salt,
                        password_hash, password_enabled, nickname,
                        save_consultations, created_at)
                        VALUES (?, '微信用户', ?, ?, ?, 0, ?, 1, ?)""",
                        (
                            user_id,
                            f"wechat:{user_id}",
                            b"",
                            b"",
                            initial_nickname(),
                            now,
                        ),
                    )
                connection.execute(
                    "INSERT INTO wechat_identities (appid, openid, user_id) "
                    "VALUES (?, ?, ?)",
                    (app_id, open_id, user_id),
                )
            active = connection.execute(
                "SELECT 1 FROM users WHERE id=? AND disabled_at IS NULL", (user_id,)
            ).fetchone()
            if not active:
                raise ValueError("Account unavailable.")
            connection.execute(
                "INSERT INTO wechat_login_codes (code_hash, used_at) VALUES (?, ?)",
                (code_hash, now),
            )
            return self._user(connection, user_id)

    def set_phone(
        self, user_id: str, app_id: str, phone_number: str, code: str
    ) -> dict[str, str | bool]:
        """Bind contact information to its owner without merging identities."""
        if not re.fullmatch(r"\+[1-9][0-9]{5,14}", phone_number):
            raise ValueError("Invalid phone number.")
        now = int(time.time())
        code_hash = self._token_hash(f"phone:{app_id}:{code}")
        with self._connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            connection.execute(
                "DELETE FROM wechat_login_codes WHERE used_at < ?", (now - 600,)
            )
            if connection.execute(
                "SELECT 1 FROM wechat_login_codes WHERE code_hash = ?", (code_hash,)
            ).fetchone():
                raise ValueError("Phone authorization expired; please try again.")
            connection.execute(
                "UPDATE users SET phone_number = ? WHERE id = ?",
                (phone_number, user_id),
            )
            connection.execute(
                "INSERT INTO wechat_login_codes (code_hash, used_at) VALUES (?, ?)",
                (code_hash, now),
            )
            return self._user(connection, user_id)

    def clear_phone(self, user_id: str) -> dict[str, str | bool]:
        with self._connect() as connection:
            connection.execute(
                "UPDATE users SET phone_number = '' WHERE id = ?", (user_id,)
            )
            return self._user(connection, user_id)

    def update_profile(self, user_id: str, nickname: str) -> dict[str, str | bool]:
        with self._connect() as connection:
            connection.execute(
                "UPDATE users SET nickname = ? WHERE id = ?", (nickname, user_id)
            )
            return self._user(connection, user_id)

    def birth_input(self, user_id: str) -> dict | None:
        with self._connect() as connection:
            row = connection.execute(
                "SELECT input FROM birth_profiles WHERE user_id = ?", (user_id,)
            ).fetchone()
            return json.loads(row["input"]) if row else None

    def save_birth(
        self, user_id: str, profile: dict, *, preserve_gender: bool = False
    ) -> dict:
        with self._connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            user = self._user(connection, user_id)
            if not user["saveConsultations"]:
                raise PermissionError("Information saving consent is required.")
            if preserve_gender:
                row = connection.execute(
                    "SELECT input FROM birth_profiles WHERE user_id = ?", (user_id,)
                ).fetchone()
                gender = (
                    json.loads(row["input"]).get("gender", "unspecified")
                    if row
                    else "unspecified"
                )
                profile = {**profile, "input": {**profile["input"], "gender": gender}}
            connection.execute(
                "INSERT INTO birth_profiles VALUES (?, ?, ?) ON CONFLICT(user_id) "
                "DO UPDATE SET input = excluded.input, "
                "solar_date = excluded.solar_date",
                (user_id, json.dumps(profile["input"]), profile["solarDate"]),
            )
            return profile

    def save_gender(self, user_id: str, gender: str) -> None:
        """Keep a standalone choice in the same private, consent-scoped row."""
        if gender not in ("male", "female"):
            raise ValueError("Choose male or female.")
        with self._connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            if not self._user(connection, user_id)["saveConsultations"]:
                raise PermissionError("Information saving consent is required.")
            row = connection.execute(
                "SELECT input FROM birth_profiles WHERE user_id = ?", (user_id,)
            ).fetchone()
            value = json.loads(row["input"]) if row else {}
            value["gender"] = gender
            connection.execute(
                "INSERT INTO birth_profiles VALUES (?, ?, '') ON CONFLICT(user_id) "
                "DO UPDATE SET input = excluded.input",
                (user_id, json.dumps(value)),
            )

    def clear_birth(self, user_id: str) -> None:
        with self._connect() as connection:
            connection.execute(
                "DELETE FROM birth_profiles WHERE user_id = ?", (user_id,)
            )

    def set_avatar(self, user_id: str, data: bytes) -> dict[str, str | bool]:
        with self._connect() as connection:
            connection.execute(
                "UPDATE users SET avatar = ? WHERE id = ?", (data, user_id)
            )
            return self._user(connection, user_id)

    def avatar(self, user_id: str) -> bytes | None:
        with self._connect() as connection:
            row = connection.execute(
                "SELECT avatar FROM users WHERE id = ?", (user_id,)
            ).fetchone()
            return row["avatar"] if row else None

    def create_session(self, user_id: str) -> str:
        token = secrets.token_urlsafe(32)
        with self._connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            if not connection.execute(
                "SELECT 1 FROM users WHERE id=? AND disabled_at IS NULL", (user_id,)
            ).fetchone():
                raise PermissionError("Account unavailable.")
            connection.execute(
                "DELETE FROM sessions WHERE expires_at <= ?", (int(time.time()),)
            )
            connection.execute(
                (
                    "INSERT INTO sessions (token_hash, user_id, expires_at) "
                    "VALUES (?, ?, ?)"
                ),
                (self._token_hash(token), user_id, int(time.time()) + SESSION_SECONDS),
            )
        return token

    def resolve(self, token: str | None) -> dict[str, str | bool] | None:
        if not token:
            return None
        with self._connect() as connection:
            # Resolve the session and user from one deletion-safe read snapshot.
            connection.execute("BEGIN")
            row = connection.execute(
                """SELECT users.id
                FROM sessions
                JOIN users ON users.id = sessions.user_id
                WHERE sessions.token_hash = ? AND sessions.expires_at > ?
                AND users.disabled_at IS NULL""",
                (self._token_hash(token), int(time.time())),
            ).fetchone()
            return self._user(connection, row["id"]) if row else None

    def delete_session(self, token: str | None) -> None:
        if not token:
            return
        with self._connect() as connection:
            connection.execute(
                "DELETE FROM sessions WHERE token_hash = ?", (self._token_hash(token),)
            )

    @staticmethod
    def _token_hash(token: str) -> str:
        return hashlib.sha256(token.encode("utf-8")).hexdigest()

    def set_consent(self, user_id: str, consent: bool) -> None:
        """Withdraw and remove history atomically, without interrupting paid work."""
        with self._connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            if not consent:
                if connection.execute(
                    """SELECT 1 FROM conversation_turns AS t
                    JOIN conversations AS c ON c.id = t.conversation_id
                    WHERE c.user_id = ? AND t.state = 'running'""",
                    (user_id,),
                ).fetchone():
                    raise RuntimeError(
                        "Wait for the current answer before withdrawing consent."
                    )
                connection.execute(
                    (
                        "DELETE FROM conversation_turns WHERE conversation_id "
                        "IN (SELECT id FROM conversations WHERE user_id = "
                        "?)"
                    ),
                    (user_id,),
                )
                connection.execute(
                    "DELETE FROM conversations WHERE user_id = ?", (user_id,)
                )
                self._cancel_health_updates(connection, user_id)
                connection.execute(
                    "DELETE FROM birth_profiles WHERE user_id = ?", (user_id,)
                )
                self._write_health_memory(connection, user_id, "")
                connection.execute(
                    "UPDATE health_memories SET generation = generation + 1 "
                    "WHERE user_id = ?",
                    (user_id,),
                )
            connection.execute(
                "UPDATE users SET save_consultations = ? WHERE id = ?",
                (int(consent), user_id),
            )
        if not consent:
            purge_orphan_files(self.path, user_id)

    def health_memory(self, user_id: str) -> HealthMemory:
        return self.health_snapshot(user_id)[0]

    def health_snapshot(self, user_id: str) -> tuple[HealthMemory, int]:
        profile, generation = self._profile_snapshot(user_id)
        return profile["healthMemory"], generation

    def health_profile(self, user_id: str) -> dict:
        return self._profile_snapshot(user_id)[0]

    def _profile_snapshot(self, user_id: str) -> tuple[dict, int]:
        """A completed status must always accompany the same committed profile."""
        with self._connect() as connection:
            row = connection.execute(
                """SELECT CASE WHEN u.save_consultations = 1 THEN h.notes ELSE '' END
                AS notes, h.updated_at, h.revision, h.generation,
                p.id AS job_id, p.state AS job_state, p.updated_at AS job_updated
                FROM users u LEFT JOIN health_memories h ON h.user_id = u.id
                LEFT JOIN health_profile_updates p ON p.rowid = (
                    SELECT rowid FROM health_profile_updates WHERE user_id = u.id
                    ORDER BY rowid DESC LIMIT 1
                ) WHERE u.id = ?""",
                (user_id,),
            ).fetchone()
        memory: HealthMemory = {
            "notes": row["notes"] or "" if row else "",
            "updatedAt": row["updated_at"] if row and row["notes"] else None,
            "revision": row["revision"] or 0 if row else 0,
        }
        update = (
            {
                "id": row["job_id"],
                "state": row["job_state"],
                "updatedAt": row["job_updated"],
            }
            if row and row["job_id"]
            else None
        )
        return {"healthMemory": memory, "profileUpdate": update}, (
            row["generation"] or 0 if row else 0
        )

    def save_health_memory(
        self, user_id: str, notes: str, revision: int | None = None
    ) -> HealthMemory:
        """Store a server-validated snapshot; public edits use the AI job endpoint."""
        with self._connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            if not connection.execute(
                "SELECT 1 FROM users WHERE id = ? AND save_consultations = 1",
                (user_id,),
            ).fetchone():
                raise PermissionError("Saving consent is required.")
            current = connection.execute(
                "SELECT revision FROM health_memories WHERE user_id = ?", (user_id,)
            ).fetchone()
            if revision is not None and revision != (current[0] if current else 0):
                raise RuntimeError("Health notes changed; reload before saving.")
            return self._write_health_memory(connection, user_id, notes)

    @staticmethod
    def _write_health_memory(
        connection: sqlite3.Connection, user_id: str, notes: str
    ) -> HealthMemory:
        updated_at = int(time.time() * 1000) if notes else 0
        row = connection.execute(
            """INSERT INTO health_memories (user_id, notes, updated_at, revision)
            VALUES (?, ?, ?, 1) ON CONFLICT(user_id) DO UPDATE SET
            notes = excluded.notes, updated_at = excluded.updated_at,
            revision = health_memories.revision + 1 RETURNING revision""",
            (user_id, notes, updated_at),
        ).fetchone()
        return {"notes": notes, "updatedAt": updated_at or None, "revision": row[0]}

    def clear_health_memory(self, user_id: str) -> HealthMemory:
        """Keep an empty revision so in-flight answers cannot resurrect deletion."""
        with self._connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            self._cancel_health_updates(connection, user_id)
            memory = self._write_health_memory(connection, user_id, "")
            connection.execute(
                "UPDATE health_memories SET generation = generation + 1 "
                "WHERE user_id = ?",
                (user_id,),
            )
            return memory

    def health_generation(self, user_id: str) -> int:
        with self._connect() as connection:
            row = connection.execute(
                "SELECT generation FROM health_memories WHERE user_id = ?", (user_id,)
            ).fetchone()
        return row[0] if row else 0

    @staticmethod
    def _cancel_health_updates(connection: sqlite3.Connection, user_id: str) -> None:
        connection.execute(
            "UPDATE health_profile_updates SET state = 'cancelled', request = '' "
            "WHERE user_id = ? AND state IN ('queued', 'running')",
            (user_id,),
        )

    def recover_health_updates(self) -> None:
        """Interrupted model requests are not automatically repeated after restart."""
        with self._connect() as connection:
            connection.execute(
                "UPDATE health_profile_updates SET state = 'failed', request = '' "
                "WHERE state IN ('queued', 'running')"
            )

    def health_update(self, user_id: str) -> dict | None:
        return self.health_profile(user_id)["profileUpdate"]

    @staticmethod
    def _health_source_available(
        connection: sqlite3.Connection, user_id: str, data: dict
    ) -> bool:
        """A stopped/deleted consultation cannot write a late profile update."""
        if not data.get("sourceTurnId"):
            return True
        return bool(
            connection.execute(
                "SELECT 1 FROM conversation_turns t JOIN conversations c "
                "ON c.id = t.conversation_id WHERE t.id = ? AND c.user_id = ? "
                "AND t.state = 'complete' AND t.cancelled = 0 "
                "AND t.user_deleted = 0 AND t.assistant_deleted = 0",
                (data["sourceTurnId"], user_id),
            ).fetchone()
        )

    def enqueue_health_update(
        self,
        user_id: str,
        data: dict,
        revision: int | None = None,
        generation: int | None = None,
    ) -> str:
        with self._connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            if not self._health_source_available(connection, user_id, data):
                raise PermissionError("The consultation source is no longer available.")
            if not connection.execute(
                "SELECT 1 FROM users WHERE id = ? AND save_consultations = 1",
                (user_id,),
            ).fetchone():
                raise PermissionError("Saving consent is required.")
            row = connection.execute(
                "SELECT revision, generation FROM health_memories WHERE user_id = ?",
                (user_id,),
            ).fetchone()
            if revision is not None and revision != (row[0] if row else 0):
                raise RuntimeError("Health profile changed; reload first.")
            if generation is not None and generation != (row[1] if row else 0):
                raise RuntimeError(
                    "The profile was cleared after this consultation began."
                )
            identifier = str(uuid4())
            connection.execute(
                "INSERT INTO health_profile_updates VALUES (?, ?, 'queued', ?, ?)",
                (
                    identifier,
                    user_id,
                    json.dumps(data, ensure_ascii=False),
                    int(time.time() * 1000),
                ),
            )
            # Keep bounded status metadata; terminal inputs have already been erased.
            connection.execute(
                "DELETE FROM health_profile_updates WHERE user_id = ? AND state "
                "NOT IN ('queued', 'running') AND id NOT IN (SELECT id FROM "
                "health_profile_updates WHERE user_id = ? "
                "ORDER BY rowid DESC LIMIT 16)",
                (user_id, user_id),
            )
        return identifier

    def start_health_update(
        self, identifier: str, user_id: str
    ) -> tuple[dict, HealthMemory] | None:
        with self._connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            row = connection.execute(
                "SELECT p.request FROM health_profile_updates p JOIN users u "
                "ON u.id = p.user_id WHERE p.id = ? AND p.user_id = ? "
                "AND p.state = 'queued' AND u.save_consultations = 1",
                (identifier, user_id),
            ).fetchone()
            if not row:
                return None
            payload = json.loads(row[0])
            if not self._health_source_available(connection, user_id, payload):
                connection.execute(
                    "UPDATE health_profile_updates SET state = 'cancelled', "
                    "request = '', "
                    "updated_at = ? WHERE id = ?",
                    (int(time.time() * 1000), identifier),
                )
                return None
            connection.execute(
                "UPDATE health_profile_updates SET state = 'running', updated_at = ? "
                "WHERE id = ?",
                (int(time.time() * 1000), identifier),
            )
            memory = connection.execute(
                "SELECT notes, updated_at, revision FROM health_memories "
                "WHERE user_id = ?",
                (user_id,),
            ).fetchone()
            snapshot: HealthMemory = {
                "notes": memory["notes"] if memory else "",
                "updatedAt": memory["updated_at"]
                if memory and memory["notes"]
                else None,
                "revision": memory["revision"] if memory else 0,
            }
            return payload, snapshot

    def finish_health_update(
        self,
        identifier: str,
        user_id: str,
        *,
        state: str = "failed",
        notes: str | None = None,
        revision: int | None = None,
    ) -> bool:
        with self._connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            active = connection.execute(
                "SELECT p.request FROM health_profile_updates p "
                "JOIN users u ON u.id = p.user_id "
                "WHERE p.id = ? AND p.user_id = ? AND p.state IN ('queued', 'running') "
                "AND u.save_consultations = 1",
                (identifier, user_id),
            ).fetchone()
            if not active:
                return False
            if not self._health_source_available(
                connection, user_id, json.loads(active[0])
            ):
                state, notes = "cancelled", None
            if notes is not None:
                row = connection.execute(
                    "SELECT notes, revision FROM health_memories WHERE user_id = ?",
                    (user_id,),
                ).fetchone()
                if revision != (row["revision"] if row else 0):
                    state = "cancelled"
                elif notes != (row["notes"] if row else ""):
                    self._write_health_memory(connection, user_id, notes)
            connection.execute(
                "UPDATE health_profile_updates SET state = ?, request = '', "
                "updated_at = ? "
                "WHERE id = ? AND user_id = ?",
                (state, int(time.time() * 1000), identifier, user_id),
            )
            return True
