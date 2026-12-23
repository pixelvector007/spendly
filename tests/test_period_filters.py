"""Verification tests for duration filtering, including Yesterday and Last Week ranges."""

from datetime import date, timedelta
from pathlib import Path
import sys

import pytest

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

import app as app_module
from database import db
from utils.validators import PERIOD_LABELS, resolve_period_range


@pytest.fixture
def client(tmp_path, monkeypatch):
    """Provide an isolated Flask test client backed by a fresh temporary SQLite database."""
    test_db = tmp_path / "test_period_filters.db"
    monkeypatch.setattr(db, "DB_PATH", str(test_db))
    with app_module.app.app_context():
        db.init_db()
        db.seed_db()
    app_module.app.config["TESTING"] = True
    with app_module.app.test_client() as test_client:
        yield test_client


def _register_and_login(client, name, email, password="password123"):
    """Register and sign in a test user, returning their DB row."""
    client.post(
        "/register",
        data={"name": name, "email": email, "password": password},
    )
    user = db.get_user_by_email(email)
    client.post("/login", data={"email": email, "password": password})
    return user


def _insert_expense(user_id, amount, category, iso_date, description):
    """Insert an expense row into the active test database."""
    conn = db.get_db()
    try:
        cursor = conn.execute(
            """
            INSERT INTO expenses (user_id, amount, category, date, description)
            VALUES (?, ?, ?, ?, ?)
            """,
            (user_id, amount, category, iso_date, description),
        )
        conn.commit()
        return cursor.lastrowid
    finally:
        conn.close()


def test_period_labels_use_sentence_case_for_backend_values():
    """Backend period labels stay sentence case while covering all nine supported durations."""
    assert PERIOD_LABELS == {
        "all": "All time",
        "today": "Today",
        "yesterday": "Yesterday",
        "this-week": "This week",
        "last-week": "Last week",
        "this-month": "This month",
        "last-month": "Last month",
        "this-year": "This year",
        "custom": "Custom range",
    }


def test_resolve_period_range_yesterday_and_last_week_on_sunday():
    """Yesterday resolves to a single day and Last Week resolves to the previous Mon-Sun window."""
    sunday = date(2026, 12, 20)
    assert sunday.weekday() == 6

    yesterday = resolve_period_range("yesterday", today=sunday)
    assert yesterday == ("yesterday", "2026-12-19", "2026-12-19", "Yesterday")

    last_week = resolve_period_range("last-week", today=sunday)
    # Previous Monday (Dec 7) through Sunday (Dec 13), excluding the current week starting Dec 14.
    assert last_week == ("last-week", "2026-12-07", "2026-12-13", "Last week")


def test_resolve_period_range_last_week_on_monday_boundary():
    """On Monday, Last Week is the immediately preceding Mon-Sun week and Yesterday is Sunday."""
    monday = date(2026, 12, 21)
    assert monday.weekday() == 0

    yesterday = resolve_period_range("yesterday", today=monday)
    assert yesterday == ("yesterday", "2026-12-20", "2026-12-20", "Yesterday")

    last_week = resolve_period_range("last-week", today=monday)
    assert last_week == ("last-week", "2026-12-14", "2026-12-20", "Last week")


def test_resolve_period_range_unknown_period_falls_back_to_all():
    """Unknown periods safely fall back to all-time."""
    assert resolve_period_range("not-a-period", today=date(2026, 12, 20)) == (
        "all",
        None,
        None,
        "All time",
    )


def test_overview_and_transactions_filter_yesterday_and_last_week(client):
    """Overview and transaction APIs accurately filter expenses for Yesterday and Last Week."""
    user = _register_and_login(client, "Mira Sen", "mira.filters@spendly.com")
    today = date.today()
    yesterday = today - timedelta(days=1)
    this_monday = today - timedelta(days=today.weekday())
    last_monday = this_monday - timedelta(days=7)
    last_sunday = last_monday + timedelta(days=6)

    yesterday_id = _insert_expense(
        user["id"], 123.0, "Food & Dining", yesterday.isoformat(), "Yesterday lunch"
    )
    last_week_id = _insert_expense(
        user["id"], 456.0, "Travel", last_monday.isoformat(), "Last week commute"
    )
    _insert_expense(user["id"], 789.0, "Shopping", today.isoformat(), "Today purchase")

    yesterday_overview = client.get("/api/profile/overview?period=yesterday")
    assert yesterday_overview.status_code == 200
    y_data = yesterday_overview.get_json()
    assert y_data["period"] == "yesterday"
    assert y_data["period_label"] == "Yesterday"
    assert y_data["start_date"] == yesterday.isoformat()
    assert y_data["end_date"] == yesterday.isoformat()
    assert y_data["summary"]["total_spent"] == 123.0
    y_tx = client.get("/api/profile/transactions?period=yesterday").get_json()
    assert y_tx["total_count"] == 1
    assert y_tx["transactions"][0]["id"] == yesterday_id

    last_week_overview = client.get("/api/profile/overview?period=last-week")
    assert last_week_overview.status_code == 200
    lw_data = last_week_overview.get_json()
    assert lw_data["period"] == "last-week"
    assert lw_data["period_label"] == "Last week"
    assert lw_data["start_date"] == last_monday.isoformat()
    assert lw_data["end_date"] == last_sunday.isoformat()
    # On Mondays, yesterday (Sunday) is also part of last week, so include it in the expected total.
    expected_last_week_total = 456.0 + (123.0 if today.weekday() == 0 else 0.0)
    assert lw_data["summary"]["total_spent"] == expected_last_week_total
    lw_tx = client.get("/api/profile/transactions?period=last-week").get_json()
    lw_ids = {item["id"] for item in lw_tx["transactions"]}
    assert last_week_id in lw_ids
    if today.weekday() == 0:
        assert yesterday_id in lw_ids
    else:
        assert yesterday_id not in lw_ids


def test_period_ui_labels_match_rendered_controls(client):
    """Rendered controls expose title-cased Yesterday and Last Week labels in canonical order."""
    client.post("/login", data={"email": "demo@spendly.com", "password": "demo123"})
    for route in ("/dashboard", "/expenses", "/analytics"):
        html = client.get(route).get_data(as_text=True)
        assert "Yesterday" in html
        assert "Last Week" in html
        # Existing inline-style guardrails remain intact.
        assert 'style="' not in html
        assert "style='" not in html


def test_category_alias_filtering_preserves_full_category_list_and_timeline(client):
    """Filtering by canonical category key matches stored names and keeps full category list intact."""
    _register_and_login(client, "Category Filter User", "catfilter@example.com")
    user = db.get_user_by_email("catfilter@example.com")
    assert user is not None

    today_str = date.today().isoformat()
    _insert_expense(user["id"], 250.0, "Food & Dining", today_str, "Lunch")
    _insert_expense(user["id"], 120.0, "Transportation", today_str, "Metro")
    _insert_expense(user["id"], 450.0, "Entertainment", today_str, "Cinema")
    _insert_expense(user["id"], 900.0, "Bills & Utilities", today_str, "Power")
    _insert_expense(user["id"], 300.0, "Healthcare", today_str, "Clinic")
    _insert_expense(user["id"], 199.0, "Subscriptions", today_str, "Music plan")

    res_food = client.get("/api/profile/overview?period=all&category=food")
    assert res_food.status_code == 200
    payload_food = res_food.get_json()
    assert [tx["category"] for tx in payload_food["transactions"]] == ["Food & Dining"]
    category_keys = {c["key"] for c in payload_food["categories"]}
    assert {"food", "transport", "entertainment", "bills", "health", "other"} <= category_keys
    assert sum(p["expense_total"] for p in payload_food["monthly_timeline"]) == pytest.approx(2219.0)
    filtered_food_timeline = db.get_user_monthly_spending_timeline(user["id"], months=6, category="food")
    assert sum(float(row["expense_total"]) for row in filtered_food_timeline) == pytest.approx(250.0)

    res_other = client.get("/api/profile/overview?period=all&category=other")
    assert res_other.status_code == 200
    payload_other = res_other.get_json()
    assert [tx["category"] for tx in payload_other["transactions"]] == ["Subscriptions"]
    assert {c["key"] for c in payload_other["categories"]} == category_keys
    assert sum(p["expense_total"] for p in payload_other["monthly_timeline"]) == pytest.approx(2219.0)
    filtered_other_timeline = db.get_user_monthly_spending_timeline(user["id"], months=6, category="other")
    assert sum(float(row["expense_total"]) for row in filtered_other_timeline) == pytest.approx(199.0)
