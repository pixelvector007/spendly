import calendar
from datetime import date, timedelta
from io import BytesIO
from pathlib import Path
import re
import struct
import sys
import zlib

import pytest

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

import app as app_module
from database import db as db_module


def _build_minimal_png(width=4, height=4):
    """Build a minimal valid RGBA PNG binary without external image packages."""
    raw_scanlines = b"".join(b"\x00" + (b"\x22\x88\xdd\xff" * width) for _ in range(height))

    def _chunk(tag, payload):
        crc = zlib.crc32(tag + payload) & 0xFFFFFFFF
        return struct.pack(">I", len(payload)) + tag + payload + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    idat = zlib.compress(raw_scanlines)
    return b"\x89PNG\r\n\x1a\n" + _chunk(b"IHDR", ihdr) + _chunk(b"IDAT", idat) + _chunk(b"IEND", b"")


def _build_minimal_jpeg(width=8, height=8):
    """Build minimal valid JPEG bytes accepted by Spendly image validation."""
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


@pytest.fixture
def isolated_env(tmp_path, monkeypatch):
    """Provide an isolated SQLite DB and temporary avatar/receipt directories."""
    db_file = tmp_path / "test_fintech.db"
    avatar_dir = tmp_path / "avatars"
    receipt_dir = tmp_path / "receipts"

    monkeypatch.setattr(db_module, "DB_PATH", str(db_file))
    monkeypatch.setattr(app_module, "AVATAR_UPLOAD_DIR", str(avatar_dir))
    monkeypatch.setattr(app_module, "RECEIPT_UPLOAD_DIR", str(receipt_dir))

    app_module.app.config["TESTING"] = True
    db_module.init_db()
    db_module.seed_db()

    with app_module.app.test_client() as client:
        yield client, avatar_dir, receipt_dir


def _register_and_login(client, name, email, password="password123"):
    client.get("/logout")
    reg_resp = client.post("/register", data={"name": name, "email": email, "password": password})
    assert reg_resp.status_code in (200, 302)
    login_resp = client.post("/login", data={"email": email, "password": password})
    assert login_resp.status_code == 302
    return db_module.get_user_by_email(email)


def _month_shift(anchor_day, delta_months):
    year = anchor_day.year
    month = anchor_day.month + delta_months
    while month <= 0:
        month += 12
        year -= 1
    while month > 12:
        month -= 12
        year += 1
    return f"{year:04d}-{month:02d}"


def test_theme_preference_persistence_hydration_and_dark_styles(isolated_env):
    """Dark/Light/System theme preference persists to DB, hydrates SSR HTML, and ships complete dark tokens."""
    client, _, _ = isolated_env

    # Auth required on profile theme API
    unauth = client.post("/api/profile/theme", json={"theme_preference": "dark"})
    assert unauth.status_code == 302

    _register_and_login(client, "Mira Verma", "mira.theme@spendly.com")

    bad_resp = client.post("/api/profile/theme", json={"theme_preference": "neon-pink"})
    assert bad_resp.status_code == 400

    save_dark = client.post("/api/profile/theme", json={"theme_preference": "dark"})
    assert save_dark.status_code == 200
    assert save_dark.get_json()["theme_preference"] == "dark"

    # SSR HTML hydrates user's saved theme preference immediately before paint
    profile_html = client.get("/profile").data.decode("utf-8")
    assert 'data-theme-preference="dark"' in profile_html
    assert 'id="infoThemeStatus"' in profile_html
    assert 'theme-switcher--inline' in profile_html
    assert 'data-liquid-slider="theme-inline"' in profile_html

    # Profile details endpoint also persists optional theme_preference
    update_pref = client.put(
        "/api/profile",
        json={"name": "Mira Verma", "email": "mira.theme@spendly.com", "theme_preference": "light"},
    )
    assert update_pref.status_code == 200
    assert update_pref.get_json()["user"]["theme_preference"] == "light"
    assert db_module.get_user_by_email("mira.theme@spendly.com")["theme_preference"] == "light"

    # CSS files provide dark-first Apple palette tokens & clean light mode overrides
    style_css = (ROOT_DIR / "static" / "css" / "style.css").read_text(encoding="utf-8")
    landing_css = (ROOT_DIR / "static" / "css" / "landing.css").read_text(encoding="utf-8")
    profile_css = (ROOT_DIR / "static" / "css" / "profile.css").read_text(encoding="utf-8")
    dashboard_css = (ROOT_DIR / "static" / "css" / "dashboard.css").read_text(encoding="utf-8")
    assert 'html[data-resolved-theme="dark"]' in style_css
    assert 'html[data-resolved-theme="light"]' in style_css
    assert 'html[data-resolved-theme="light"]' in landing_css
    assert 'html[data-resolved-theme="light"]' in profile_css

    # Apple Charcoal + System Blue dark-first palette tokens live centrally in style.css
    for dark_token in (
        "#000000",
        "#0A0A0C",
        "#161618",
        "#1C1C1E",
        "#2C2C2E",
        "#F5F5F7",
        "#D1D1D6",
        "#8E8E93",
        "#0A84FF",
        "#409CFF",
        "#30D158",
        "#FF453A",
        "rgba(255, 255, 255, 0.055)",
        "rgba(255, 255, 255, 0.13)",
        "rgba(10, 132, 255, 0.14)",
    ):
        assert dark_token in style_css, f"Missing dark palette token: {dark_token}"

    # Zero-hex token architecture preserved in modular stylesheets
    hex_pattern = re.compile(r"#[0-9a-fA-F]{3,8}\b")
    assert not hex_pattern.findall(profile_css)
    assert not hex_pattern.findall(dashboard_css)
    assert not hex_pattern.findall(landing_css)


def test_monthly_budgets_crud_warnings_exceeded_and_user_isolation(isolated_env):
    """Budgets compute usage from actual transactions, surface warn/exceeded states, and isolate per user."""
    client, _, _ = isolated_env
    _register_and_login(client, "Rohan Kapoor", "rohan.budget@spendly.com")
    month_key = date.today().strftime("%Y-%m")
    today_iso = date.today().isoformat()

    # Set overall monthly budget + Food + Transport budgets
    overall_resp = client.post(
        "/api/budgets",
        json={"category": "__total__", "month": month_key, "amount_limit": 5000},
    )
    assert overall_resp.status_code == 201
    overall_id = overall_resp.get_json()["budget"]["id"]

    food_resp = client.post(
        "/api/budgets",
        json={"category": "Food", "month": month_key, "amount_limit": 1000},
    )
    assert food_resp.status_code == 201
    food_id = food_resp.get_json()["budget"]["id"]

    # Add Food spend = 800 (80% -> warn) and Shopping spend = 4500 (overall 5300 > 5000 -> exceeded)
    assert client.post("/api/expenses", json={"amount": 800, "category": "Food", "date": today_iso, "description": "Dinner"}).status_code == 201
    assert client.post("/api/expenses", json={"amount": 4500, "category": "Shopping", "date": today_iso, "description": "Jacket"}).status_code == 201

    budgets_data = client.get(f"/api/budgets?month={month_key}").get_json()
    assert budgets_data["overall"]["limit"] == 5000.0
    assert budgets_data["overall"]["spent"] == 5300.0
    assert budgets_data["overall"]["status"] == "exceeded"
    assert budgets_data["overall"]["is_over"] is True

    food_item = next(it for it in budgets_data["items"] if it["id"] == food_id)
    assert food_item["spent"] == 800.0
    assert food_item["pct_used"] == 80.0
    assert food_item["status"] == "warn"
    assert budgets_data["warnings_count"] == 1

    # Income API submissions are rejected and any legacy Income rows in DB are excluded from budget usage
    assert client.post("/api/expenses", json={"amount": 20000, "category": "Income", "date": today_iso, "description": "Salary"}).status_code == 400
    rohan_user = db_module.get_user_by_email("rohan.budget@spendly.com")
    with db_module.get_db() as conn:
        conn.execute(
            "INSERT INTO expenses (user_id, title, amount, category, date, description) VALUES (?, ?, ?, ?, ?, ?)",
            (rohan_user["id"], "Legacy Salary", 20000.0, "Income", today_iso, "Legacy income row"),
        )
        conn.commit()
    upd_food = client.put(f"/api/budgets/{food_id}", json={"amount_limit": 500})
    assert upd_food.status_code == 200
    assert upd_food.get_json()["budget"]["status"] == "exceeded"

    # Second user cannot read, modify, or delete User 1's budgets
    _register_and_login(client, "Other User", "other.budget@spendly.com")
    other_budgets = client.get(f"/api/budgets?month={month_key}").get_json()
    assert other_budgets["items"] == []
    assert other_budgets["overall"]["spent"] == 0.0
    assert client.put(f"/api/budgets/{overall_id}", json={"amount_limit": 999}).status_code == 404
    assert client.delete(f"/api/budgets/{food_id}").status_code == 404

    # Original user can delete cleanly
    client.get("/logout")
    assert client.post("/login", data={"email": "rohan.budget@spendly.com", "password": "password123"}).status_code == 302
    del_resp = client.delete(f"/api/budgets/{food_id}")
    assert del_resp.status_code == 200
    assert del_resp.get_json()["deleted_id"] == food_id


def test_monthly_recap_mom_comparison_and_financial_calendar(isolated_env):
    """Recap & calendar calculate monthly totals, MoM deltas, peak day, and high-spend days accurately."""
    client, _, _ = isolated_env
    _register_and_login(client, "Ananya Iyer", "ananya.recap@spendly.com")

    today = date.today()
    cur_month = _month_shift(today, -1)
    prev_month = _month_shift(today, -2)
    target_year, target_m = map(int, cur_month.split("-"))
    days_in_target = calendar.monthrange(target_year, target_m)[1]

    # Baseline month: ₹1,000 total
    assert client.post("/api/expenses", json={"amount": 600, "category": "Food", "date": f"{prev_month}-05", "description": "Prev lunch"}).status_code == 201
    assert client.post("/api/expenses", json={"amount": 400, "category": "Transport", "date": f"{prev_month}-12", "description": "Cab"}).status_code == 201

    # Target completed month: ₹1,500 across 3 days (+50% MoM) with day 10 as spike
    assert client.post("/api/expenses", json={"amount": 200, "category": "Food", "date": f"{cur_month}-02", "description": "Snacks"}).status_code == 201
    assert client.post("/api/expenses", json={"amount": 300, "category": "Food", "date": f"{cur_month}-04", "description": "Coffee beans"}).status_code == 201
    assert client.post("/api/expenses", json={"amount": 1000, "category": "Shopping", "date": f"{cur_month}-10", "description": "Headphones"}).status_code == 201

    resp = client.get(f"/api/recap?month={cur_month}")
    assert resp.status_code == 200
    data = resp.get_json()

    recap = data["recap"]
    assert recap["total_spent"] == 1500.0
    assert recap["expense_count"] == 3
    assert recap["active_days"] == 3
    assert recap["avg_daily"] == round(1500.0 / days_in_target, 2)
    assert recap["top_category"]["category"] == "Shopping"
    assert recap["largest_expense"]["amount"] == 1000.0
    assert recap["most_expensive_day"]["date"] == f"{cur_month}-10"
    assert recap["most_expensive_day"]["total"] == 1000.0

    comp = recap["comparison"]
    assert comp["prev_month"] == prev_month
    assert comp["prev_total"] == 1000.0
    assert comp["delta_pct"] == 50.0
    assert comp["direction"] == "up"

    cells = data["calendar"]["cells"]
    assert len(cells) % 7 == 0
    in_month_cells = [c for c in cells if c.get("in_month")]
    day10 = next(c for c in in_month_cells if c["date"] == f"{cur_month}-10")
    assert day10["total"] == 1000.0
    assert day10["tier"] == 4
    assert day10["is_high_spend"] is True


def test_recurring_expenses_all_frequencies_dedup_pause_and_history(isolated_env):
    """Recurring rules support all 4 frequencies, auto-materialize without duplicates, and isolate per user."""
    client, _, _ = isolated_env
    user = _register_and_login(client, "Dev Patel", "dev.recurring@spendly.com")
    today = date.today()
    two_days_ago = (today - timedelta(days=2)).isoformat()
    tomorrow = (today + timedelta(days=1)).isoformat()

    # Schedule a past-due daily rule starting 2 days ago -> materializes 3 occurrences (d-2, d-1, today)
    create_resp = client.post(
        "/api/recurring",
        json={
            "amount": 150,
            "category": "Food",
            "description": "Morning tiffin",
            "frequency": "daily",
            "start_date": two_days_ago,
        },
    )
    assert create_resp.status_code == 201
    daily_rule = create_resp.get_json()["rule"]
    daily_id = daily_rule["id"]
    assert daily_rule["generated_count"] == 3
    assert daily_rule["next_run_date"] == (today + timedelta(days=1)).isoformat()
    assert daily_rule["is_upcoming"] is True  # Next run is tomorrow (within 7 days)

    # Calling /api/recurring and /profile multiple times never duplicates already-generated occurrences
    second_fetch = client.get("/api/recurring").get_json()
    assert second_fetch["newly_posted_count"] == 0
    assert client.get("/profile").status_code == 200

    history_resp = client.get(f"/api/recurring/{daily_id}/history")
    assert history_resp.status_code == 200
    assert history_resp.get_json()["count"] == 3

    # Verify weekly, monthly, and yearly creation + date advancement helper
    for freq in ("weekly", "monthly", "yearly"):
        r = client.post(
            "/api/recurring",
            json={
                "amount": 500,
                "category": "Bills",
                "description": f"{freq} bill",
                "frequency": freq,
                "start_date": tomorrow,
            },
        )
        assert r.status_code == 201
        assert r.get_json()["rule"]["frequency"] == freq

    assert db_module.advance_recurring_date("2024-01-31", "monthly", anchor_day=31) == "2024-02-29"
    assert db_module.advance_recurring_date("2024-02-29", "yearly", anchor_day=29) == "2025-02-28"
    assert db_module.advance_recurring_date("2026-05-01", "weekly", anchor_day=1) == "2026-05-08"

    # Toggle pause stops active status
    toggle_resp = client.post(f"/api/recurring/{daily_id}/toggle")
    assert toggle_resp.status_code == 200
    assert toggle_resp.get_json()["rule"]["is_paused"] is True

    # Cross-user isolation
    _register_and_login(client, "Intruder", "intruder.rec@spendly.com")
    assert client.post(f"/api/recurring/{daily_id}/toggle").status_code == 404
    assert client.get(f"/api/recurring/{daily_id}/history").status_code == 404
    assert client.delete(f"/api/recurring/{daily_id}").status_code == 404
    assert user["id"] != db_module.get_user_by_email("intruder.rec@spendly.com")["id"]


def test_smart_insights_generation_and_sparse_user_graceful_fallback(isolated_env):
    """Smart insights surface MoM changes, peak day, budget alerts, and recurring reminders without crashing on empty users."""
    client, _, _ = isolated_env
    _register_and_login(client, "Naina Joshi", "naina.insights@spendly.com")

    # Empty user: insights gracefully empty
    empty_overview = client.get("/api/profile/overview").get_json()
    assert empty_overview["insights"] == []

    today = date.today()
    cur_month = _month_shift(today, 0)
    prev_month = _month_shift(today, -1)

    # Last month Food = 500; this month Food = 1000 (+100% MoM)
    assert client.post("/api/expenses", json={"amount": 500, "category": "Food", "date": f"{prev_month}-10", "description": "Old food"}).status_code == 201
    assert client.post("/api/expenses", json={"amount": 1000, "category": "Food", "date": f"{cur_month}-01", "description": "New food"}).status_code == 201
    assert client.post("/api/budgets", json={"category": "Food", "month": cur_month, "amount_limit": 800}).status_code == 201
    assert client.post(
        "/api/recurring",
        json={
            "amount": 299,
            "category": "Entertainment",
            "description": "Music plan",
            "frequency": "monthly",
            "start_date": (today + timedelta(days=2)).isoformat(),
        },
    ).status_code == 201

    rich_overview = client.get("/api/profile/overview?period=all").get_json()
    insight_ids = {ins["id"]: ins for ins in rich_overview["insights"]}

    assert "budget_alert" in insight_ids
    assert "category_mom" in insight_ids
    assert "100% more on Food" in insight_ids["category_mom"]["detail"]
    assert "highest_day" in insight_ids
    assert "Your highest spending day was" in insight_ids["highest_day"]["detail"]
    assert "recurring_reminder" in insight_ids
    assert "Music plan" in insight_ids["recurring_reminder"]["detail"]


def test_receipt_upload_replace_delete_expense_cleanup_and_isolation(isolated_env):
    """Expense receipts validate real images, enforce per-user access, and delete obsolete files cleanly."""
    client, _, receipt_dir = isolated_env
    _register_and_login(client, "Aarav Sethi", "aarav.receipt@spendly.com")

    create_resp = client.post(
        "/api/expenses",
        json={"amount": 640, "category": "Health", "date": date.today().isoformat(), "description": "Pharmacy bill"},
    )
    assert create_resp.status_code == 201
    expense_id = create_resp.get_json()["expense"]["id"]
    assert create_resp.get_json()["expense"]["has_receipt"] is False

    # Reject spoofed text payload masquerading as .png
    spoof_resp = client.post(
        f"/api/expenses/{expense_id}/receipt",
        data={"receipt": (BytesIO(b"not-a-real-image"), "fake.png", "image/png")},
        content_type="multipart/form-data",
    )
    assert spoof_resp.status_code == 400

    # Upload valid PNG receipt
    png_bytes = _build_minimal_png()
    up_resp = client.post(
        f"/api/expenses/{expense_id}/receipt",
        data={"receipt": (BytesIO(png_bytes), "bill.png", "image/png")},
        content_type="multipart/form-data",
    )
    assert up_resp.status_code == 200
    up_body = up_resp.get_json()
    assert up_body["has_receipt"] is True
    assert up_body["receipt_url"] == f"/api/expenses/{expense_id}/receipt"
    saved_files = list(receipt_dir.iterdir())
    assert len(saved_files) == 1
    first_file = saved_files[0]

    # Fetch receipt image safely with nosniff
    get_resp = client.get(f"/api/expenses/{expense_id}/receipt")
    assert get_resp.status_code == 200
    assert get_resp.data == png_bytes
    assert get_resp.headers.get("X-Content-Type-Options") == "nosniff"
    get_resp.close()

    # Dashboard & Expenses HTML + transactions API reflect has_receipt
    tx_html = client.get("/expenses").data.decode("utf-8")
    assert 'data-has-receipt="1"' in tx_html
    assert 'id="receiptLightboxModal"' in tx_html
    tx_list = client.get("/api/profile/transactions?limit=10").get_json()["transactions"]
    assert tx_list[0]["has_receipt"] is True

    # Cross-user cannot GET, POST, or DELETE another user's receipt
    _register_and_login(client, "Stranger", "stranger.receipt@spendly.com")
    assert client.get(f"/api/expenses/{expense_id}/receipt").status_code == 404
    assert client.post(
        f"/api/expenses/{expense_id}/receipt",
        data={"receipt": (BytesIO(_build_minimal_webp()), "hack.webp", "image/webp")},
        content_type="multipart/form-data",
    ).status_code == 404
    assert client.delete(f"/api/expenses/{expense_id}/receipt").status_code == 404

    # Back to owner: replace PNG with JPEG removes old disk file cleanly
    client.get("/logout")
    assert client.post("/login", data={"email": "aarav.receipt@spendly.com", "password": "password123"}).status_code == 302
    jpg_bytes = _build_minimal_jpeg()
    rep_resp = client.post(
        f"/api/expenses/{expense_id}/receipt",
        data={"receipt": (BytesIO(jpg_bytes), "bill.jpg", "image/jpeg")},
        content_type="multipart/form-data",
    )
    assert rep_resp.status_code == 200
    assert not first_file.exists()
    remaining_files = list(receipt_dir.iterdir())
    assert len(remaining_files) == 1
    second_file = remaining_files[0]

    # Explicit DELETE /receipt clears attachment and removes disk file
    del_receipt = client.delete(f"/api/expenses/{expense_id}/receipt")
    assert del_receipt.status_code == 200
    assert del_receipt.get_json()["has_receipt"] is False
    assert not second_file.exists()
    assert list(receipt_dir.iterdir()) == []

    # Re-attach WebP receipt and confirm deleting the expense removes it too
    re_up = client.post(
        f"/api/expenses/{expense_id}/receipt",
        data={"receipt": (BytesIO(_build_minimal_webp()), "bill.webp", "image/webp")},
        content_type="multipart/form-data",
    )
    assert re_up.status_code == 200
    third_file = list(receipt_dir.iterdir())[0]

    del_exp = client.delete(f"/api/expenses/{expense_id}")
    assert del_exp.status_code == 200
    assert not third_file.exists()
    assert list(receipt_dir.iterdir()) == []
