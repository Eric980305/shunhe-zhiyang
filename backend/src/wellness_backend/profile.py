"""Bounded, metadata-free avatars for authenticated account profiles."""

from __future__ import annotations

import warnings
from io import BytesIO

from PIL import Image, UnidentifiedImageError

MAX_AVATAR_BYTES = 1024 * 1024


def normalize_avatar(data: bytes) -> bytes:
    """Decode a small raster only; never retain uploaded paths, metadata or SVG."""
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(BytesIO(data), formats=("PNG", "JPEG", "WEBP")) as image:
                if image.width * image.height > 4_000_000:
                    raise ValueError("Avatar image is too large.")
                image.load()
                image.thumbnail((256, 256), Image.Resampling.LANCZOS)
                # A new image drops EXIF, comments and all source metadata.
                clean = Image.new("RGB", image.size, "white")
                rgba = image.convert("RGBA")
                clean.paste(rgba, mask=rgba.getchannel("A"))
                output = BytesIO()
                clean.save(output, format="PNG")
                return output.getvalue()
    except (
        OSError,
        ValueError,
        UnidentifiedImageError,
        Image.DecompressionBombError,
        Image.DecompressionBombWarning,
    ):
        raise ValueError(
            "Choose a valid PNG, JPEG or WebP avatar under 4 megapixels."
        ) from None
