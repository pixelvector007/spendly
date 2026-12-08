from datetime import date, timedelta
import json
from pathlib import Path
import re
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
    test_db = tmp_path / "test_spendly_ux.db"
    monkeypatch.setattr(db, "DB_PATH", str(test_db))
    db.init_db()
    db.seed_db()
    app_module.app.config["TESTING"] = True
    with app_module.app.test_client() as test_client:
        yield test_client


def _register_and_login(client, name, email, password="password123"):
    client.post("/register", data={"name": name, "email": email, "password": password})
    client.post("/login", data={"email": email, "password": password})
    return db.get_user_by_email(email)


def test_expense_api_requires_authentication(client):
    """Expense CRUD JSON endpoints redirect unauthenticated callers to /login."""
    assert client.post("/api/expenses", json={"amount": 100, "category": "Food", "date": "2026-12-01"}).status_code == 302
    assert client.put("/api/expenses/1", json={"amount": 100, "category": "Food", "date": "2026-12-01"}).status_code == 302
    assert client.delete("/api/expenses/1").status_code == 302


def test_expense_api_crud_updates_overview_timeline_and_card(client):
    """Creating, editing, and deleting an expense via /api/expenses updates dashboard data end-to-end."""
    _register_and_login(client, "Kabir Mehta", "kabir.ux@spendly.com")
    today_iso = date.today().isoformat()

    create_resp = client.post(
        "/api/expenses",
        json={
            "amount": 425.5,
            "category": "Food",
            "date": today_iso,
            "description": "Artisan coffee & lunch",
        },
    )
    assert create_resp.status_code == 201
    created = create_resp.get_json()["expense"]
    expense_id = created["id"]
    assert created["amount"] == 425.5
    assert created["formatted_amount"] == "₹425.50"
    assert created["category_key"] == "food"
    assert created["description"] == "Artisan coffee & lunch"

    overview_after_add = client.get("/api/profile/overview").get_json()
    assert overview_after_add["summary"]["expense_count"] == 1
    assert overview_after_add["summary"]["total_spent"] == 425.5
    assert overview_after_add["dominant_category_key"] == "food"
    assert len(overview_after_add["timeline"]) == 1
    assert overview_after_add["timeline"][0]["date"] == today_iso
    assert overview_after_add["timeline"][0]["total"] == 425.5

    edit_resp = client.put(
        f"/api/expenses/{expense_id}",
        json={
            "amount": 1200,
            "category": "Travel",
            "date": today_iso,
            "description": "Airport shuttle",
        },
    )
    assert edit_resp.status_code == 200
    edited = edit_resp.get_json()["expense"]
    assert edited["category_key"] == "travel"
    assert edited["formatted_amount"] == "₹1,200.00"

    overview_after_edit = client.get("/api/profile/overview").get_json()
    assert overview_after_edit["summary"]["total_spent"] == 1200.0
    assert overview_after_edit["dominant_category_key"] == "travel"
    assert overview_after_edit["transactions"][0]["description"] == "Airport shuttle"

    del_resp = client.delete(f"/api/expenses/{expense_id}")
    assert del_resp.status_code == 200
    assert del_resp.get_json()["deleted_id"] == expense_id

    overview_after_del = client.get("/api/profile/overview").get_json()
    assert overview_after_del["summary"]["expense_count"] == 0
    assert overview_after_del["summary"]["total_spent"] == 0.0
    assert overview_after_del["timeline"] == []


def test_expense_api_validation_and_user_isolation(client):
    """Validation rejects bad inputs and users cannot mutate another user's expenses."""
    _register_and_login(client, "User One", "u1@spendly.com")
    today_iso = date.today().isoformat()

    for bad_payload in [
        {"amount": 0, "category": "Food", "date": today_iso},
        {"amount": -50, "category": "Food", "date": today_iso},
        {"amount": "nan", "category": "Food", "date": today_iso},
        {"amount": 100, "category": "", "date": today_iso},
        {"amount": 100, "category": "Food", "date": "not-a-date"},
        {"amount": 100, "category": "Food", "date": today_iso, "description": "x" * 200},
    ]:
        res = client.post("/api/expenses", json=bad_payload)
        assert res.status_code == 400
        assert "error" in res.get_json()

    created = client.post(
        "/api/expenses",
        json={"amount": 300, "category": "Shopping", "date": today_iso, "description": "Private item"},
    ).get_json()["expense"]

    client.get("/logout")
    _register_and_login(client, "User Two", "u2@spendly.com")

    assert client.put(
        f"/api/expenses/{created['id']}",
        json={"amount": 1, "category": "Food", "date": today_iso, "description": "Hijack"},
    ).status_code == 404
    assert client.delete(f"/api/expenses/{created['id']}").status_code == 404


def test_transactions_search_query_and_wildcard_escaping(client):
    """GET /api/profile/transactions and /overview support safe parameterized search queries."""
    _register_and_login(client, "Search User", "search@spendly.com")
    today_iso = date.today().isoformat()
    yesterday_iso = (date.today() - timedelta(days=1)).isoformat()

    client.post("/api/expenses", json={"amount": 250, "category": "Food", "date": today_iso, "description": "100% pure juice"})
    client.post("/api/expenses", json={"amount": 900, "category": "Bills", "date": yesterday_iso, "description": "Fiber internet"})

    match_res = client.get("/api/profile/transactions?q=internet").get_json()
    assert match_res["count"] == 1
    assert match_res["transactions"][0]["description"] == "Fiber internet"

    pct_res = client.get("/api/profile/transactions?q=%25").get_json()
    assert pct_res["count"] == 1
    assert pct_res["transactions"][0]["description"] == "100% pure juice"

    overview_search = client.get("/api/profile/overview?q=juice").get_json()
    assert len(overview_search["transactions"]) == 1
    assert overview_search["transactions"][0]["category"] == "Food"
    assert [pt["date"] for pt in overview_search["timeline"]] == [yesterday_iso, today_iso]


def test_interactive_ux_markup_and_assets_present(client):
    """Pages include toast region, interactive mockup controls, password strength, charts, skeletons, and modals."""
    home_html = client.get("/").get_data(as_text=True)
    assert 'id="spendlyToastRegion"' in home_html
    assert 'data-mockup-period="week"' in home_html
    assert 'data-mockup-period="quarter"' in home_html

    reg_html = client.get("/register").get_data(as_text=True)
    assert 'id="registerPasswordStrength"' in reg_html

    client.post("/login", data={"email": "demo@spendly.com", "password": "demo123"})
    dash_html = client.get("/dashboard").get_data(as_text=True)
    tx_html = client.get("/expenses").get_data(as_text=True)
    analytics_html = client.get("/analytics").get_data(as_text=True)
    profile_html = client.get("/profile").get_data(as_text=True)

    for marker in [
        'id="openAddExpenseBtn"',
        'id="periodActivePill"',
        'id="txSkeletonLoader"',
        'id="expenseFormModal"',
        'id="txDeleteConfirmBar"',
        'id="dashboardAnalyticsInitialData"',
        "expenses_manager.js",
    ]:
        assert marker in dash_html
    assert 'id="txModeSwitch"' not in dash_html

    for tx_marker in [
        'id="txSearchInput"',
        'id="txFilterBar"',
        'id="txSortDropdown"',
    ]:
        assert tx_marker in tx_html
    assert 'id="txTypeFilterBar"' not in tx_html

    for analytics_marker in [
        'id="categorySkeletonLoader"',
        'id="weeklyTrendSvg"',
        'id="monthlyTrendSvg"',
        'id="categoryDonutSvg"',
        'id="spendingTrendSvg"',
        'id="chartTooltip"',
        "dashboard_charts.js",
    ]:
        assert analytics_marker in analytics_html
    assert 'id="editAvatarLiveCanvas"' in profile_html

    match = re.search(
        r'<script type="application/json" id="dashboardAnalyticsInitialData">(.*?)</script>',
        analytics_html,
        re.DOTALL,
    )
    assert match is not None
    analytics_payload = json.loads(match.group(1))
    assert len(analytics_payload["categories"]) == 7
    assert len(analytics_payload["timeline"]) >= 1
    assert len(analytics_payload["weekly_timeline"]) >= 1


def test_scroll_choreography_markup_css_and_reduced_motion(client):
    """Scroll reveals, sticky showcase, parallax scrubbing, and reduced-motion rules are wired across pages."""
    home_html = client.get("/").get_data(as_text=True)
    for token in [
        'id="scrollProgressBar"',
        'id="storyShowcase"',
        'id="storyStageCard"',
        "data-reveal-words",
        "data-stagger-group",
        "data-scroll-scrub",
        "data-section-tone",
    ]:
        assert token in home_html

    terms_html = client.get("/terms").get_data(as_text=True)
    assert "data-reading-focus" in terms_html
    assert "data-reveal-words" in terms_html

    client.post("/login", data={"email": "demo@spendly.com", "password": "demo123"})
    dash_html = client.get("/dashboard").get_data(as_text=True)
    analytics_html = client.get("/analytics").get_data(as_text=True)
    assert 'data-reveal="mask"' in dash_html
    for token in [
        'data-reveal="perspective"',
        "data-stagger-group",
        "data-scroll-heading",
    ]:
        assert token in analytics_html

    style_css = (ROOT_DIR / "static" / "css" / "style.css").read_text(encoding="utf-8")
    landing_css = (ROOT_DIR / "static" / "css" / "landing.css").read_text(encoding="utf-8")
    main_js = (ROOT_DIR / "static" / "js" / "main.js").read_text(encoding="utf-8")

    assert ".reveal-word" in style_css
    assert 'data-reveal="mask"' in style_css
    assert 'data-reveal="perspective"' in style_css
    assert ".story-stage-col" in landing_css
    assert "initScrollChoreography" in main_js
    assert "initTextReveals" in main_js
    assert "prefersReducedMotion" in main_js


def test_delete_returns_undo_snapshot_and_day_filter_and_insights(client):
    """DELETE returns a restorable snapshot, insights reflect period spend, and ?date= filters by exact day."""
    _register_and_login(client, "Meera Nair", "meera.insights@spendly.com")
    today_iso = date.today().isoformat()
    yesterday_iso = (date.today() - timedelta(days=1)).isoformat()

    res_food = client.post(
        "/api/expenses",
        json={"amount": 180, "category": "Food", "date": today_iso, "description": "Matcha latte"},
    )
    assert res_food.status_code == 201

    res_travel = client.post(
        "/api/expenses",
        json={"amount": 1450, "category": "Travel", "date": yesterday_iso, "description": "Train ticket"},
    )
    assert res_travel.status_code == 201
    travel_id = res_travel.get_json()["expense"]["id"]

    overview = client.get("/api/profile/overview").get_json()
    insights = overview["insights"]
    assert isinstance(insights, list)
    insight_ids = [item["id"] for item in insights]
    assert "daily_pace" in insight_ids
    assert "largest_expense" in insight_ids

    largest_item = next(item for item in insights if item["id"] == "largest_expense")
    assert largest_item["iso_date"] == yesterday_iso
    assert largest_item["value"] == "₹1,450.00"

    day_tx = client.get(f"/api/profile/transactions?date={yesterday_iso}").get_json()
    assert day_tx["count"] == 1
    assert day_tx["transactions"][0]["description"] == "Train ticket"

    day_overview = client.get(f"/api/profile/overview?date={yesterday_iso}").get_json()
    assert day_overview["exact_date"] == yesterday_iso
    assert len(day_overview["transactions"]) == 1
    assert day_overview["transactions"][0]["iso_date"] == yesterday_iso
    assert len(day_overview["categories"]) == 2

    del_res = client.delete(f"/api/expenses/{travel_id}")
    assert del_res.status_code == 200
    del_payload = del_res.get_json()
    snap = del_payload["deleted_expense"]
    assert snap["id"] == travel_id
    assert snap["amount"] == 1450.0
    assert snap["category"] == "Travel"
    assert snap["iso_date"] == yesterday_iso
    assert snap["description"] == "Train ticket"

    undo_res = client.post(
        "/api/expenses",
        json={
            "amount": snap["amount"],
            "category": snap["category"],
            "date": snap["iso_date"],
            "description": snap["description"],
        },
    )
    assert undo_res.status_code == 201
    restored_overview = client.get("/api/profile/overview").get_json()
    assert restored_overview["summary"]["expense_count"] == 2
    assert restored_overview["summary"]["total_spent"] == 1630.0


def test_command_palette_insights_and_mobile_polish_present(client):
    """Global command palette, insights strip, quick dates, and responsive mobile sheet/card rules are present."""
    landing_html = client.get("/").get_data(as_text=True)
    assert 'id="openCommandPaletteBtn"' in landing_html
    assert 'id="commandPaletteModal"' in landing_html
    assert 'id="cmdPaletteInput"' in landing_html

    client.post("/login", data={"email": "demo@spendly.com", "password": "demo123"})
    analytics_html = client.get("/analytics").get_data(as_text=True)
    dash_html = client.get("/dashboard").get_data(as_text=True)
    tx_html = client.get("/expenses").get_data(as_text=True)
    for marker in [
        'id="spendingInsightsGrid"',
        'id="txDayFilterPill"',
        'data-date-preset="today"',
        'data-date-preset="yesterday"',
        'inputmode="decimal"',
    ]:
        assert marker in analytics_html or marker in dash_html or marker in tx_html

    match = re.search(
        r'<script type="application/json" id="dashboardAnalyticsInitialData">(.*?)</script>',
        analytics_html,
        re.DOTALL,
    )
    assert match is not None
    analytics_payload = json.loads(match.group(1))
    assert "insights" in analytics_payload
    assert len(analytics_payload["insights"]) >= 2

    style_css = (ROOT_DIR / "static" / "css" / "style.css").read_text(encoding="utf-8")
    profile_css = (ROOT_DIR / "static" / "css" / "profile.css").read_text(encoding="utf-8")
    dashboard_css = (ROOT_DIR / "static" / "css" / "dashboard.css").read_text(encoding="utf-8")
    assert ".cmd-palette-dialog" in style_css
    assert "border-radius: 24px 24px 0 0;" in style_css
    assert "flex-wrap: nowrap;" in profile_css
    assert ".tx-row--native" in dashboard_css
    assert ".trend-avg-line" in profile_css
