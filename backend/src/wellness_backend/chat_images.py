"""Private, owner-scoped photos for native multimodal consultation requests."""

from __future__ import annotations

import base64
import io
import os
import sqlite3
import time
import warnings
from contextlib import closing, contextmanager
from pathlib import Path
from threading import BoundedSemaphore
from uuid import UUID, uuid4

from PIL import Image, ImageOps, UnidentifiedImageError

MAX_UPLOAD_BYTES = 8 * 1024 * 1024
MAX_IMAGES = 3
MAX_PIXELS = 20_000_000
MAX_EDGE = 3072
OWNER_BYTES = 64 * 1024 * 1024
DRAFT_SECONDS = 24 * 60 * 60
_decode_slots = BoundedSemaphore(2)


class ImageProcessingBusy(RuntimeError):
    pass


def identifier(value: str) -> str:
    """Accept canonical generated identifiers only, never a caller-supplied path."""
    try:
        if str(UUID(value)) == value:
            return value
    except (ValueError, TypeError, AttributeError):
        pass
    raise LookupError("Image not found.")


def normalized_image(data: bytes) -> tuple[bytes, int, int]:
    if not data or len(data) > MAX_UPLOAD_BYTES:
        raise ValueError("图片需小于8MiB / Image must be at most8MiB.")
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(data)) as source:
                if source.format not in {"JPEG", "PNG", "WEBP"}:
                    raise ValueError("请选择JPEG、PNG或WEBP图片。")
                if getattr(source, "n_frames", 1) != 1:
                    raise ValueError("请选择静态图片 / Choose a still image.")
                if source.width * source.height > MAX_PIXELS:
                    raise ValueError("图片像素过大 / Image exceeds20 million pixels.")
                source.load()
                image = ImageOps.exif_transpose(source)
                image.thumbnail((MAX_EDGE, MAX_EDGE), Image.Resampling.LANCZOS)
                # Composite transparent pixels on white, without propagating EXIF.
                rgba = image.convert("RGBA")
                clean = Image.new("RGB", rgba.size, "white")
                clean.paste(rgba, mask=rgba.getchannel("A"))
                buffer = io.BytesIO()
                clean.save(buffer, format="JPEG", quality=90, optimize=True)
                result = buffer.getvalue()
                if len(result) > MAX_UPLOAD_BYTES:
                    raise ValueError("处理后图片仍过大，请裁剪后重试。")
                return result, clean.width, clean.height
    except (UnidentifiedImageError, OSError, SyntaxError) as error:
        raise ValueError("无法读取图片，请换用JPEG、PNG或WEBP。") from error
    except (Image.DecompressionBombWarning, Image.DecompressionBombError) as error:
        raise ValueError("图片像素过大 / Image exceeds the decode limit.") from error


def metadata(row: sqlite3.Row) -> dict:
    return {
        "id": row["id"],
        "mimeType": "image/jpeg",
        "bytes": row["bytes"],
        "width": row["width"],
        "height": row["height"],
    }


def bind_images(connection, user_id, conversation_id, turn_id, image_ids):
    """Participate in the existing begin-turn transaction; no partial binding."""
    for image_id in image_ids:
        changed = connection.execute(
            "UPDATE chat_images SET turn_id=? WHERE id=? AND user_id=? "
            "AND conversation_id=? AND turn_id IS NULL",
            (turn_id, image_id, user_id, conversation_id),
        ).rowcount
        if changed != 1:
            raise LookupError("Image not found or already submitted.")


def purge_orphan_files(db_path: Path, user_id: str | None = None) -> None:
    """Commit precedes cleanup; serialize against uploads to avoid file races."""
    root = db_path.parent / "chat_images"
    if (
        not root.exists()
        or root.is_symlink()
        or (user_id and not (root / identifier(user_id)).exists())
    ):
        return
    with closing(sqlite3.connect(db_path, timeout=10)) as connection, connection:
        connection.execute("BEGIN IMMEDIATE")
        if not connection.execute(
            "SELECT 1 FROM sqlite_master WHERE name='chat_images'"
        ).fetchone():
            return
        folders = [root / identifier(user_id)] if user_id else list(root.iterdir())
        for folder in folders:
            if not folder.is_dir() or folder.is_symlink():
                continue
            try:
                owner = identifier(folder.name)
            except LookupError:
                continue
            retained = {
                row[0] + ".jpg"
                for row in connection.execute(
                    "SELECT id FROM chat_images WHERE user_id=?", (owner,)
                )
            }
            for file in folder.iterdir():
                if file.suffix != ".jpg" or file.is_symlink():
                    continue
                try:
                    identifier(file.stem)
                except LookupError:
                    continue
                if file.name not in retained:
                    file.unlink(missing_ok=True)
            if not any(folder.iterdir()):
                folder.rmdir()


class ChatImageStore:
    def __init__(self, db_path: Path):
        self.db_path = db_path
        self.root = db_path.parent / "chat_images"
        with self.connect() as connection:
            connection.executescript("""
                CREATE TABLE IF NOT EXISTS chat_images (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    conversation_id TEXT NOT NULL REFERENCES conversations(id)
                      ON DELETE CASCADE,
                    turn_id TEXT, bytes INTEGER NOT NULL,
                    width INTEGER NOT NULL, height INTEGER NOT NULL,
                    created_at INTEGER NOT NULL
                );
                CREATE INDEX IF NOT EXISTS chat_images_owner
                  ON chat_images(user_id, conversation_id);
            """)

    @contextmanager
    def connect(self):
        connection = sqlite3.connect(self.db_path, timeout=10)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys=ON")
        try:
            with connection:
                yield connection
        finally:
            connection.close()

    def path(self, user_id, image_id):
        folder = self.root / identifier(user_id)
        target = folder / (identifier(image_id) + ".jpg")
        if self.root.is_symlink() or folder.is_symlink() or target.is_symlink():
            raise LookupError("Image not found.")
        return target

    @staticmethod
    def require_conversation(connection, user_id, conversation_id):
        if not connection.execute(
            "SELECT 1 FROM conversations c JOIN users u ON u.id=c.user_id "
            "WHERE c.id=? AND c.user_id=? AND u.save_consultations=1",
            (conversation_id, user_id),
        ).fetchone():
            raise LookupError("Conversation not found or consent withdrawn.")

    def expire(self):
        with self.connect() as connection:
            connection.execute(
                "DELETE FROM chat_images WHERE turn_id IS NULL AND created_at<?",
                (int(time.time()) - DRAFT_SECONDS,),
            )
        purge_orphan_files(self.db_path)

    def put(self, user_id, conversation_id, data):
        if not _decode_slots.acquire(timeout=3):
            raise ImageProcessingBusy("图片处理中，请稍后重试。")
        try:
            content, width, height = normalized_image(data)
        finally:
            _decode_slots.release()
        self.expire()
        image_id = str(uuid4())
        path = self.path(user_id, image_id)
        try:
            with self.connect() as connection:
                connection.execute("BEGIN IMMEDIATE")
                self.require_conversation(connection, user_id, conversation_id)
                used = connection.execute(
                    "SELECT COALESCE(SUM(bytes),0) FROM chat_images WHERE user_id=?",
                    (user_id,),
                ).fetchone()[0]
                if used + len(content) > OWNER_BYTES:
                    raise OverflowError("图片空间已满，请先删除不需要的对话。")
                self.root.mkdir(mode=0o700, parents=True, exist_ok=True)
                path.parent.mkdir(mode=0o700, exist_ok=True)
                # Recheck after directory creation, and refuse symlink targets.
                self.path(user_id, image_id)
                descriptor = os.open(
                    path,
                    os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW,
                    0o600,
                )
                with os.fdopen(descriptor, "wb") as handle:
                    handle.write(content)
                    handle.flush()
                    os.fsync(handle.fileno())
                connection.execute(
                    "INSERT INTO chat_images VALUES (?,?,?,?,?,?,?,?)",
                    (
                        image_id,
                        user_id,
                        conversation_id,
                        None,
                        len(content),
                        width,
                        height,
                        int(time.time()),
                    ),
                )
        except Exception:
            path.unlink(missing_ok=True)
            raise
        return {
            "id": image_id,
            "mimeType": "image/jpeg",
            "bytes": len(content),
            "width": width,
            "height": height,
        }

    def _row(self, connection, user_id, conversation_id, image_id):
        self.require_conversation(connection, user_id, conversation_id)
        row = connection.execute(
            "SELECT * FROM chat_images WHERE id=? AND user_id=? AND conversation_id=?",
            (identifier(image_id), user_id, conversation_id),
        ).fetchone()
        if row is None:
            raise LookupError("Image not found.")
        return row

    def get(self, user_id, conversation_id, image_id):
        with self.connect() as connection:
            row = self._row(connection, user_id, conversation_id, image_id)
            path = self.path(user_id, image_id)
            try:
                return metadata(row), path.read_bytes()
            except OSError as error:
                raise LookupError("Image file not found.") from error

    def remove(self, user_id, conversation_id, image_id):
        with self.connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            row = self._row(connection, user_id, conversation_id, image_id)
            if row["turn_id"] is not None:
                raise RuntimeError("已发送图片请随原消息删除。")
            connection.execute("DELETE FROM chat_images WHERE id=?", (image_id,))
        purge_orphan_files(self.db_path, user_id)

    def context_ids(self, user_id, conversation_id, current_ids, turn_id=None):
        with self.connect() as connection:
            self.require_conversation(connection, user_id, conversation_id)
            if current_ids:
                for image_id in current_ids:
                    row = self._row(connection, user_id, conversation_id, image_id)
                    if row["turn_id"] not in {None, turn_id}:
                        raise LookupError("Image was submitted with another turn.")
                return list(current_ids)
            return []

    def model_parts(self, user_id, conversation_id, image_ids):
        parts = []
        for image_id in image_ids:
            _, data = self.get(user_id, conversation_id, image_id)
            parts.append(
                {
                    "type": "image_url",
                    "image_url": {
                        "url": "data:image/jpeg;base64,"
                        + base64.b64encode(data).decode(),
                        "detail": "high",
                    },
                }
            )
        return parts
