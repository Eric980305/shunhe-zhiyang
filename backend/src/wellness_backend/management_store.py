"""Scoped human support and basic user management; no model/history access."""

from __future__ import annotations

import hashlib
import json
import sqlite3
import time
from contextlib import contextmanager
from pathlib import Path
from uuid import uuid4

from .chat_images import purge_orphan_files


class StaleProfile(ValueError):
    pass


class MessageConflict(ValueError):
    pass


class ManagementStore:
    def __init__(self, path: Path):
        self.path = path
        with self.connect() as connection:
            connection.executescript("""
                CREATE TABLE IF NOT EXISTS support_threads (
                    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
                    user_read_seq INTEGER NOT NULL DEFAULT 0,
                    admin_read_seq INTEGER NOT NULL DEFAULT 0,
                    updated_at INTEGER NOT NULL
                );
                CREATE TABLE IF NOT EXISTS support_messages (
                    sequence INTEGER PRIMARY KEY AUTOINCREMENT,
                    id TEXT NOT NULL UNIQUE,
                    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    client_message_id TEXT NOT NULL,
                    sender_id TEXT NOT NULL REFERENCES users(id),
                    sender TEXT NOT NULL CHECK(sender IN ('user','support')),
                    text TEXT NOT NULL,
                    created_at INTEGER NOT NULL,
                    UNIQUE(user_id,client_message_id)
                );
                CREATE INDEX IF NOT EXISTS support_messages_owner
                    ON support_messages(user_id,sequence);
                CREATE INDEX IF NOT EXISTS support_messages_unread
                    ON support_messages(user_id,sender,sequence);
                CREATE TABLE IF NOT EXISTS admin_user_notes (
                    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
                    contact_phone TEXT NOT NULL DEFAULT '',
                    note TEXT NOT NULL DEFAULT ''
                );
                CREATE TABLE IF NOT EXISTS support_settings (
                    singleton INTEGER PRIMARY KEY CHECK(singleton=1),
                    phone_number TEXT NOT NULL DEFAULT '',
                    name TEXT NOT NULL DEFAULT '人工客服'
                );
                CREATE TABLE IF NOT EXISTS admin_audit (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    actor_id TEXT NOT NULL REFERENCES users(id),
                    target_id TEXT,
                    action TEXT NOT NULL,
                    fields TEXT NOT NULL,
                    created_at INTEGER NOT NULL
                );
            """)
            self._migrate_receipts(connection)

    def _migrate_receipts(self, connection):
        connection.execute("BEGIN IMMEDIATE")
        columns = {
            r[1] for r in connection.execute("PRAGMA table_info(support_messages)")
        }
        legacy = "read_at" not in columns
        for name in ("read_at", "read_revision"):
            if name not in columns:
                declaration = (
                    "INTEGER" if name == "read_at" else "INTEGER NOT NULL DEFAULT 0"
                )
                connection.execute(
                    f"ALTER TABLE support_messages ADD COLUMN {name} {declaration}"
                )
        threads = {
            r[1] for r in connection.execute("PRAGMA table_info(support_threads)")
        }
        if "change_revision" not in threads:
            connection.execute(
                """ALTER TABLE support_threads ADD COLUMN change_revision INTEGER NOT
                NULL DEFAULT 0"""
            )
        connection.execute(
            """CREATE TABLE IF NOT EXISTS support_change_state (singleton INTEGER
            PRIMARY KEY CHECK(singleton=1), revision INTEGER NOT NULL)"""
        )
        latest = connection.execute(
            "SELECT COALESCE(MAX(sequence),0) FROM support_messages"
        ).fetchone()[0]
        connection.execute(
            "INSERT OR IGNORE INTO support_change_state VALUES(1,?)", (latest,)
        )
        connection.execute(
            """
            UPDATE support_change_state SET revision=max(revision,?) WHERE
            singleton=1
            """,
            (latest,),
        )
        connection.execute(
            """UPDATE support_threads SET change_revision=COALESCE((SELECT
            MAX(sequence) FROM support_messages m WHERE
            m.user_id=support_threads.user_id),0) WHERE change_revision=0"""
        )
        if legacy:
            # Preserve prior read markers, with a fresh one-hour grace period.
            connection.execute(
                """UPDATE support_messages SET read_at=? WHERE EXISTS( SELECT 1 FROM
                support_threads t WHERE t.user_id=support_messages.user_id AND
                ((sender='support' AND sequence<=t.user_read_seq) OR (sender='user'
                AND sequence<=t.admin_read_seq)))""",
                (int(time.time()),),
            )
        connection.execute("""
                           CREATE INDEX IF NOT EXISTS support_unread_receipts ON
                           support_messages(user_id,sender,read_at)
                           """)
        connection.execute(
            """CREATE INDEX IF NOT EXISTS support_receipt_changes ON
            support_messages(user_id,read_revision)"""
        )

    def _advance(self, connection, user_id, count=1):
        connection.execute(
            "UPDATE support_change_state SET revision=revision+? WHERE singleton=1",
            (count,),
        )
        revision = connection.execute(
            "SELECT revision FROM support_change_state WHERE singleton=1"
        ).fetchone()[0]
        connection.execute(
            "UPDATE support_threads SET change_revision=? WHERE user_id=?",
            (revision, user_id),
        )
        return revision

    def message_cursor(self, user_id=None):
        # Includes committed text and read-receipt changes.
        with self.connect() as connection:
            if user_id is None:
                return connection.execute(
                    "SELECT COALESCE(MAX(change_revision),0) FROM support_threads"
                ).fetchone()[0]
            row = connection.execute(
                "SELECT change_revision FROM support_threads WHERE user_id=?",
                (user_id,),
            ).fetchone()
            return row[0] if row else 0

    @contextmanager
    def connect(self):
        connection = sqlite3.connect(self.path, timeout=10)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys=ON")
        try:
            with connection:
                yield connection
        finally:
            connection.close()

    @staticmethod
    def account(connection, user_id):
        row = connection.execute(
            """SELECT
            u.id,u.username,u.nickname,u.phone_number,u.save_consultations,
            u.disabled_at,u.created_at,u.avatar IS NOT NULL AS has_avatar,
            EXISTS(SELECT 1 FROM wechat_identities w WHERE w.user_id=u.id) AS
            linked, COALESCE(n.contact_phone,'') AS
            contact_phone,COALESCE(n.note,'') AS note, b.input AS birth_input
            FROM users u LEFT JOIN admin_user_notes n ON n.user_id=u.id LEFT
            JOIN birth_profiles b ON b.user_id=u.id WHERE u.id=?""",
            (user_id,),
        ).fetchone()
        if row is None:
            raise LookupError("找不到该用户。")
        return row

    @staticmethod
    def profile_version(row):
        values = [
            row[key]
            for key in (
                "nickname",
                "phone_number",
                "contact_phone",
                "note",
                "birth_input",
                "disabled_at",
                "save_consultations",
            )
        ]
        return hashlib.sha256(
            json.dumps(values, ensure_ascii=False).encode()
        ).hexdigest()

    @classmethod
    def profile(cls, row):
        return {
            "id": row["id"],
            "username": row["username"],
            "nickname": row["nickname"],
            "phoneNumber": row["phone_number"],
            "contactPhone": row["contact_phone"],
            "note": row["note"],
            "hasAvatar": bool(row["has_avatar"]),
            "wechatLinked": bool(row["linked"]),
            "saveConsultations": bool(row["save_consultations"]),
            "disabled": row["disabled_at"] is not None,
            "createdAt": row["created_at"] or None,
            "birthInput": json.loads(row["birth_input"])
            if row["birth_input"]
            else None,
            "profileVersion": cls.profile_version(row),
        }

    def user(self, user_id):
        with self.connect() as connection:
            return self.profile(self.account(connection, user_id))

    def enabled(self, admin_id):
        with self.connect() as connection:
            return bool(
                admin_id
                and connection.execute(
                    "SELECT 1 FROM users WHERE id=? AND disabled_at IS NULL",
                    (admin_id,),
                ).fetchone()
            )

    def settings(self):
        with self.connect() as connection:
            row = connection.execute(
                "SELECT phone_number,name FROM support_settings WHERE singleton=1"
            ).fetchone()
            return (
                {"phoneNumber": row[0], "name": row[1]}
                if row
                else {"phoneNumber": "", "name": "人工客服"}
            )

    @staticmethod
    def audit(connection, actor_id, target_id, action, fields):
        connection.execute(
            """INSERT INTO
            admin_audit(actor_id,target_id,action,fields,created_at)
            VALUES(?,?,?,?,?)""",
            (actor_id, target_id, action, json.dumps(sorted(fields)), int(time.time())),
        )

    def save_settings(self, actor_id, phone, name):
        with self.connect() as connection:
            connection.execute(
                """INSERT INTO support_settings VALUES(1,?,?) ON
                CONFLICT(singleton) DO UPDATE SET
                phone_number=excluded.phone_number,name=excluded.name""",
                (phone, name),
            )
            self.audit(
                connection, actor_id, None, "support_settings", ["phoneNumber", "name"]
            )
        return self.settings()

    def users(self, query="", offset=0, limit=40):
        escaped = (
            query.casefold()
            .replace("\\", "\\\\")
            .replace("%", "\\%")
            .replace("_", "\\_")
        )
        pattern = f"%{escaped}%"
        with self.connect() as connection:
            rows = connection.execute(
                """SELECT u.id,u.username,u.nickname,u.phone_number,u.created_at,
                u.disabled_at,u.avatar IS NOT NULL AS has_avatar,
                COALESCE(n.contact_phone,'') AS contact_phone,
                (SELECT count(*) FROM support_messages m WHERE m.user_id=u.id AND
                m.sender='user' AND m.read_at IS NULL) AS unread,
                t.updated_at AS support_updated_at FROM users u
                LEFT JOIN admin_user_notes n ON n.user_id=u.id
                LEFT JOIN support_threads t ON t.user_id=u.id
                WHERE lower(u.username) LIKE ? ESCAPE '\\'
                OR lower(u.nickname) LIKE ? ESCAPE '\\'
                OR u.phone_number LIKE ? ESCAPE '\\'
                OR n.contact_phone LIKE ? ESCAPE '\\'
                ORDER BY unread DESC, support_updated_at DESC,
                u.created_at DESC,u.id LIMIT ? OFFSET ?""",
                (pattern, pattern, pattern, pattern, limit + 1, offset),
            ).fetchall()
        return {
            "users": [
                {
                    "id": r["id"],
                    "username": r["username"],
                    "nickname": r["nickname"],
                    "phoneMasked": "****" + r["phone_number"][-4:]
                    if r["phone_number"]
                    else "",
                    "contactPhone": r["contact_phone"],
                    "disabled": r["disabled_at"] is not None,
                    "hasAvatar": bool(r["has_avatar"]),
                    "createdAt": r["created_at"] or None,
                    "unreadCount": r["unread"],
                    "lastSupportAt": r["support_updated_at"],
                }
                for r in rows[:limit]
            ],
            "nextOffset": offset + limit if len(rows) > limit else None,
        }

    def patch_profile(self, user_id, actor_id, version, changes, birth_profile=None):
        with self.connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            row = self.account(connection, user_id)
            if self.profile_version(row) != version:
                raise StaleProfile("资料已变化，请刷新后再修改。")
            if {"gender", "birthDate"} & changes.keys() and not row[
                "save_consultations"
            ]:
                raise PermissionError("用户未开启资料保存，不能修改性别或出生信息。")
            if "nickname" in changes:
                connection.execute(
                    "UPDATE users SET nickname=? WHERE id=?",
                    (changes["nickname"], user_id),
                )
            if {"contactPhone", "note"} & changes.keys():
                connection.execute(
                    """
                    INSERT INTO admin_user_notes VALUES(?,?,?) ON CONFLICT(user_id)
                    DO UPDATE SET
                    contact_phone=excluded.contact_phone,note=excluded.note
                    """,
                    (
                        user_id,
                        changes.get("contactPhone", row["contact_phone"]),
                        changes.get("note", row["note"]),
                    ),
                )
            if {"gender", "birthDate"} & changes.keys():
                old = json.loads(row["birth_input"]) if row["birth_input"] else {}
                if "birthDate" in changes:
                    value = dict(birth_profile["input"]) if birth_profile else {}
                    value["gender"] = changes.get(
                        "gender", old.get("gender", "unspecified")
                    )
                    solar = birth_profile["solarDate"] if birth_profile else ""
                else:
                    value = {**old, "gender": changes["gender"]}
                    old_solar = connection.execute(
                        "SELECT solar_date FROM birth_profiles WHERE user_id=?",
                        (user_id,),
                    ).fetchone()
                    solar = old_solar[0] if old_solar else ""
                if "calendar" not in value and value.get("gender") == "unspecified":
                    connection.execute(
                        "DELETE FROM birth_profiles WHERE user_id=?", (user_id,)
                    )
                else:
                    connection.execute(
                        """
                        INSERT INTO birth_profiles VALUES(?,?,?) ON
                        CONFLICT(user_id) DO UPDATE SET
                        input=excluded.input,solar_date=excluded.solar_date
                        """,
                        (user_id, json.dumps(value), solar),
                    )
            self.audit(connection, actor_id, user_id, "profile_update", changes.keys())
            return self.profile(self.account(connection, user_id))

    def record_health_access(self, user_id, actor_id):
        with self.connect() as connection:
            self.account(connection, user_id)
            self.audit(
                connection,
                actor_id,
                user_id,
                "view_health_profile",
                ["birthProfile", "healthMemory"],
            )

    def delete_user(self, user_id, actor_id, version, confirmation, protected=()):
        if user_id == actor_id or user_id in protected:
            raise PermissionError("不能删除当前管理员或系统管理员账号。")
        try:
            with self.connect() as connection:
                connection.execute("BEGIN IMMEDIATE")
                row = self.account(connection, user_id)
                if confirmation != row["username"]:
                    raise ValueError("删除确认与所选账号不一致，请刷新资料。")
                if self.profile_version(row) != version:
                    raise StaleProfile("资料已变化，请刷新后再删除。")
                active = connection.execute(
                    "SELECT 1 FROM conversation_turns t JOIN conversations c "
                    "ON c.id=t.conversation_id WHERE c.user_id=? "
                    "AND t.state='running' LIMIT 1",
                    (user_id,),
                ).fetchone()
                updating = connection.execute(
                    "SELECT 1 FROM health_profile_updates WHERE user_id=? "
                    "AND state IN ('queued','running') LIMIT 1",
                    (user_id,),
                ).fetchone()
                if active or updating:
                    raise MessageConflict(
                        "该用户有进行中的问诊或画像任务，请结束后再删除。"
                    )
                staff = connection.execute(
                    "SELECT 1 FROM support_messages WHERE sender_id=? "
                    "AND user_id<>? LIMIT 1",
                    (user_id, user_id),
                ).fetchone()
                if (
                    staff
                    or connection.execute(
                        "SELECT 1 FROM admin_audit WHERE actor_id=? LIMIT 1", (user_id,)
                    ).fetchone()
                ):
                    raise MessageConflict(
                        "该账号包含客服或管理员操作记录，不能直接删除。"
                    )
                connection.execute(
                    "DELETE FROM conversation_turns WHERE conversation_id IN "
                    "(SELECT id FROM conversations WHERE user_id=?)",
                    (user_id,),
                )
                connection.execute(
                    "DELETE FROM conversations WHERE user_id=?", (user_id,)
                )
                # Foreign-key cascades clear sessions/identity/birth/health/support.
                connection.execute("DELETE FROM users WHERE id=?", (user_id,))
                self.audit(
                    connection,
                    actor_id,
                    user_id,
                    "delete_account",
                    ["account", "profile", "conversations", "support"],
                )
        except sqlite3.IntegrityError:
            raise MessageConflict(
                "该账号仍有关联资源，尚未删除，请先处理关联资源。"
            ) from None
        purge_orphan_files(self.path, user_id)
        return {"deleted": True, "userId": user_id}

    def set_disabled(self, user_id, actor_id, version, disabled):
        if user_id == actor_id and disabled:
            raise PermissionError("不能停用当前管理员账号。")
        with self.connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            row = self.account(connection, user_id)
            if self.profile_version(row) != version:
                raise StaleProfile("资料已变化，请刷新后再操作。")
            connection.execute(
                "UPDATE users SET disabled_at=? WHERE id=?",
                (int(time.time()) if disabled else None, user_id),
            )
            if disabled:
                connection.execute("DELETE FROM sessions WHERE user_id=?", (user_id,))
            self.audit(
                connection,
                actor_id,
                user_id,
                "disable_account" if disabled else "enable_account",
                ["disabled"],
            )
            return self.profile(self.account(connection, user_id))

    @staticmethod
    def message(row):
        return {
            "id": row["id"],
            "sequence": row["sequence"],
            "clientMessageId": row["client_message_id"],
            "sender": row["sender"],
            "text": row["text"],
            "createdAt": row["created_at"],
            "readAt": row["read_at"],
            "userVisibleUntil": row["read_at"] + 3600
            if row["read_at"] is not None
            else None,
        }

    def send(self, user_id, actor_id, sender, client_id, text):
        with self.connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            self.account(connection, user_id)
            actor = self.account(connection, actor_id)
            if actor["disabled_at"] is not None or (
                sender == "user" and actor_id != user_id
            ):
                raise PermissionError("账号不可用。")
            existing = connection.execute(
                """SELECT * FROM support_messages WHERE user_id=? AND
                client_message_id=?""",
                (user_id, client_id),
            ).fetchone()
            if existing:
                if (
                    existing["text"] != text
                    or existing["sender"] != sender
                    or existing["sender_id"] != actor_id
                ):
                    raise MessageConflict("此消息编号已用于其他内容。")
                return self.message(existing)
            now = int(time.time())
            connection.execute(
                """INSERT INTO support_threads(user_id,updated_at) VALUES(?,?)
                ON CONFLICT(user_id) DO UPDATE SET
                updated_at=excluded.updated_at""",
                (user_id, now),
            )
            identifier = str(uuid4())
            connection.execute(
                """INSERT INTO
                support_messages(id,user_id,client_message_id,sender_id,sender,text,created_at)
                VALUES(?,?,?,?,?,?,?)""",
                (identifier, user_id, client_id, actor_id, sender, text, now),
            )
            row = connection.execute(
                "SELECT * FROM support_messages WHERE id=?", (identifier,)
            ).fetchone()
            self._advance(connection, user_id)
            if sender == "support":
                self.audit(connection, actor_id, user_id, "support_reply", ["message"])
            return self.message(row)

    @staticmethod
    def receipt(row):
        return {
            "sequence": row["sequence"],
            "readAt": row["read_at"],
            "userVisibleUntil": row["read_at"] + 3600
            if row["read_at"] is not None
            else None,
        }

    def messages(
        self,
        user_id,
        *,
        before=None,
        after=None,
        limit=50,
        user_view=False,
        receipts_after=None,
    ):
        if before is not None and after is not None:
            raise ValueError("不能同时指定向前和向后翻页。")
        now = int(time.time())
        with self.connect() as connection:
            connection.execute("BEGIN")
            self.account(connection, user_id)
            visible = " AND (read_at IS NULL OR read_at>?)" if user_view else ""
            base = [user_id, now - 3600] if user_view else [user_id]
            condition, arguments = "", list(base)
            if before is not None:
                condition = " AND sequence<?"
                arguments.append(before)
            if after is not None:
                condition = " AND sequence>?"
                arguments.append(after)
            order = "ASC" if after is not None else "DESC"
            rows = connection.execute(
                f"""SELECT * FROM support_messages WHERE user_id=?{visible}{condition}
                ORDER BY sequence {order} LIMIT ?""",
                [*arguments, limit],
            ).fetchall()
            if after is None:
                rows = list(reversed(rows))
            latest = connection.execute(
                """
                SELECT COALESCE(MAX(sequence),0) FROM support_messages WHERE
                user_id=?
                """,
                (user_id,),
            ).fetchone()[0]
            markers = connection.execute(
                """SELECT user_read_seq,admin_read_seq FROM support_threads WHERE
                user_id=?""",
                (user_id,),
            ).fetchone()
            older = bool(
                rows
                and connection.execute(
                    f"""SELECT 1 FROM support_messages WHERE user_id=?{visible} AND
                    sequence<? LIMIT 1""",
                    [*base, rows[0]["sequence"]],
                ).fetchone()
            )
            newer = bool(
                rows
                and connection.execute(
                    f"""SELECT 1 FROM support_messages WHERE user_id=?{visible} AND
                    sequence>? LIMIT 1""",
                    [*base, rows[-1]["sequence"]],
                ).fetchone()
            )
            changes = []
            receipt_cursor = connection.execute(
                """SELECT COALESCE(MAX(read_revision),0) FROM support_messages WHERE
                user_id=?""",
                (user_id,),
            ).fetchone()[0]
            more = False
            if receipts_after is not None:
                changes = connection.execute(
                    """SELECT sequence,read_at,read_revision FROM support_messages WHERE
                    user_id=? AND read_revision>? ORDER BY read_revision LIMIT 50""",
                    (user_id, receipts_after),
                ).fetchall()
                receipt_cursor = (
                    changes[-1]["read_revision"]
                    if changes
                    else max(receipt_cursor, receipts_after)
                )
                more = bool(
                    connection.execute(
                        """
                        SELECT 1 FROM support_messages WHERE user_id=? AND
                        read_revision>? LIMIT 1
                        """,
                        (user_id, receipt_cursor),
                    ).fetchone()
                )
            return {
                "messages": [self.message(row) for row in rows],
                "hasOlder": older,
                "hasNewer": newer,
                "latestSequence": latest,
                "userReadSequence": markers[0] if markers else 0,
                "adminReadSequence": markers[1] if markers else 0,
                "receiptUpdates": [self.receipt(row) for row in changes],
                "receiptCursor": receipt_cursor,
                "hasMoreReceipts": more,
                "serverTime": now,
            }

    def mark_read(self, user_id, sender, sequence=0, sequences=None):
        column = "admin_read_seq" if sender == "support" else "user_read_seq"
        opposite = "user" if sender == "support" else "support"
        now = int(time.time())
        with self.connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            self.account(connection, user_id)
            if sequences is not None:
                ids = sorted(set(sequences))
                if not 1 <= len(ids) <= 50:
                    raise ValueError("请提交 1–50 条可见消息。")
                placeholders = ",".join("?" for _ in ids)
                matched = connection.execute(
                    f"""
                    SELECT sequence FROM support_messages WHERE user_id=? AND
                    sequence IN ({placeholders})
                    """,
                    [user_id, *ids],
                ).fetchall()
                if len(matched) != len(ids):
                    raise ValueError("已读消息不属于当前会话。")
                condition, values = f"sequence IN ({placeholders})", ids
            else:
                if (
                    sequence
                    and not connection.execute(
                        "SELECT 1 FROM support_messages WHERE user_id=? AND sequence=?",
                        (user_id, sequence),
                    ).fetchone()
                ):
                    raise ValueError("已读位置不属于当前会话。")
                condition, values = "sequence<=?", [sequence]
            rows = connection.execute(
                f"""SELECT * FROM support_messages WHERE user_id=? AND sender=? AND
                read_at IS NULL AND {condition} ORDER BY sequence""",
                [user_id, opposite, *values],
            ).fetchall()
            updates = []
            if rows:
                end = self._advance(connection, user_id, len(rows))
                for index, row in enumerate(rows):
                    connection.execute(
                        """UPDATE support_messages SET read_at=?,read_revision=? WHERE
                        sequence=?""",
                        (now, end - len(rows) + index + 1, row["sequence"]),
                    )
                    updates.append(
                        {
                            "sequence": row["sequence"],
                            "readAt": now,
                            "userVisibleUntil": now + 3600,
                        }
                    )
                connection.execute(
                    f"""
                    UPDATE support_threads SET {column}=max({column},?) WHERE
                    user_id=?
                    """,
                    (rows[-1]["sequence"], user_id),
                )
        return {
            "unreadCount": self.unread(user_id, sender),
            "receiptUpdates": updates,
            "serverTime": now,
            "changed": bool(updates),
        }

    def unread(self, user_id, sender="user"):
        opposite = "user" if sender == "support" else "support"
        with self.connect() as connection:
            return connection.execute(
                """SELECT count(*) FROM support_messages WHERE user_id=? AND sender=?
                AND read_at IS NULL""",
                (user_id, opposite),
            ).fetchone()[0]

    def audit_log(self, offset=0):
        with self.connect() as connection:
            rows = connection.execute(
                "SELECT * FROM admin_audit ORDER BY id DESC LIMIT 100 OFFSET ?",
                (offset,),
            ).fetchall()
            return {
                "events": [
                    {
                        "id": r["id"],
                        "actorId": r["actor_id"],
                        "targetId": r["target_id"],
                        "action": r["action"],
                        "fields": json.loads(r["fields"]),
                        "createdAt": r["created_at"],
                    }
                    for r in rows
                ]
            }
