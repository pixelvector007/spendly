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


def _currency_login_client(tmp_path, monkeypatch):
    """Create an isolated Flask test client logged in as the demo user."""
    import sys

    root_dir = Path(__file__).resolve().parent.parent
    if str(root_dir) not in sys.path:
        sys.path.insert(0, str(root_dir))

    import app as spendly_app
    from database import db

    test_db = tmp_path / "test_currency_card.db"
    monkeypatch.setattr(db, "DB_PATH", str(test_db))
    with spendly_app.app.app_context():
        db.init_db()
        db.seed_db()

    spendly_app.app.config["TESTING"] = True
    client = spendly_app.app.test_client()
    login_resp = client.post(
        "/login",
        data={"email": "demo@spendly.com", "password": "demo123"},
        follow_redirects=False,
    )
    assert login_resp.status_code == 302
    return client


def test_dashboard_renders_five_falling_currency_notes_and_serves_banknote_webp(tmp_path, monkeypatch):
    """Spendly card renders 5 reusable 3D banknote elements cleanly and serves all 6 WebP textures."""
    client = _currency_login_client(tmp_path, monkeypatch)
    resp = client.get("/dashboard")
    assert resp.status_code == 200
    html = resp.get_data(as_text=True)

    # Global zero inline style rule check on dashboard response
    assert "style=" not in html, "Dashboard HTML must not use inline style= attributes"

    # Extract just the hero card markup up to the legend below it
    card_start = html.find('id="dynamicSpendingCard"')
    legend_start = html.find('id="spendingCardLegend"')
    assert card_start != -1 and legend_start != -1 and legend_start > card_start
    card_html = html[card_start:legend_start]

    # Minimalist card branding & orb preserved; financial headings/amounts removed from card
    assert "Spendly" in card_html
    assert "spending-visual-sculpture" in card_html
    assert "Total Spending" not in card_html
    assert "All-Time" not in card_html
    assert 'id="spendingCardTotal"' not in card_html
    assert 'id="spendingCardPeriod"' not in card_html
    assert 'id="spendingCardDominant"' not in card_html

    # Currency layer renders before content inside card and contains strictly 5 notes
    assert 'id="spendingCardCurrencyLayer"' in card_html
    assert card_html.index('id="spendingCardCurrencyLayer"') < card_html.index("spending-visual-content")
    note_elements = re.findall(r'<div class="spending-note spending-note--[1-5]"', card_html)
    assert len(note_elements) == 5, f"Expected exactly 5 .spending-note elements, found {len(note_elements)}"

    # Front + back textures across the 5 double-sided banknotes
    front_imgs = re.findall(
        r'class="spending-note-face spending-note-face--front"[\s\S]*?<img[^>]*src="(/static/img/banknotes/note_[^"]+\.webp)"',
        card_html,
    )
    back_imgs = re.findall(
        r'class="spending-note-face spending-note-face--back"[\s\S]*?<img[^>]*src="(/static/img/banknotes/note_[^"]+\.webp)"',
        card_html,
    )
    assert len(front_imgs) == 5
    assert len(back_imgs) == 5

    # Every referenced banknote texture + all 6 textures in static/img/banknotes/ serve cleanly
    expected_assets = {
        "/static/img/banknotes/note_20_front.webp",
        "/static/img/banknotes/note_20_back.webp",
        "/static/img/banknotes/note_50_front.webp",
        "/static/img/banknotes/note_50_back.webp",
        "/static/img/banknotes/note_100_front.webp",
        "/static/img/banknotes/note_100_back.webp",
    }
    assert expected_assets.issubset(set(front_imgs) | set(back_imgs))
    for asset_url in sorted(expected_assets):
        asset_resp = client.get(asset_url)
        assert asset_resp.status_code == 200, f"Failed to serve {asset_url}"
        assert len(asset_resp.data) > 10000
        asset_resp.close()


def test_spending_card_currency_css_containment_stagger_and_stationary_neutrality():
    """Verify profile.css defines strict 5-note stagger, containment, layering, reduced-motion, and neutral resting state."""
    root_dir = Path(__file__).resolve().parent.parent
    css = (root_dir / "static" / "css" / "profile.css").read_text(encoding="utf-8")

    # Enforce repo-wide profile.css zero-hex rule
    assert not re.search(r"#[0-9a-fA-F]{3,8}\b", css), "profile.css must not contain hex color literals"

    # Strict clipping & stacking order: currency z-index 2 < branding/orb content z-index 4
    layer_block = re.search(r"\.spending-card-currency-layer\s*\{([^}]+)\}", css)
    assert layer_block is not None
    layer_body = layer_block.group(1)
    assert "overflow: hidden;" in layer_body
    assert "clip-path:" in layer_body
    assert "transform-style: flat;" in layer_body
    assert "container-type: size;" in layer_body
    assert "z-index: 2;" in layer_body

    content_block = re.search(r"\.spending-visual-content\s*\{([^}]+)\}", css)
    assert content_block is not None
    assert "z-index: 4;" in content_block.group(1)

    # Scroll-coupled phantom tilt removed cleanly from card & sculpture
    assert "--scroll-center" not in css

    # Idle wrappers avoid permanent will-change/preserve-3d flattening so Retina detail stays crisp
    for sel in (r"\.spending-card-gyro", r"\.spending-card-shake", r"\.spending-card\.spending-visual"):
        m = re.search(rf"{sel}\s*\{{([^}}]+)\}}", css)
        assert m is not None
        assert "will-change: transform" not in m.group(1), f"{sel} should not set idle will-change: transform"
        assert "transform-style: preserve-3d" not in m.group(1), f"{sel} should not set idle preserve-3d"

    # 5 notes with 7.5s continuous cycle staggered every 1.5s (0s, -6s, -4.5s, -3s, -1.5s)
    expected_delays = {1: "0s", 2: "-6s", 3: "-4.5s", 4: "-3s", 5: "-1.5s"}
    for idx, delay in expected_delays.items():
        m = re.search(rf"\.spending-note--{idx}\s*\{{([^}}]+)\}}", css)
        assert m is not None, f"Missing .spending-note--{idx}"
        assert f"spendingNoteFall{idx} 7.5s linear {delay} infinite" in m.group(1)
        assert f"@keyframes spendingNoteFall{idx}" in css
        assert f"@keyframes spendingNoteFlutter{idx}" in css
        assert f"@keyframes spendingNoteSpin{idx}" in css
        assert f"@keyframes spendingNoteGlint{idx}" in css

    # Edge-on Y-axis flip support and pause / reduced-motion guards
    assert "rotateY(" in css
    paused_block = re.search(r"\.spending-card-stage\.is-currency-paused[\s\S]*?animation-play-state:\s*paused", css)
    assert paused_block is not None
    assert "@media (prefers-reduced-motion: reduce)" in css
    reduced_tail = css[css.rfind("@media (prefers-reduced-motion: reduce)") :]
    for idx in range(1, 6):
        assert f".spending-note--{idx}" in reduced_tail


def test_spending_card_js_currency_lifecycle_and_stationary_device_motion():
    """Run spending_card.js in Node vm to verify 5-note lifecycle, visibility pausing, and stationary neutrality."""
    import shutil
    import subprocess

    node_bin = shutil.which("node")
    if not node_bin:
        pytest.skip("Node.js runtime not installed")

    root_dir = Path(__file__).resolve().parent.parent
    js_path = str(root_dir / "static" / "js" / "spending_card.js")

    harness = rf"""
const fs = require("fs");
const vm = require("vm");
const assert = require("assert");

let nowMs = 1000;
let nextRafId = 1;
const rafQueue = new Map();
const winListeners = new Map();
const docListeners = new Map();
let ioCallback = null;
let reducedMotionMatches = false;

function addListener(map, type, fn) {{
    if (!map.has(type)) map.set(type, new Set());
    map.get(type).add(fn);
}}
function removeListener(map, type, fn) {{
    if (map.has(type)) map.get(type).delete(fn);
}}
function fireListeners(map, evt) {{
    const set = map.get(evt.type);
    if (!set) return;
    Array.from(set).forEach((fn) => fn(evt));
}}

function makeStyle() {{
    const props = new Map();
    return {{
        setProperty(k, v) {{ props.set(String(k), String(v)); }},
        getPropertyValue(k) {{ return props.get(String(k)) || ""; }},
        removeProperty(k) {{ props.delete(String(k)); }},
    }};
}}

function makeClassList(initial) {{
    const set = new Set(initial || []);
    return {{
        add(...cls) {{ cls.forEach((c) => set.add(c)); }},
        remove(...cls) {{ cls.forEach((c) => set.delete(c)); }},
        toggle(c, force) {{
            if (force === true) {{ set.add(c); return true; }}
            if (force === false) {{ set.delete(c); return false; }}
            if (set.has(c)) {{ set.delete(c); return false; }}
            set.add(c);
            return true;
        }},
        contains(c) {{ return set.has(c); }},
    }};
}}

function matchesSingle(el, sel) {{
    if (!sel) return false;
    sel = sel.trim();
    if (sel.startsWith("#")) return el.id === sel.slice(1);
    if (sel.startsWith(".")) {{
        const parts = sel.slice(1).split(".");
        return parts.every((c) => el.classList.contains(c));
    }}
    return el.tagName === sel.toUpperCase();
}}

function makeEl(id, classes, extra) {{
    const listeners = new Map();
    const attrs = Object.assign({{}}, (extra && extra.attrs) || {{}});
    const el = {{
        id: id || "",
        tagName: (extra && extra.tagName) || "DIV",
        isConnected: true,
        classList: makeClassList(classes),
        style: makeStyle(),
        dataset: Object.assign({{}}, (extra && extra.dataset) || {{}}),
        children: [],
        parentElement: null,
        clientWidth: (extra && extra.clientWidth) || 435,
        clientHeight: (extra && extra.clientHeight) || 216,
        offsetWidth: (extra && extra.clientWidth) || 435,
        offsetHeight: (extra && extra.clientHeight) || 216,
        textContent: "",
        appendChild(child) {{
            child.parentElement = el;
            el.children.push(child);
            return child;
        }},
        addEventListener(type, fn) {{ addListener(listeners, type, fn); }},
        removeEventListener(type, fn) {{ removeListener(listeners, type, fn); }},
        dispatchEvent(evt) {{
            if (!evt.target) evt.target = el;
            if (!evt.currentTarget) evt.currentTarget = el;
            fireListeners(listeners, evt);
        }},
        closest(selector) {{
            let cur = el;
            while (cur) {{
                if (selector.split(",").some((s) => matchesSingle(cur, s))) return cur;
                cur = cur.parentElement;
            }}
            return null;
        }},
        querySelectorAll(selector) {{
            const out = [];
            function walk(node) {{
                for (const ch of node.children) {{
                    if (selector.split(",").some((s) => matchesSingle(ch, s))) out.push(ch);
                    walk(ch);
                }}
            }}
            walk(el);
            return out;
        }},
        querySelector(selector) {{
            return el.querySelectorAll(selector)[0] || null;
        }},
        getAttribute(name) {{
            if (name in attrs) return attrs[name];
            if (name.startsWith("data-")) {{
                const key = name.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
                return key in el.dataset ? String(el.dataset[key]) : null;
            }}
            return null;
        }},
        setAttribute(name, val) {{
            attrs[name] = String(val);
            if (name.startsWith("data-")) {{
                const key = name.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
                el.dataset[key] = String(val);
            }}
        }},
        getBoundingClientRect() {{
            return {{ left: 120, top: 180, right: 555, bottom: 396, width: 435, height: 216 }};
        }},
    }};
    return el;
}}

const rootEl = makeEl("documentRoot", ["spending-root"], {{ tagName: "HTML", attrs: {{ "data-theme": "light" }} }});
const showcaseEl = makeEl("spendingCardSection", ["spending-card-showcase"], {{ tagName: "SECTION" }});
const stageEl = makeEl("spendingCardStage", ["spending-card-stage"]);
const gyroEl = makeEl("spendingCardGyro", ["spending-card-gyro"]);
const shakeEl = makeEl("spendingCardShake", ["spending-card-shake"]);
const cardEl = makeEl("dynamicSpendingCard", ["spending-card", "spending-visual"], {{
    dataset: {{ totalAmount: "7069" }},
}});
const currencyLayerEl = makeEl("spendingCardCurrencyLayer", ["spending-card-currency-layer"]);
for (let i = 1; i <= 5; i++) {{
    currencyLayerEl.appendChild(makeEl("", ["spending-note", `spending-note--${{i}}`], {{
        dataset: {{ noteIndex: String(i - 1), noteSlot: String(i) }},
        attrs: {{ "data-note-index": String(i - 1), "data-note-slot": String(i) }},
    }}));
}}
const legendEl = makeEl("spendingCardLegend", ["spending-legend"]);
cardEl.appendChild(currencyLayerEl);
shakeEl.appendChild(cardEl);
gyroEl.appendChild(shakeEl);
stageEl.appendChild(gyroEl);
showcaseEl.appendChild(stageEl);
rootEl.appendChild(showcaseEl);
rootEl.appendChild(legendEl);

const idMap = new Map([
    ["spendingCardSection", showcaseEl],
    ["spendingCardStage", stageEl],
    ["spendingCardGyro", gyroEl],
    ["spendingCardShake", shakeEl],
    ["dynamicSpendingCard", cardEl],
    ["spendingCardCurrencyLayer", currencyLayerEl],
    ["spendingCardLegend", legendEl],
]);

const docObj = {{
    readyState: "loading",
    visibilityState: "visible",
    hidden: false,
    documentElement: rootEl,
    body: rootEl,
    getElementById(id) {{ return idMap.get(id) || null; }},
    querySelector(sel) {{ return rootEl.querySelector(sel); }},
    querySelectorAll(sel) {{ return rootEl.querySelectorAll(sel); }},
    addEventListener(type, fn) {{ addListener(docListeners, type, fn); }},
    removeEventListener(type, fn) {{ removeListener(docListeners, type, fn); }},
}};

function MockDeviceOrientationEvent() {{}}
function MockDeviceMotionEvent() {{}}

let ioObserved = null;
class MockIntersectionObserver {{
    constructor(cb) {{ ioCallback = cb; }}
    observe(target) {{ ioObserved = target; }}
    unobserve() {{}}
    disconnect() {{}}
}}

const sandbox = {{
    Math,
    Number,
    String,
    Array,
    Object,
    Set,
    Map,
    JSON,
    Infinity,
    NaN,
    isFinite,
    parseFloat,
    parseInt,
    Date: Object.assign(function() {{ return new Date(nowMs); }}, {{ now: () => nowMs }}),
    performance: {{ now: () => nowMs }},
    console,
    setTimeout,
    clearTimeout,
    IntersectionObserver: MockIntersectionObserver,
    DeviceOrientationEvent: MockDeviceOrientationEvent,
    DeviceMotionEvent: MockDeviceMotionEvent,
    document: docObj,
    navigator: {{ maxTouchPoints: 5, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)" }},
    window: {{
        innerWidth: 390,
        innerHeight: 844,
        isSecureContext: true,
        screen: {{ orientation: {{ angle: 0 }} }},
        orientation: 0,
        devicePixelRatio: 2,
        document: docObj,
        navigator: {{ maxTouchPoints: 5, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)" }},
        performance: {{ now: () => nowMs }},
        DeviceOrientationEvent: MockDeviceOrientationEvent,
        DeviceMotionEvent: MockDeviceMotionEvent,
        IntersectionObserver: MockIntersectionObserver,
        matchMedia(query) {{
            return {{
                matches: query.includes("prefers-reduced-motion") ? reducedMotionMatches : false,
                media: query,
                addEventListener() {{}},
                removeEventListener() {{}},
                addListener() {{}},
                removeListener() {{}},
            }};
        }},
        requestAnimationFrame(cb) {{
            const id = nextRafId++;
            rafQueue.set(id, cb);
            return id;
        }},
        cancelAnimationFrame(id) {{ rafQueue.delete(id); }},
        addEventListener(type, fn) {{ addListener(winListeners, type, fn); }},
        removeEventListener(type, fn) {{ removeListener(winListeners, type, fn); }},
        getComputedStyle(el) {{
            return {{
                getPropertyValue(prop) {{ return el.style.getPropertyValue(prop) || ""; }},
                opacity: "1",
                transform: "none",
            }};
        }},
    }},
}};
sandbox.window.window = sandbox.window;
sandbox.globalThis = sandbox.window;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync({js_path!r}, "utf-8"), sandbox);

docObj.readyState = "complete";
fireListeners(docListeners, {{ type: "DOMContentLoaded", target: docObj }});

function stepRaf(dtMs) {{
    nowMs += dtMs;
    const pending = Array.from(rafQueue.entries());
    rafQueue.clear();
    pending.forEach(([, cb]) => cb(nowMs));
}}

const api = sandbox.window.SpendlySpendingCard;
assert(api, "window.SpendlySpendingCard should initialize");

// 1. Currency controller invariants (exact 5 notes, 1500ms stagger, 7500ms cycle)
const state0 = api.getCurrencyState();
assert.strictEqual(state0.noteCount, 5);
assert.strictEqual(state0.expectedNoteCount, 5);
assert.strictEqual(state0.staggerMs, 1500);
assert.strictEqual(state0.cycleMs, 7500);
assert.strictEqual(state0.paused, false);
assert.strictEqual(state0.reducedMotion, false);
assert.strictEqual(currencyLayerEl.children.length, 5);

// 2. animationiteration reuses all 5 elements cleanly and updates bounded --note-lane-offset
currencyLayerEl.children.forEach((noteEl, idx) => {{
    noteEl.dispatchEvent({{
        type: "animationiteration",
        target: noteEl,
        currentTarget: noteEl,
        animationName: `spendingNoteFall${{idx + 1}}`,
    }});
}});
const stateIter = api.getCurrencyState();
assert.deepStrictEqual(stateIter.passCounts, [1, 1, 1, 1, 1]);
assert.strictEqual(currencyLayerEl.children.length, 5);
currencyLayerEl.children.forEach((noteEl) => {{
    const offsetStr = noteEl.style.getPropertyValue("--note-lane-offset");
    assert(offsetStr.endsWith("cqw"), "Expected --note-lane-offset in cqw, got: " + offsetStr);
    const val = parseFloat(offsetStr);
    assert(val >= -3 && val <= 3, "Lane drift must stay bounded inside card: " + val);
}});

// 3. Page visibility + IntersectionObserver pause & resume currency cleanly
docObj.visibilityState = "hidden";
docObj.hidden = true;
fireListeners(docListeners, {{ type: "visibilitychange", target: docObj }});
assert.strictEqual(api.getCurrencyState().paused, true);
assert(stageEl.classList.contains("is-currency-paused"));

docObj.visibilityState = "visible";
docObj.hidden = false;
fireListeners(docListeners, {{ type: "visibilitychange", target: docObj }});
assert.strictEqual(api.getCurrencyState().paused, false);
assert(!stageEl.classList.contains("is-currency-paused"));

assert(typeof ioCallback === "function", "Expected IntersectionObserver callback");
ioCallback([{{ target: ioObserved || stageEl, isIntersecting: false }}]);
assert.strictEqual(api.getCurrencyState().offscreen, true);
assert.strictEqual(api.getCurrencyState().paused, true);
ioCallback([{{ target: ioObserved || stageEl, isIntersecting: true }}]);
assert.strictEqual(api.getCurrencyState().offscreen, false);
assert.strictEqual(api.getCurrencyState().paused, false);

// 4. Stationary DeviceOrientationEvent invariance -> active physical tilt -> smooth return to exact neutral
function sendOrient(beta, gamma, alpha = 0) {{
    fireListeners(winListeners, {{ type: "deviceorientation", beta, gamma, alpha }});
}}

// 25 frames of held stationary phone with realistic +/- 0.03 deg sensor jitter
for (let i = 0; i < 25; i++) {{
    const n1 = Math.sin(i * 1.7) * 0.03;
    const n2 = Math.cos(i * 2.1) * 0.03;
    sendOrient(42.0 + n1, -3.0 + n2, 10.0);
    stepRaf(16);
}}
assert.strictEqual(
    gyroEl.classList.contains("has-gyro-active"),
    false,
    "Stationary phone with minor sensor noise must NEVER activate tilt"
);

// Physical user tilt (+14 deg beta, +16 deg gamma) over 14 frames
for (let i = 1; i <= 14; i++) {{
    const t = i / 14;
    sendOrient(42.0 + t * 14.0, -3.0 + t * 16.0, 10.0);
    stepRaf(16);
}}
assert.strictEqual(
    gyroEl.classList.contains("has-gyro-active"),
    true,
    "Physical tilt must smoothly engage card gyro response; diag=" + JSON.stringify(api.getMotionDiagnostics())
);
const activeTiltY = parseFloat(gyroEl.style.getPropertyValue("--card-gyro-tilt-y") || "0");
assert(Math.abs(activeTiltY) > 0.2, "Expected non-trivial tiltY during physical tilt, got: " + activeTiltY);

// Hold at the new rested angle with tiny noise -> must smoothly settle back to neutral
for (let i = 0; i < 160; i++) {{
    const n = Math.sin(i * 1.3) * 0.02;
    sendOrient(56.0 + n, 13.0 - n, 10.0);
    stepRaf(16);
    if (!gyroEl.classList.contains("has-gyro-active") && i > 20) break;
}}
assert.strictEqual(
    gyroEl.classList.contains("has-gyro-active"),
    false,
    "Card must return smoothly to neutral once phone stops moving; diag=" + JSON.stringify(api.getMotionDiagnostics())
);
assert.strictEqual(gyroEl.style.getPropertyValue("--card-gyro-tilt-x"), "");
assert.strictEqual(gyroEl.style.getPropertyValue("--card-gyro-tilt-y"), "");
assert.strictEqual(gyroEl.style.getPropertyValue("--card-gyro-rot"), "");

// 5. Reduced motion mode disables currency motion cleanly
reducedMotionMatches = true;
docObj.visibilityState = "hidden";
fireListeners(docListeners, {{ type: "visibilitychange", target: docObj }});
docObj.visibilityState = "visible";
fireListeners(docListeners, {{ type: "visibilitychange", target: docObj }});
const reducedState = api.getCurrencyState();
assert.strictEqual(reducedState.reducedMotion, true);
assert.strictEqual(reducedState.paused, true);
assert(stageEl.classList.contains("is-currency-paused"));
"""

    res = subprocess.run([node_bin, "-e", harness], capture_output=True, text=True, check=False)
    assert res.returncode == 0, f"SpendlySpendingCard Node harness failed:\nSTDOUT: {res.stdout}\nSTDERR: {res.stderr}"
