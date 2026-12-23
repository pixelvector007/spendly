"""Secure media storage, binary image validation, and atomic upload helpers."""

import logging
import os
import re
import struct
import sys
import tempfile
from typing import Optional, Pattern, Tuple

from database.db import BASE_DIR

media_logger = logging.getLogger("spendly.security")

UPLOAD_FOLDER = (os.environ.get("UPLOAD_FOLDER") or "").strip() or os.path.join(BASE_DIR, "uploads")
AVATAR_UPLOAD_DIR = os.path.join(UPLOAD_FOLDER, "avatars")
RECEIPT_UPLOAD_DIR = os.path.join(UPLOAD_FOLDER, "receipts")
MAX_AVATAR_BYTES = 5 * 1024 * 1024
MAX_RECEIPT_BYTES = MAX_AVATAR_BYTES
MAX_IMAGE_DIMENSION = 8192

AVATAR_FILENAME_RE = re.compile(r"^avatar_\d+_[a-f0-9]{32}\.(?:png|jpg|webp)$")
RECEIPT_FILENAME_RE = re.compile(r"^receipt_\d+_\d+_[a-f0-9]{32}\.(?:png|jpg|webp)$")
ALLOWED_AVATAR_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
ALLOWED_AVATAR_MIMETYPES = {"image/jpeg", "image/jpg", "image/png", "image/webp", "application/octet-stream", ""}
INVALID_IMAGE_ERROR = "Please upload a valid JPEG, PNG, or WebP image (up to 5 MB)."


def safe_remove_uploaded_file(directory: str, filename: Optional[str], filename_pattern: Pattern[str]) -> None:
    """Delete an obsolete uploaded file strictly inside directory when filename matches pattern."""
    if not filename or not filename_pattern.match(str(filename)):
        return
    base_dir = os.path.realpath(directory)
    candidate = os.path.realpath(os.path.join(base_dir, os.path.basename(filename)))
    if not candidate.startswith(base_dir + os.sep):
        return
    if os.path.isfile(candidate):
        try:
            os.remove(candidate)
        except OSError as exc:
            media_logger.warning("Failed removing obsolete upload file %s: %s", filename, exc)


def get_avatar_upload_dir() -> str:
    """Resolve the active avatar upload directory, respecting test overrides on app."""
    app_mod = sys.modules.get("app")
    if app_mod is not None and hasattr(app_mod, "AVATAR_UPLOAD_DIR"):
        return str(getattr(app_mod, "AVATAR_UPLOAD_DIR"))
    return AVATAR_UPLOAD_DIR


def get_receipt_upload_dir() -> str:
    """Resolve the active receipt upload directory, respecting test overrides on app."""
    app_mod = sys.modules.get("app")
    if app_mod is not None and hasattr(app_mod, "RECEIPT_UPLOAD_DIR"):
        return str(getattr(app_mod, "RECEIPT_UPLOAD_DIR"))
    return RECEIPT_UPLOAD_DIR


def safe_remove_avatar_file(filename: Optional[str]) -> None:
    """Delete an obsolete avatar file strictly inside the active avatar upload directory."""
    safe_remove_uploaded_file(get_avatar_upload_dir(), filename, AVATAR_FILENAME_RE)


def safe_remove_receipt_file(filename: Optional[str]) -> None:
    """Delete an obsolete receipt file strictly inside the active receipt upload directory."""
    safe_remove_uploaded_file(get_receipt_upload_dir(), filename, RECEIPT_FILENAME_RE)


def ensure_upload_dirs() -> None:
    """Ensure configured avatar and receipt upload directories exist."""
    os.makedirs(get_avatar_upload_dir(), exist_ok=True)
    os.makedirs(get_receipt_upload_dir(), exist_ok=True)


def save_uploaded_image(directory: str, filename: str, raw_bytes: bytes) -> str:
    """Atomically write validated image bytes strictly within directory."""
    upload_dir = os.path.realpath(directory)
    os.makedirs(upload_dir, exist_ok=True)
    dest_path = os.path.realpath(os.path.join(upload_dir, os.path.basename(filename)))
    if not dest_path.startswith(upload_dir + os.sep):
        raise ValueError("Invalid upload destination.")

    fd, tmp_path = tempfile.mkstemp(prefix=".upload_", dir=upload_dir)
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(raw_bytes)
        os.replace(tmp_path, dest_path)
    except Exception:
        if os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                pass
        raise
    return dest_path


def validate_image_bytes(raw_bytes: bytes, mimetype: str = "", filename: str = "") -> Tuple[str, str]:
    """Validate uploaded bytes against real PNG, JPEG, or WebP headers and dimensions."""
    if not raw_bytes:
        raise ValueError("Please choose an image file to upload.")
    if len(raw_bytes) > MAX_AVATAR_BYTES:
        raise ValueError("Image size must be 5 MB or smaller.")

    clean_mime = (mimetype or "").split(";")[0].strip().lower()
    if clean_mime and clean_mime not in ALLOWED_AVATAR_MIMETYPES:
        raise ValueError(INVALID_IMAGE_ERROR)

    _, ext = os.path.splitext((filename or "").strip().lower())
    if ext and ext not in ALLOWED_AVATAR_EXTENSIONS:
        raise ValueError(INVALID_IMAGE_ERROR)

    # PNG validation
    if raw_bytes[:8] == b"\x89PNG\r\n\x1a\n" and len(raw_bytes) >= 33 and raw_bytes[12:16] == b"IHDR":
        w, h = struct.unpack(">II", raw_bytes[16:24])
        if 1 <= w <= MAX_IMAGE_DIMENSION and 1 <= h <= MAX_IMAGE_DIMENSION and b"IEND" in raw_bytes[24:]:
            return "png", "image/png"
        raise ValueError(INVALID_IMAGE_ERROR)

    # JPEG validation
    if raw_bytes[:3] == b"\xff\xd8\xff" and len(raw_bytes) >= 16:
        pos = 2
        sof_dims = None
        has_sos = False
        while pos < len(raw_bytes):
            if raw_bytes[pos] != 0xFF:
                break
            while pos < len(raw_bytes) and raw_bytes[pos] == 0xFF:
                pos += 1
            if pos >= len(raw_bytes):
                break
            marker = raw_bytes[pos]
            pos += 1
            if marker == 0x00 or (0xD0 <= marker <= 0xD8):
                continue
            if marker == 0xD9:
                break
            if marker == 0xDA:
                has_sos = True
                break
            if pos + 2 > len(raw_bytes):
                break
            seg_len = struct.unpack(">H", raw_bytes[pos : pos + 2])[0]
            if seg_len < 2 or pos + seg_len > len(raw_bytes):
                raise ValueError(INVALID_IMAGE_ERROR)
            if marker in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF) and seg_len >= 7:
                h, w = struct.unpack(">HH", raw_bytes[pos + 3 : pos + 7])
                sof_dims = (w, h)
            pos += seg_len

        if sof_dims and 1 <= sof_dims[0] <= MAX_IMAGE_DIMENSION and 1 <= sof_dims[1] <= MAX_IMAGE_DIMENSION and has_sos:
            return "jpg", "image/jpeg"
        raise ValueError(INVALID_IMAGE_ERROR)

    # WebP validation (RIFF....WEBP + VP8 / VP8L / VP8X)
    if raw_bytes[:4] == b"RIFF" and raw_bytes[8:12] == b"WEBP" and len(raw_bytes) >= 24:
        chunk_type = raw_bytes[12:16]
        w = h = 0
        if chunk_type == b"VP8 " and len(raw_bytes) >= 30 and raw_bytes[23:26] == b"\x9d\x01\x2a":
            w = struct.unpack("<H", raw_bytes[26:28])[0] & 0x3FFF
            h = struct.unpack("<H", raw_bytes[28:30])[0] & 0x3FFF
        elif chunk_type == b"VP8L" and len(raw_bytes) >= 25 and raw_bytes[20] == 0x2F:
            b0, b1, b2, b3 = raw_bytes[21:25]
            w = 1 + (((b1 & 0x3F) << 8) | b0)
            h = 1 + (((b3 & 0x0F) << 10) | (b2 << 2) | ((b1 & 0xC0) >> 6))
        elif chunk_type == b"VP8X" and len(raw_bytes) >= 30:
            w = 1 + int.from_bytes(raw_bytes[24:27], "little")
            h = 1 + int.from_bytes(raw_bytes[27:30], "little")
        if 1 <= w <= MAX_IMAGE_DIMENSION and 1 <= h <= MAX_IMAGE_DIMENSION:
            return "webp", "image/webp"

    raise ValueError(INVALID_IMAGE_ERROR)
