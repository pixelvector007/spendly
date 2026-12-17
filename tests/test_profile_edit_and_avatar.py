import os
import re
import sqlite3
import struct
import zlib
from io import BytesIO

import pytest

import app as app_module
from database import db as db_module


def _build_minimal_png(width=4, height=4):
    """Build a valid minimal RGBA PNG binary without external image dependencies."""
    raw_scanlines = b"".join(b"\x00" + (b"\x22\x88\xdd\xff" * width) for _ in range(height))

    def _chunk(tag, payload):
        crc = zlib.crc32(tag + payload) & 0xFFFFFFFF
        return struct.pack(">I", len(payload)) + tag + payload + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    idat = zlib.compress(raw_scanlines)
    return b"\x89PNG\r\n\x1a\n" + _chunk(b"IHDR", ihdr) + _chunk(b"IDAT", idat) + _chunk(b"IEND", b"")


def _build_minimal_jpeg(width=8, height=8):
    """Build minimal valid JPEG markers (SOI + APP0 + SOF0 + SOS + EOI) accepted by decoder checks."""
    sof0 = struct.pack(">BHHB", 8, height, width, 1) + b"\x01\x11\x00"
    sos = b"\x01\x01\x00\x00\x3f\x00"
    return (
        b"\xff\xd8"
        + b"\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00"
        + b"\xff\xc0"
        + struct.pack(">H", len(sof0) + 2)
        + sof0
        + b"\xff\xda"
        + struct.pack(">H", len(sos) + 2)
        + sos
        + b"\x00\x3f"
        + b"\xff\xd9"
    )


def _build_minimal_webp(width=8, height=8):
    """Build minimal valid RIFF WEBP VP8X container bytes."""
    w_bytes = (width - 1).to_bytes(3, "little")
    h_bytes = (height - 1).to_bytes(3, "little")
    vp8x_payload = b"\x00\x00\x00\x00" + w_bytes + h_bytes
    vp8x_chunk = b"VP8X" + struct.pack("<I", len(vp8x_payload)) + vp8x_payload
    riff_size = 4 + len(vp8x_chunk)
    return b"RIFF" + struct.pack("<I", riff_size) + b"WEBP" + vp8x_chunk


@pytest.fixture()
def isolated_app(tmp_path, monkeypatch):
    """Run Flask against an isolated SQLite database and isolated avatar upload directory."""
    db_file = tmp_path / "test_profile_edit.db"
    avatar_dir = tmp_path / "avatars"

    monkeypatch.setattr(db_module, "DB_PATH", str(db_file))
    monkeypatch.setattr(app_module, "AVATAR_UPLOAD_DIR", str(avatar_dir))
    app_module.app.config["TESTING"] = True

    db_module.init_db()
    db_module.seed_db()

    with app_module.app.test_client() as client:
        yield client, str(db_file), avatar_dir


def _login(client, email, password):
    return client.post(
        "/login",
        data={"email": email, "password": password},
        follow_redirects=False,
    )


def _register_user(client, name, email, password="password123"):
    return client.post(
        "/register",
        data={"name": name, "email": email, "password": password},
        follow_redirects=False,
    )


def test_redesigned_profile_and_analytics_layout_separation(isolated_app):
    client, _, _ = isolated_app
    _login(client, "demo@spendly.com", "demo123")

    # /profile renders personal/account management only (no financial dashboard widgets)
    response = client.get("/profile")
    assert response.status_code == 200
    html = response.get_data(as_text=True)

    assert "Personal Information" in html
    assert "Account Preferences" in html
    assert "Account Security" in html
    assert "Account Management" in html
    assert "Account status" in html
    assert 'id="openEditProfileBtn"' in html
    assert 'id="editProfileModal"' in html
    assert 'id="avatarCropCanvas"' in html
    assert 'src="/static/js/profile_editor.js"' in html
    assert 'id="financialOverviewSection"' not in html
    assert 'id="dynamicSpendingCard"' not in html
    assert ">Username<" not in html

    # /dashboard hosts the minimalist Spendly Apple card (not duplicated on /analytics)
    dash_html = client.get("/dashboard").get_data(as_text=True)
    assert "spending-card-brand" in dash_html
    assert 'id="dynamicSpendingCard"' in dash_html
    assert "spending-visual-sculpture" in dash_html
    assert "spending-card-chip" not in dash_html
    assert "spending-card-waves" not in dash_html

    analytics_html = client.get("/analytics").get_data(as_text=True)
    assert 'id="dynamicSpendingCard"' not in analytics_html
    assert 'id="spendingCardSection"' not in analytics_html
    for dock_label in ("Home", "Expenses", "Analytics", "Profile"):
        assert f'<span class="liquid-dock-label">{dock_label}</span>' in analytics_html
    assert '<span class="liquid-dock-label">Budgets</span>' not in analytics_html


def test_edit_profile_updates_name_email_session_and_rejects_invalid_inputs(isolated_app):
    client, db_file, _ = isolated_app
    _register_user(client, "Secondary User", "other@spendly.com")
    _login(client, "demo@spendly.com", "demo123")

    before = db_module.get_user_by_email("demo@spendly.com")
    assert before is not None

    # Invalid cases must fail without mutating DB
    blank_res = client.post("/api/profile", json={"name": "   ", "email": "demo@spendly.com"})
    assert blank_res.status_code == 400
    assert "full name" in blank_res.get_json()["error"].lower()

    bad_email_res = client.post("/api/profile", json={"name": "Aarav Mehta", "email": "not-an-email"})
    assert bad_email_res.status_code == 400

    dup_email_res = client.post("/api/profile", json={"name": "Aarav Mehta", "email": "OTHER@spendly.com"})
    assert dup_email_res.status_code == 400
    assert "already exists" in dup_email_res.get_json()["error"].lower()

    # Valid update (attempting to spoof read-only fields must be ignored)
    ok_res = client.post(
        "/api/profile",
        json={
            "id": 9999,
            "created_at": "1999-01-01 00:00:00",
            "name": "Aarav Mehta",
            "email": "AARAV@Spendly.com",
        },
    )
    assert ok_res.status_code == 200
    payload = ok_res.get_json()
    assert payload["user"]["name"] == "Aarav Mehta"
    assert payload["user"]["email"] == "aarav@spendly.com"
    assert payload["user"]["initials"] == "AM"

    after = db_module.get_user_by_id(before["id"])
    assert after["id"] == before["id"]
    assert after["created_at"] == before["created_at"]
    assert after["name"] == "Aarav Mehta"
    assert after["email"] == "aarav@spendly.com"

    # Updated values render on /profile and navbar immediately
    profile_html = client.get("/profile").get_data(as_text=True)
    assert "Aarav Mehta" in profile_html
    assert "aarav@spendly.com" in profile_html
    assert "AM" in profile_html

    # Persists across logout and re-login using the updated email
    client.get("/logout")
    relogin = _login(client, "aarav@spendly.com", "demo123")
    assert relogin.status_code == 302
    assert "/dashboard" in relogin.headers["Location"]

    conn = sqlite3.connect(db_file)
    try:
        row = conn.execute("SELECT name, email FROM users WHERE id = ?", (before["id"],)).fetchone()
        assert row == ("Aarav Mehta", "aarav@spendly.com")
    finally:
        conn.close()


@pytest.mark.parametrize(
    ("filename", "mimetype", "builder", "expected_ext", "expected_prefix"),
    [
        ("photo.png", "image/png", _build_minimal_png, "png", b"\x89PNG\r\n\x1a\n"),
        ("photo.jpg", "image/jpeg", _build_minimal_jpeg, "jpg", b"\xff\xd8\xff"),
        ("photo.webp", "image/webp", _build_minimal_webp, "webp", b"RIFF"),
    ],
)
def test_avatar_upload_supports_png_jpeg_webp_and_persists_across_app(
    isolated_app, filename, mimetype, builder, expected_ext, expected_prefix
):
    client, _, avatar_dir = isolated_app
    _login(client, "demo@spendly.com", "demo123")

    image_bytes = builder()
    res = client.post(
        "/api/profile/avatar",
        data={"avatar": (BytesIO(image_bytes), filename, mimetype)},
        content_type="multipart/form-data",
    )
    assert res.status_code == 200
    body = res.get_json()
    stored_name = body["profile_picture"]
    avatar_url = body["avatar_url"]

    assert stored_name.endswith(f".{expected_ext}")
    assert avatar_url == f"/avatars/{stored_name}"
    assert (avatar_dir / stored_name).is_file()

    # Served safely with nosniff header
    served = client.get(avatar_url)
    assert served.status_code == 200
    assert served.headers.get("X-Content-Type-Options") == "nosniff"
    assert served.data.startswith(expected_prefix)

    # Profile page, navbar avatar, and bottom dock display the circular image
    profile_html = client.get("/profile").get_data(as_text=True)
    assert f'src="{avatar_url}"' in profile_html
    assert "nav-user-avatar-img" in profile_html
    assert "dock-user-avatar-img" in profile_html

    # Authenticated dashboard also displays the user avatar consistently in navbar & dock
    home_html = client.get("/dashboard").get_data(as_text=True)
    assert f'src="{avatar_url}"' in home_html
    assert "nav-user-avatar-img" in home_html

    # Persists across logout and fresh login
    client.get("/logout")
    _login(client, "demo@spendly.com", "demo123")
    relogin_html = client.get("/profile").get_data(as_text=True)
    assert f'src="{avatar_url}"' in relogin_html


def test_avatar_replace_and_delete_remove_obsolete_files_and_restore_default(isolated_app):
    client, _, avatar_dir = isolated_app
    _login(client, "demo@spendly.com", "demo123")

    first = client.post(
        "/api/profile/avatar",
        data={"avatar": (BytesIO(_build_minimal_png()), "first.png", "image/png")},
        content_type="multipart/form-data",
    )
    assert first.status_code == 200
    first_file = first.get_json()["profile_picture"]
    assert (avatar_dir / first_file).is_file()

    # Replace removes old file cleanly
    second = client.post(
        "/api/profile/avatar",
        data={"avatar": (BytesIO(_build_minimal_jpeg()), "second.jpg", "image/jpeg")},
        content_type="multipart/form-data",
    )
    assert second.status_code == 200
    second_file = second.get_json()["profile_picture"]
    assert second_file != first_file
    assert not (avatar_dir / first_file).exists()
    assert (avatar_dir / second_file).is_file()

    # Delete clears DB column, deletes disk file, and restores the default banknote fallback
    deleted = client.delete("/api/profile/avatar")
    assert deleted.status_code == 200
    del_body = deleted.get_json()
    assert del_body["profile_picture"] is None
    assert del_body["avatar_url"] is None
    assert not (avatar_dir / second_file).exists()

    user = db_module.get_user_by_email("demo@spendly.com")
    assert user["profile_picture"] is None

    profile_html = client.get("/profile").get_data(as_text=True)
    assert "Default banknote" in profile_html
    assert f"/avatars/{second_file}" not in profile_html


def test_avatar_validation_rejects_oversized_spoofed_and_corrupt_files(isolated_app):
    client, _, avatar_dir = isolated_app
    _login(client, "demo@spendly.com", "demo123")

    # Missing file
    missing = client.post("/api/profile/avatar", data={}, content_type="multipart/form-data")
    assert missing.status_code == 400

    # Fake bytes disguised as PNG
    spoofed_bytes = client.post(
        "/api/profile/avatar",
        data={"avatar": (BytesIO(b"<svg onload=alert(1)></svg>"), "avatar.png", "image/png")},
        content_type="multipart/form-data",
    )
    assert spoofed_bytes.status_code == 400

    # Valid PNG bytes disguised with SVG MIME type
    spoofed_mime = client.post(
        "/api/profile/avatar",
        data={"avatar": (BytesIO(_build_minimal_png()), "avatar.png", "image/svg+xml")},
        content_type="multipart/form-data",
    )
    assert spoofed_mime.status_code == 400

    # Valid PNG bytes with disallowed extension
    spoofed_ext = client.post(
        "/api/profile/avatar",
        data={"avatar": (BytesIO(_build_minimal_png()), "avatar.svg", "image/png")},
        content_type="multipart/form-data",
    )
    assert spoofed_ext.status_code == 400

    # Oversized > 5 MB file
    oversized_payload = _build_minimal_png() + (b"\x00" * (5 * 1024 * 1024 + 64))
    oversized = client.post(
        "/api/profile/avatar",
        data={"avatar": (BytesIO(oversized_payload), "huge.png", "image/png")},
        content_type="multipart/form-data",
    )
    assert oversized.status_code == 400
    assert "5 mb" in oversized.get_json()["error"].lower()

    # Path traversal and invalid filenames return 404
    assert client.get("/avatars/../app.py").status_code == 404
    assert client.get("/avatars/avatar_1_bad.txt").status_code == 404
    assert client.get("/avatars/avatar_1_" + ("a" * 32) + ".png").status_code == 404

    assert not avatar_dir.exists() or list(avatar_dir.iterdir()) == []


def test_avatar_and_profile_endpoints_enforce_authentication_and_user_isolation(isolated_app):
    client, _, avatar_dir = isolated_app

    # Unauthenticated access blocked
    assert client.post("/api/profile", json={"name": "Hack", "email": "h@x.com"}).status_code == 302
    assert client.post(
        "/api/profile/avatar",
        data={"avatar": (BytesIO(_build_minimal_png()), "p.png", "image/png")},
        content_type="multipart/form-data",
    ).status_code == 302
    assert client.delete("/api/profile/avatar").status_code == 302

    # User A uploads an avatar
    _login(client, "demo@spendly.com", "demo123")
    res_a = client.post(
        "/api/profile/avatar",
        data={"avatar": (BytesIO(_build_minimal_png()), "a.png", "image/png")},
        content_type="multipart/form-data",
    )
    file_a = res_a.get_json()["profile_picture"]
    client.get("/logout")

    # User B registers, uploads, and deletes - must not affect User A
    _register_user(client, "User Two", "two@spendly.com")
    _login(client, "two@spendly.com", "password123")

    res_b = client.post(
        "/api/profile/avatar",
        data={"avatar": (BytesIO(_build_minimal_jpeg()), "b.jpg", "image/jpeg")},
        content_type="multipart/form-data",
    )
    file_b = res_b.get_json()["profile_picture"]
    assert file_b != file_a
    assert re.match(r"^avatar_\d+_[a-f0-9]{32}\.jpg$", file_b)

    client.delete("/api/profile/avatar")

    user_a = db_module.get_user_by_email("demo@spendly.com")
    user_b = db_module.get_user_by_email("two@spendly.com")
    assert user_a["profile_picture"] == file_a
    assert user_b["profile_picture"] is None
    assert (avatar_dir / file_a).is_file()
    assert not (avatar_dir / file_b).exists()
