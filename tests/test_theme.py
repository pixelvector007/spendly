from datetime import date, timedelta
from pathlib import Path
import sys

import pytest

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

import app as app_module
from database import db


@pytest.fixture
def client(tmp_path, monkeypatch):
    """Provide a Flask test client backed by an isolated temporary SQLite database."""
    test_db = tmp_path / "test_spendly_theme.db"
    monkeypatch.setattr(db, "DB_PATH", str(test_db))
    db.init_db()
    db.seed_db()
    app_module.app.config["TESTING"] = True
    with app_module.app.test_client() as test_client:
        yield test_client


def _insert_expense(user_id, amount, category, iso_date, description):
    """Insert an expense row into the active test database."""
    conn = db.get_db()
    try:
        conn.execute(
            """
            INSERT INTO expenses (user_id, amount, category, date, description)
            VALUES (?, ?, ?, ?, ?)
            """,
            (user_id, amount, category, iso_date, description),
        )
        conn.commit()
    finally:
        conn.close()


def test_overview_api_requires_auth_and_clears_stale_session(client):
    """GET /api/profile/overview redirects when logged out or when session user is missing."""
    resp = client.get("/api/profile/overview", follow_redirects=False)
    assert resp.status_code == 302
    assert resp.headers["Location"].endswith("/login")

    with client.session_transaction() as sess:
        sess["user_id"] = 999999
        sess["user_name"] = "Ghost"

    stale_resp = client.get("/api/profile/overview", follow_redirects=False)
    assert stale_resp.status_code == 302
    assert stale_resp.headers["Location"].endswith("/login")


def test_dominant_category_theme_reflects_highest_spend_and_empty_fallback(client):
    """Logged-out and empty users use 'default'; demo user uses 'shopping' across pages."""
    logged_out_html = client.get("/").get_data(as_text=True)
    assert 'data-dominant-category="default"' in logged_out_html

    client.post("/login", data={"email": "demo@spendly.com", "password": "demo123"})
    home_html = client.get("/").get_data(as_text=True)
    profile_html = client.get("/profile").get_data(as_text=True)
    assert 'data-dominant-category="shopping"' in home_html
    assert 'data-dominant-category="shopping"' in profile_html
    assert "Theme: Shopping · 30.4%" in profile_html

    client.get("/logout")
    client.post(
        "/register",
        data={"name": "Fresh User", "email": "fresh@spendly.com", "password": "password123"},
    )
    client.post("/login", data={"email": "fresh@spendly.com", "password": "password123"})
    fresh_html = client.get("/profile").get_data(as_text=True)
    assert 'data-dominant-category="default"' in fresh_html
    assert "Personal Ledger · INR" in fresh_html


def test_dominant_theme_excludes_income_and_updates_on_expense_changes(client):
    """Income entries are excluded from dominance; adding/updating expenses shifts the theme."""
    client.post(
        "/register",
        data={"name": "Maya Sen", "email": "maya@spendly.com", "password": "password123"},
    )
    maya = db.get_user_by_email("maya@spendly.com")
    today_iso = date.today().isoformat()

    _insert_expense(maya["id"], 50000.0, "Income", today_iso, "Monthly salary")
    _insert_expense(maya["id"], 2000.0, "Entertainment", today_iso, "Concert tickets")
    _insert_expense(maya["id"], 1200.0, "Food", today_iso, "Dinner")

    client.post("/login", data={"email": "maya@spendly.com", "password": "password123"})
    overview = client.get("/api/profile/overview").get_json()
    assert overview["dominant_category_name"] == "Entertainment"
    assert overview["dominant_category_key"] == "entertainment"
    assert overview["summary"]["total_spent"] == 3200.0

    # Adding more Food spending flips dominance from Entertainment to Food
    _insert_expense(maya["id"], 1500.0, "Food", today_iso, "Groceries")
    updated = client.get("/api/profile/overview").get_json()
    assert updated["dominant_category_name"] == "Food"
    assert updated["dominant_category_key"] == "food"
    assert updated["summary"]["total_spent"] == 4700.0


def test_time_based_period_filtering_recalculates_dominant_color(client):
    """Switching periods recalculates totals, breakdown, and dominant category theme."""
    client.post(
        "/register",
        data={"name": "Kabir Roy", "email": "kabir@spendly.com", "password": "password123"},
    )
    kabir = db.get_user_by_email("kabir@spendly.com")

    today = date.today()
    first_of_this_month = today.replace(day=1)
    last_prev_month = first_of_this_month - timedelta(days=1)
    first_prev_month = last_prev_month.replace(day=1)

    # This week / this month: Health is largest (3000)
    _insert_expense(kabir["id"], 3000.0, "Health", today.isoformat(), "Annual checkup")
    # Last month (early in month, outside current week): Food is largest (4500)
    _insert_expense(kabir["id"], 4500.0, "Food", first_prev_month.isoformat(), "Catering")
    _insert_expense(kabir["id"], 1000.0, "Transport", first_prev_month.isoformat(), "Cab rides")
    # Custom historical range: Bills is largest (6000)
    _insert_expense(kabir["id"], 6000.0, "Bills", "2025-01-15", "Annual insurance")

    client.post("/login", data={"email": "kabir@spendly.com", "password": "password123"})

    week_data = client.get("/api/profile/overview?period=this-week").get_json()
    assert week_data["dominant_category_key"] == "health"
    assert week_data["summary"]["total_spent"] == 3000.0

    month_data = client.get("/api/profile/overview?period=this-month").get_json()
    assert month_data["dominant_category_key"] == "health"
    assert month_data["summary"]["total_spent"] == 3000.0

    last_month_data = client.get("/api/profile/overview?period=last-month").get_json()
    assert last_month_data["dominant_category_key"] == "food"
    assert last_month_data["summary"]["total_spent"] == 5500.0

    custom_data = client.get(
        "/api/profile/overview?period=custom&start_date=2025-01-01&end_date=2025-01-31"
    ).get_json()
    assert custom_data["dominant_category_key"] == "bills"
    assert custom_data["summary"]["total_spent"] == 6000.0

    empty_custom = client.get(
        "/api/profile/overview?period=custom&start_date=2020-01-01&end_date=2020-01-31"
    ).get_json()
    assert empty_custom["dominant_category_key"] == "default"
    assert empty_custom["dominant_category_name"] is None
    assert empty_custom["summary"]["expense_count"] == 0


def test_css_covers_all_category_themes_and_visual_classes():
    """style.css and profile.css define color mappings for every category."""
    style_css = (ROOT_DIR / "static" / "css" / "style.css").read_text(encoding="utf-8")
    profile_css = (ROOT_DIR / "static" / "css" / "profile.css").read_text(encoding="utf-8")

    expected_keys = [
        "entertainment",
        "food",
        "shopping",
        "transport",
        "health",
        "education",
        "bills",
        "travel",
        "other",
    ]
    for key in expected_keys:
        assert f'body[data-dominant-category="{key}"]' in style_css
        assert f"--cat-{key}:" in style_css
        assert f".category-{key}" in profile_css
        assert f".category-fill-{key}" in profile_css
