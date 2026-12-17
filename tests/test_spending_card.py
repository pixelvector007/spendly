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
    test_db = tmp_path / "test_spendly_card.db"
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


def _update_expense(expense_id, amount, category):
    """Update an existing expense row in the active test database."""
    conn = db.get_db()
    try:
        conn.execute(
            """
            UPDATE expenses
            SET amount = ?, category = ?
            WHERE id = ?
            """,
            (amount, category, expense_id),
        )
        conn.commit()
    finally:
        conn.close()


def _delete_expense(expense_id):
    """Delete an expense row from the active test database."""
    conn = db.get_db()
    try:
        conn.execute("DELETE FROM expenses WHERE id = ?", (expense_id,))
        conn.commit()
    finally:
        conn.close()


def _register_and_login(client, name, email, password="password123"):
    """Register and sign in a test user, returning their DB row."""
    client.post(
        "/register",
        data={"name": name, "email": email, "password": password},
    )
    user = db.get_user_by_email(email)
    client.post("/login", data={"email": email, "password": password})
    return user


def test_dashboard_renders_dynamic_spending_card_and_compact_legend(client):
    """Home page renders the minimalist Spendly card (brand + sculpture only) with legend & Bento totals."""
    client.post("/login", data={"email": "demo@spendly.com", "password": "demo123"})

    html = client.get("/dashboard").get_data(as_text=True)
    assert 'id="dynamicSpendingCard"' in html
    assert 'id="spendingCardStage"' in html
    assert 'data-dominant-category="shopping"' in html
    assert 'data-empty="false"' in html
    assert "spending-card-brand" in html
    assert "spending-visual-sculpture" in html
    assert "Total Spending" in html
    assert "Shopping" in html
    assert "30.4%" in html
    assert 'id="spendingCardTotal"' not in html
    assert 'id="spendingCardPeriod"' not in html
    assert 'id="spendingCardDominant"' not in html
    assert 'id="spendingCardLegend"' in html
    assert "spending_card.js" in html

    analytics_html = client.get("/analytics").get_data(as_text=True)
    assert 'id="spendingCardSection"' not in analytics_html
    assert 'id="dynamicSpendingCard"' not in analytics_html

    match = re.search(
        r'<script type="application/json" id="spendingCardInitialData">(.*?)</script>',
        html,
        re.DOTALL,
    )
    assert match is not None
    payload = json.loads(match.group(1))
    assert payload["is_empty"] is False
    assert payload["dominant_category_key"] == "shopping"
    assert payload["formatted_total_spent"] == "₹7,069.00"
    assert len(payload["slots"]) == 6


def test_spending_card_proportional_composition_matches_example_distribution(client):
    """55% Entertainment, 25% Food, 20% Travel gives purple dominance with orange and indigo accents."""
    user = _register_and_login(client, "Riya Kapoor", "riya@spendly.com")
    today_iso = date.today().isoformat()

    _insert_expense(user["id"], 5500.0, "Entertainment", today_iso, "Live show")
    _insert_expense(user["id"], 2500.0, "Food & Dining", today_iso, "Group dinner")
    _insert_expense(user["id"], 2000.0, "Travel", today_iso, "Weekend train")

    overview = client.get("/api/profile/overview").get_json()
    card = overview["spending_card"]

    assert card["is_empty"] is False
    assert card["dominant_category_key"] == "entertainment"
    assert card["dominant_category_share"] == 55.0
    assert [c["key"] for c in card["categories"]] == ["entertainment", "food", "travel"]
    assert [c["pct"] for c in card["categories"]] == [55.0, 25.0, 20.0]

    slots = card["slots"]
    ent_slots = [s for s in slots if s["key"] == "entertainment"]
    food_slots = [s for s in slots if s["key"] == "food"]
    travel_slots = [s for s in slots if s["key"] == "travel"]

    # Entertainment (55%) dominates with two radial layers and highest peak intensity/spread
    assert len(ent_slots) == 2
    assert len(food_slots) == 1
    assert len(travel_slots) == 1
    assert "175, 82, 222" in ent_slots[0]["color"]
    assert "255, 149, 0" in food_slots[0]["color"]
    assert "94, 92, 230" in travel_slots[0]["color"]
    assert ent_slots[0]["alpha"] > food_slots[0]["alpha"] > travel_slots[0]["alpha"]
    assert ent_slots[0]["rx"] > food_slots[0]["rx"] > travel_slots[0]["rx"]


def test_spending_card_supports_all_nine_category_colors_and_single_category_dominance(client):
    """Every required category maps to its signature vibrant RGB hue and 100% single-category fills richly."""
    expected_rgb = {
        "Entertainment": "175, 82, 222",
        "Food & Dining": "255, 149, 0",
        "Shopping": "255, 55, 118",
        "Transportation": "10, 132, 255",
        "Travel": "94, 92, 230",
        "Health": "48, 209, 88",
        "Education": "50, 210, 235",
        "Bills & Utilities": "255, 214, 10",
        "Other": "142, 142, 147",
    }

    today_iso = date.today().isoformat()
    for idx, (cat_name, rgb_prefix) in enumerate(expected_rgb.items()):
        user = _register_and_login(client, f"User {idx}", f"cat{idx}@spendly.com")
        _insert_expense(user["id"], 1000.0, cat_name, today_iso, f"{cat_name} expense")

        card = client.get("/api/profile/overview").get_json()["spending_card"]
        active_slots = [s for s in card["slots"] if s["alpha"] > 0]
        assert len(active_slots) == 4
        assert rgb_prefix in active_slots[0]["color"]
        client.get("/logout")


def test_spending_card_updates_on_add_edit_delete_and_excludes_income(client):
    """Adding, editing, and deleting expenses recalculates card composition while excluding income."""
    user = _register_and_login(client, "Arjun Mehta", "arjun@spendly.com")
    today_iso = date.today().isoformat()

    # Income-only user renders neutral empty card
    _insert_expense(user["id"], 90000.0, "Income", today_iso, "Salary credit")
    empty_card = client.get("/api/profile/overview").get_json()["spending_card"]
    assert empty_card["is_empty"] is True
    assert empty_card["dominant_category_key"] == "default"
    assert empty_card["formatted_total_spent"] == "₹0.00"
    assert empty_card["categories"] == []

    # Add Food & Travel expenses
    food_id = _insert_expense(user["id"], 1200.0, "Food", today_iso, "Dinner")
    travel_id = _insert_expense(user["id"], 800.0, "Travel", today_iso, "Cab")

    after_add = client.get("/api/profile/overview").get_json()["spending_card"]
    assert after_add["is_empty"] is False
    assert after_add["total_spent"] == 2000.0
    assert after_add["dominant_category_key"] == "food"
    assert after_add["dominant_category_share"] == 60.0

    # Edit Travel amount so Travel dominates (800 -> 3800)
    _update_expense(travel_id, 3800.0, "Travel")
    after_edit = client.get("/api/profile/overview").get_json()["spending_card"]
    assert after_edit["total_spent"] == 5000.0
    assert after_edit["dominant_category_key"] == "travel"
    assert after_edit["dominant_category_share"] == 76.0
    assert "94, 92, 230" in after_edit["slots"][0]["color"]

    # Delete expenses and verify smooth return to neutral empty card
    _delete_expense(travel_id)
    _delete_expense(food_id)
    after_delete = client.get("/api/profile/overview").get_json()["spending_card"]
    assert after_delete["is_empty"] is True
    assert after_delete["dominant_category_key"] == "default"
    assert after_delete["total_spent"] == 0.0


def test_spending_card_recalculates_across_time_periods(client):
    """Switching periods updates spending_card label, totals, dominant category, and gradient slots."""
    user = _register_and_login(client, "Tara Nair", "tara@spendly.com")
    today = date.today()
    last_prev_month = today.replace(day=1) - timedelta(days=1)
    first_prev_month = last_prev_month.replace(day=1)

    _insert_expense(user["id"], 2200.0, "Education", today.isoformat(), "Online course")
    _insert_expense(user["id"], 4000.0, "Bills", first_prev_month.isoformat(), "Rent share")
    _insert_expense(user["id"], 1000.0, "Entertainment", first_prev_month.isoformat(), "Cinema")

    week_card = client.get("/api/profile/overview?period=this-week").get_json()["spending_card"]
    assert week_card["period"] == "this-week"
    assert week_card["period_label"] == "This week"
    assert week_card["dominant_category_key"] == "education"
    assert week_card["total_spent"] == 2200.0
    assert "50, 210, 235" in week_card["slots"][0]["color"]

    last_month_card = client.get("/api/profile/overview?period=last-month").get_json()["spending_card"]
    assert last_month_card["period"] == "last-month"
    assert last_month_card["period_label"] == "Last month"
    assert last_month_card["dominant_category_key"] == "bills"
    assert last_month_card["dominant_category_share"] == 80.0
    assert "255, 214, 10" in last_month_card["slots"][0]["color"]

    empty_custom = client.get(
        "/api/profile/overview?period=custom&start_date=2020-01-01&end_date=2020-01-31"
    ).get_json()["spending_card"]
    assert empty_custom["is_empty"] is True
    assert empty_custom["period_label"] == "Custom range"


def test_spending_card_css_properties_and_js_assets_present():
    """Verify @property registrations, radial mesh CSS rules, and spending_card.js module exist."""
    style_css = (ROOT_DIR / "static" / "css" / "style.css").read_text(encoding="utf-8")
    profile_css = (ROOT_DIR / "static" / "css" / "profile.css").read_text(encoding="utf-8")
    card_js = (ROOT_DIR / "static" / "js" / "spending_card.js").read_text(encoding="utf-8")

    for slot in range(1, 7):
        assert f"@property --card-g{slot}-color" in style_css
        assert f"var(--card-g{slot}-color)" in profile_css

    assert ".spending-card-mesh" in profile_css
    assert "radial-gradient" in profile_css
    assert "SpendlySpendingCard" in card_js
    assert "computeComposition" in card_js


def test_spending_card_device_motion_shake_and_liquid_glass_integration():
    """Verify DeviceMotion shake physics, dedicated wrapper, synchronous iOS permission gating, Liquid Glass highlight response, and cleanup."""
    style_css = (ROOT_DIR / "static" / "css" / "style.css").read_text(encoding="utf-8")
    profile_css = (ROOT_DIR / "static" / "css" / "profile.css").read_text(encoding="utf-8")
    card_js = (ROOT_DIR / "static" / "js" / "spending_card.js").read_text(encoding="utf-8")
    dashboard_html = (ROOT_DIR / "templates" / "dashboard.html").read_text(encoding="utf-8")

    assert 'id="spendingCardGyro"' in dashboard_html
    assert 'id="spendingCardShake"' in dashboard_html
    assert "spendingMotionDebug" not in card_js
    assert "spending-motion-debug" not in profile_css
    assert "testShakeAnimationBtn" not in card_js
    assert "Test Shake Animation" not in card_js
    assert "spendingSensorDiagPanel" not in card_js
    assert "spending-motion-diag" not in profile_css

    # Dedicated shake transform wrapper & center origin preserving Liquid Glass layers
    for css_token in (
        ".spending-card-gyro",
        ".spending-card-shake",
        ".spending-motion-chip",
        "transform-origin: 50% 50%;",
        "--card-gyro-x",
        "--card-gyro-y",
        "--card-gyro-tilt-x",
        "--card-gyro-tilt-y",
        "--card-gyro-rot",
        "--card-gyro-energy",
        "--card-shake-x",
        "--card-shake-y",
        "--card-shake-rot",
        "--card-shake-scale",
        "--card-shake-tilt-x",
        "--card-shake-tilt-y",
        "--card-shake-energy",
        "--card-shake-shadow-x",
        "--card-shake-shadow-y",
        ".spending-card-showcase[data-reveal=\"mask\"].is-visible",
        ".spending-card.spending-visual.has-gyro-active",
        ".spending-card.spending-visual.is-shaking",
        ".spending-card-stage.is-shaking .spending-card-aura",
    ):
        assert css_token in profile_css, f"Missing {css_token} in profile.css"

    assert ".spending-card.spending-visual.is-shaking .spending-card-edge::before" in style_css
    assert ".spending-card.spending-visual.is-shaking .spending-card-edge::after" in style_css

    # DeviceMotion + DeviceOrientation dual-sensor APIs, filtering, calibration & cleanup
    for js_symbol in (
        "DeviceMotionEvent",
        "DeviceOrientationEvent",
        "deviceorientation",
        "rotationRate",
        "requestPermission",
        "devicemotion",
        "accelerationIncludingGravity",
        "gravityTimeConstSec",
        "extractValidVector",
        "cooldownMs",
        "threshold",
        "configureShake",
        "configureGyro",
        "getGyroConfig",
        "calibrateGyro",
        "baselineSettleRate",
        "stillSettleDelayMs",
        "motionDeltaDegFloor",
        "triggerShake",
        "requestMotionPermission",
        "getMotionDiagnostics",
        "destroyMotion",
        "isReducedMotion",
        "pagehide",
        "visibilitychange",
    ):
        assert js_symbol in card_js, f"Missing {js_symbol} in spending_card.js"
