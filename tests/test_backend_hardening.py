"""Comprehensive tests for Spendly backend security, precision, migrations, pagination, and consistency."""

from io import BytesIO, StringIO
import logging
from pathlib import Path
import re
import sqlite3
import sys

import pytest

ROOT_DIR = str(Path(__file__).resolve().parent.parent)
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

import app as app_module
from database import db as db_module
from utils.security import rate_limiter


@pytest.fixture
def hardened_env(tmp_path, monkeypatch):
    """Provide an isolated SQLite DB and temporary upload directories without touching real user data."""
    db_file = tmp_path / "hardening.db"
    avatar_dir = tmp_path / "avatars"
    receipt_dir = tmp_path / "receipts"

    monkeypatch.setattr(db_module, "DB_PATH", str(db_file))
    monkeypatch.setattr(app_module, "AVATAR_UPLOAD_DIR", str(avatar_dir))
    monkeypatch.setattr(app_module, "RECEIPT_UPLOAD_DIR", str(receipt_dir))

    app_module.app.config["TESTING"] = True
    app_module.app.config["CSRF_ENABLED"] = False
    app_module.app.config["RATE_LIMIT_ENABLED"] = False
    rate_limiter.clear()

    db_module.init_db()
    db_module.seed_db()

    with app_module.app.test_client() as client:
        yield client, db_file, avatar_dir, receipt_dir

    rate_limiter.clear()
    app_module.app.config["CSRF_ENABLED"] = False
    app_module.app.config["RATE_LIMIT_ENABLED"] = False


def _register_and_login(client, name="Hardening User", email="harden@spendly.com", password="password123"):
    client.get("/logout")
    reg = client.post("/register", data={"name": name, "email": email, "password": password})
    assert reg.status_code == 302
    login = client.post("/login", data={"email": email, "password": password})
    assert login.status_code == 302


def _extract_csrf_meta(html: str) -> str:
    match = re.search(r'<meta\s+name="csrf-token"\s+content="([^"]+)"', html)
    assert match is not None
    return match.group(1)


def _extract_csrf_input(html: str) -> str:
    match = re.search(r'name="csrf_token"\s+value="([^"]+)"', html)
    assert match is not None
    return match.group(1)


def test_sqlite_schema_migrations_indexes_and_rollback(hardened_env):
    """Verify schema_migrations versioning, required indexes, foreign keys, and transaction rollback."""
    _client, db_file, _avatar_dir, _receipt_dir = hardened_env

    # Calling init_db again must be idempotent and preserve user rows
    before_count = db_module.get_user_by_email("demo@spendly.com")
    assert before_count is not None
    db_module.init_db()
    assert db_module.get_user_by_email("demo@spendly.com") is not None

    with db_module.db_session() as conn:
        fk_enabled = conn.execute("PRAGMA foreign_keys").fetchone()[0]
        assert fk_enabled == 1

        versions = [
            row["version"]
            for row in conn.execute("SELECT version FROM schema_migrations ORDER BY version").fetchall()
        ]
        assert versions == [1, 2]

        indexes = {
            row["name"]
            for row in conn.execute("SELECT name FROM sqlite_master WHERE type = 'index'").fetchall()
        }
        for expected_idx in {
            "idx_users_lower_email",
            "idx_expenses_user_date_id",
            "idx_expenses_user_category_date",
            "idx_expenses_user_recurring",
            "idx_budgets_user_month",
            "idx_recurring_due",
            "idx_expenses_receipt",
        }:
            assert expected_idx in indexes

        # Foreign key rejection for invalid user_id
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute(
                "INSERT INTO expenses (user_id, amount, category, date, description) VALUES (?, ?, ?, ?, ?)",
                (999999, 50.0, "Food & Dining", "2026-04-01", "Orphan"),
            )

    # Multi-step db_transaction rollback test: partial insert must revert cleanly
    with pytest.raises(RuntimeError):
        with db_module.db_transaction(immediate=True) as conn:
            conn.execute(
                "INSERT INTO expenses (user_id, amount, category, date, description, title) VALUES (?, ?, ?, ?, ?, ?)",
                (before_count["id"], 999.0, "Other", "2026-04-02", "Should rollback", "Should rollback"),
            )
            raise RuntimeError("Simulated mid-transaction failure")

    with db_module.db_session() as conn:
        rolled_back = conn.execute(
            "SELECT COUNT(*) FROM expenses WHERE description = 'Should rollback'"
        ).fetchone()[0]
        assert rolled_back == 0
        assert db_file.exists()


def test_auth_rate_limiting_and_password_bounds(hardened_env, monkeypatch):
    """Rate limiter blocks excessive login/register bursts and rejects extreme password lengths."""
    client, _db_file, _avatar_dir, _receipt_dir = hardened_env
    monkeypatch.setitem(app_module.app.config, "RATE_LIMIT_ENABLED", True)
    rate_limiter.clear()

    # Overly long password DoS prevention
    huge_pwd = "A" * 200
    reg_long = client.post(
        "/register",
        data={"name": "Long Pwd", "email": "longpwd@spendly.com", "password": huge_pwd},
    )
    assert reg_long.status_code == 200
    assert "128 characters" in reg_long.get_data(as_text=True)

    # Exhaust sign-in rate limit (15 attempts / 60s)
    for idx in range(15):
        resp = client.post("/login", data={"email": "demo@spendly.com", "password": f"wrong-{idx}"})
        assert resp.status_code == 200

    blocked = client.post("/login", data={"email": "demo@spendly.com", "password": "wrong-final"})
    assert blocked.status_code == 429
    assert "Too many sign-in attempts" in blocked.get_data(as_text=True)


def test_csrf_protection_headers_and_cookies(hardened_env, monkeypatch):
    """Verify session cookie attributes, CSRF validation, CSP, and no-store cache headers."""
    client, _db_file, _avatar_dir, _receipt_dir = hardened_env

    assert app_module.app.config["SESSION_COOKIE_HTTPONLY"] is True
    assert app_module.app.config["SESSION_COOKIE_SAMESITE"] == "Lax"
    assert int(app_module.app.config["PERMANENT_SESSION_LIFETIME"].total_seconds()) == 7 * 86400

    monkeypatch.setitem(app_module.app.config, "CSRF_ENABLED", True)

    login_html = client.get("/login").get_data(as_text=True)
    login_csrf = _extract_csrf_input(login_html)

    # Missing CSRF token on login POST must be rejected with 403
    no_csrf = client.post("/login", data={"email": "demo@spendly.com", "password": "demo123"})
    assert no_csrf.status_code == 403

    # Cross-origin Origin header must be rejected even with token
    bad_origin = client.post(
        "/login",
        data={"email": "demo@spendly.com", "password": "demo123", "csrf_token": login_csrf},
        headers={"Origin": "https://attacker.example"},
    )
    assert bad_origin.status_code == 403

    # Valid CSRF token allows sign-in
    ok_login = client.post(
        "/login",
        data={"email": "demo@spendly.com", "password": "demo123", "csrf_token": login_csrf},
    )
    assert ok_login.status_code == 302

    dash_resp = client.get("/dashboard")
    assert dash_resp.status_code == 200
    assert dash_resp.headers.get("X-Content-Type-Options") == "nosniff"
    assert dash_resp.headers.get("X-Frame-Options") == "SAMEORIGIN"
    assert "Content-Security-Policy" in dash_resp.headers
    assert "no-store" in (dash_resp.headers.get("Cache-Control") or "")

    api_csrf = _extract_csrf_meta(dash_resp.get_data(as_text=True))

    # Mutating JSON endpoint without X-CSRFToken returns 403 JSON
    blocked_api = client.post(
        "/api/expenses",
        json={"amount": 50, "category": "Food & Dining", "date": "2026-04-01", "title": "Tea"},
    )
    assert blocked_api.status_code == 403
    assert "CSRF" in blocked_api.get_json()["error"]

    # Mutating JSON endpoint with valid X-CSRFToken succeeds
    ok_api = client.post(
        "/api/expenses",
        json={"amount": 50, "category": "Food & Dining", "date": "2026-04-01", "title": "Tea"},
        headers={"X-CSRFToken": api_csrf},
    )
    assert ok_api.status_code == 201
    assert "no-store" in (ok_api.headers.get("Cache-Control") or "")


def test_decimal_precision_validation_and_analytics_consistency(hardened_env):
    """Validate Decimal precision (no float drift), strict validators, empty states, and Dashboard/Analytics parity."""
    client, _db_file, _avatar_dir, _receipt_dir = hardened_env
    _register_and_login(client, "Decimal User", "decimal@spendly.com")

    # Empty state parity across summary, categories, overview, dashboard
    empty_sum = client.get("/api/profile/summary").get_json()
    empty_over = client.get("/api/profile/overview").get_json()
    assert empty_sum["total_spent"] == 0.0
    assert empty_over["summary"]["total_spent"] == 0.0
    assert empty_over["spending_card"]["is_empty"] is True

    # Floating-point trap test: 0.1 + 0.2 + 0.3 == 0.60 exactly
    for idx, amt in enumerate(["0.1", "0.20", "0.3"]):
        res = client.post(
            "/api/expenses",
            json={
                "amount": amt,
                "category": "Food & Dining",
                "date": "2024-02-29",  # Valid leap-year date
                "title": f"Precision {idx}",
                "payment_method": "UPI",
            },
        )
        assert res.status_code == 201

    # Add cross-year expense and budget for unified totals check
    res_x = client.post(
        "/api/expenses",
        json={
            "amount": "100.55",
            "category": "Transportation",
            "date": "2025-12-31",
            "title": "New Year Ride",
        },
    )
    assert res_x.status_code == 201

    sum_all = client.get("/api/profile/summary").get_json()
    cat_all = client.get("/api/profile/categories").get_json()
    over_all = client.get("/api/profile/overview").get_json()
    dash_html = client.get("/dashboard").get_data(as_text=True)

    assert sum_all["total_spent"] == 101.15
    assert sum_all["formatted_total_spent"] == "₹101.15"
    assert cat_all["total_spent"] == sum_all["total_spent"]
    assert over_all["summary"]["total_spent"] == sum_all["total_spent"]
    assert over_all["spending_card"]["total_spent"] == sum_all["total_spent"]
    assert "₹101.15" in dash_html

    # Filtered period parity (2024 leap day only: 0.1 + 0.2 + 0.3 = 0.60)
    sum_leap = client.get("/api/profile/summary?period=custom&start_date=2024-02-29&end_date=2024-02-29").get_json()
    over_leap = client.get("/api/profile/overview?period=custom&start_date=2024-02-29&end_date=2024-02-29").get_json()
    assert sum_leap["total_spent"] == 0.6
    assert sum_leap["formatted_total_spent"] == "₹0.60"
    assert over_leap["summary"]["total_spent"] == 0.6
    assert over_leap["summary"]["formatted_total_spent"] == "₹0.60"

    # Strict validation rejection matrix
    invalid_payloads = [
        {"amount": 0.001, "category": "Food & Dining", "date": "2026-04-01"},
        {"amount": True, "category": "Food & Dining", "date": "2026-04-01"},
        {"amount": "NaN", "category": "Food & Dining", "date": "2026-04-01"},
        {"amount": "Infinity", "category": "Food & Dining", "date": "2026-04-01"},
        {"amount": -25, "category": "Food & Dining", "date": "2026-04-01"},
        {"amount": 100000001, "category": "Food & Dining", "date": "2026-04-01"},
        {"amount": 50, "category": "Income", "date": "2026-04-01"},
        {"amount": 50, "category": "Food & Dining", "date": "1899-12-31"},
        {"amount": 50, "category": "Food & Dining", "date": "2099-01-01"},
        {"amount": 50, "category": "Food & Dining", "date": "2025-02-29"},
        {"amount": 50, "category": "Food & Dining", "date": "2026-04-01", "payment_method": "Bitcoin"},
    ]
    for bad in invalid_payloads:
        r = client.post("/api/expenses", json=bad)
        assert r.status_code == 400, f"Expected 400 for payload {bad}, got {r.status_code}"


def test_pagination_error_handling_and_upload_security(hardened_env):
    """Test transaction pagination metadata, malformed JSON handling, 404/405/413 JSON responses, and spoofed uploads."""
    client, _db_file, _avatar_dir, _receipt_dir = hardened_env
    _register_and_login(client, "Paginated User", "page@spendly.com")

    for i in range(12):
        resp = client.post(
            "/api/expenses",
            json={
                "amount": 10 + i,
                "category": "Shopping",
                "date": f"2026-04-{i + 1:02d}",
                "title": f"Item {i + 1}",
            },
        )
        assert resp.status_code == 201

    page_1 = client.get("/api/profile/transactions?page=1&limit=5").get_json()
    assert page_1["count"] == 5
    assert page_1["total_count"] == 12
    assert page_1["page"] == 1
    assert page_1["per_page"] == 5
    assert page_1["total_pages"] == 3
    assert page_1["has_next"] is True
    assert page_1["has_prev"] is False

    page_3 = client.get("/api/profile/transactions?page=3&limit=5").get_json()
    assert page_3["count"] == 2
    assert page_3["page"] == 3
    assert page_3["has_next"] is False
    assert page_3["has_prev"] is True

    # Malformed or non-dict JSON bodies must never raise 500
    list_json = client.post("/api/expenses", json=[1, 2, 3])
    assert list_json.status_code == 400
    assert "error" in list_json.get_json()

    broken_json = client.post("/api/expenses", data="{not valid json", content_type="application/json")
    assert broken_json.status_code == 400
    assert "error" in broken_json.get_json()

    # Consistent JSON 404 / 405 handlers without tracebacks
    not_found = client.get("/api/expenses/999999")
    assert not_found.status_code == 404
    assert not_found.get_json()["error"]

    wrong_method = client.post("/api/profile/summary")
    assert wrong_method.status_code == 405
    assert "Method not allowed" in wrong_method.get_json()["error"]

    # Upload validation: oversize payload triggers 400/413 cleanly and spoofed executable rejected
    oversize_avatar = client.post(
        "/api/profile/avatar",
        data={"avatar": (BytesIO(b"x" * (6 * 1024 * 1024 + 512)), "huge.png", "image/png")},
        content_type="multipart/form-data",
    )
    assert oversize_avatar.status_code in (400, 413)
    assert "error" in oversize_avatar.get_json()

    spoofed = client.post(
        "/api/profile/avatar",
        data={"avatar": (BytesIO(b"#!/bin/sh\nrm -rf /\n"), "shell.png", "image/png")},
        content_type="multipart/form-data",
    )
    assert spoofed.status_code == 400
    assert "JPEG, PNG, or WebP" in spoofed.get_json()["error"]


def test_security_logging_masks_sensitive_data_and_hides_internal_errors(hardened_env, monkeypatch):
    """Security logs mask emails without emitting secrets, and internal exceptions never leak in JSON 500 responses."""
    client, _db_file, _avatar_dir, _receipt_dir = hardened_env
    secret_password = "SuperSecretPassword!99"

    log_buf = StringIO()
    mem_handler = logging.StreamHandler(log_buf)
    mem_handler.setLevel(logging.INFO)
    sec_logger = logging.getLogger("spendly.security")
    sec_logger.addHandler(mem_handler)
    try:
        client.post(
            "/register",
            data={"name": "Logger Test", "email": "sensitive.user@spendly.com", "password": secret_password},
        )
        client.post(
            "/login",
            data={"email": "sensitive.user@spendly.com", "password": "WrongPassword!11"},
        )
    finally:
        sec_logger.removeHandler(mem_handler)

    err_output = log_buf.getvalue()
    assert "se***@spendly.com" in err_output
    assert "sensitive.user@spendly.com" not in err_output
    assert secret_password not in err_output
    assert "WrongPassword!11" not in err_output

    # Simulated DB exception on API route returns clean JSON 500 without leaking exception text
    _register_and_login(client, "Error Test", "error.test@spendly.com")

    def _boom(*_args, **_kwargs):
        raise RuntimeError("SECRET_INTERNAL_STACK_DETAIL")

    monkeypatch.setattr("routes.analytics_api.get_user_expense_summary", _boom)
    monkeypatch.setitem(app_module.app.config, "PROPAGATE_EXCEPTIONS", False)
    resp_500 = client.get("/api/profile/summary")
    assert resp_500.status_code == 500
    body = resp_500.get_json()
    assert body is not None and "error" in body
    assert "SECRET_INTERNAL_STACK_DETAIL" not in body["error"]
    assert "Traceback" not in resp_500.get_data(as_text=True)


def test_production_config_env_paths_secret_guard_and_healthcheck(tmp_path, monkeypatch, hardened_env):
    """Verify DB_PATH/UPLOAD_FOLDER env overrides, production SECRET_KEY fail-fast, and /health."""
    import importlib
    import config as config_module

    client, _db_file, _avatar_dir, _receipt_dir = hardened_env

    # /health returns lightweight 200 JSON without internal data
    health = client.get("/health")
    assert health.status_code == 200
    assert health.get_json() == {"status": "ok"}

    # DB_PATH creates parent directories and writes strictly to configured path
    custom_db = tmp_path / "nested_volume" / "prod_spendly.db"
    monkeypatch.setattr(db_module, "DB_PATH", str(custom_db))
    db_module.init_db()
    assert custom_db.exists()

    # UPLOAD_FOLDER configures both avatar and receipt subdirs
    custom_uploads = tmp_path / "volume_uploads"
    monkeypatch.setenv("UPLOAD_FOLDER", str(custom_uploads))
    monkeypatch.setenv("DB_PATH", str(custom_db))
    import utils.media as media_module

    importlib.reload(media_module)
    try:
        assert media_module.AVATAR_UPLOAD_DIR == str(custom_uploads / "avatars")
        assert media_module.RECEIPT_UPLOAD_DIR == str(custom_uploads / "receipts")
        monkeypatch.setattr(app_module, "AVATAR_UPLOAD_DIR", media_module.AVATAR_UPLOAD_DIR)
        monkeypatch.setattr(app_module, "RECEIPT_UPLOAD_DIR", media_module.RECEIPT_UPLOAD_DIR)
        media_module.ensure_upload_dirs()
        assert (custom_uploads / "avatars").is_dir()
        assert (custom_uploads / "receipts").is_dir()
    finally:
        monkeypatch.delenv("UPLOAD_FOLDER", raising=False)
        monkeypatch.delenv("DB_PATH", raising=False)
        importlib.reload(media_module)

    # Production mode without SECRET_KEY must fail safely instead of generating an ephemeral key
    monkeypatch.setenv("SPENDLY_ENV", "production")
    monkeypatch.delenv("SECRET_KEY", raising=False)
    try:
        with pytest.raises(RuntimeError, match="SECRET_KEY"):
            importlib.reload(config_module)
    finally:
        monkeypatch.setenv("SPENDLY_ENV", "development")
        importlib.reload(config_module)
