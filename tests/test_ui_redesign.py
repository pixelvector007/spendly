"""Verification tests for the Spendly Apple-inspired Liquid Glass UI redesign."""

from datetime import date, timedelta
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
def isolated_client(tmp_path, monkeypatch):
    """Provide an isolated Flask test client with a fresh seeded SQLite database."""
    test_db = tmp_path / "test_ui_redesign.db"
    monkeypatch.setattr(db, "DB_PATH", str(test_db))
    db.init_db()
    db.seed_db()
    app_module.app.config["TESTING"] = True
    with app_module.app.test_client() as test_client:
        yield test_client


def test_light_first_theme_defaults_and_switching(isolated_client):
    """Unauthenticated, seeded, and newly registered accounts default to light theme with working switchers."""
    # Unauthenticated pages resolve to light-first immediately before paint
    for path in ("/", "/login", "/register", "/terms", "/privacy"):
        html = isolated_client.get(path).get_data(as_text=True)
        assert 'data-theme-preference="light"' in html

    # Seeded Demo User defaults to light
    demo_user = db.get_user_by_email("demo@spendly.com")
    assert demo_user is not None
    assert demo_user["theme_preference"] == "light"

    # Newly registered user defaults to light
    reg = isolated_client.post(
        "/register",
        data={
            "name": "Aarav Mehta",
            "email": "aarav.apple@spendly.com",
            "password": "password123",
        },
        follow_redirects=False,
    )
    assert reg.status_code == 302
    new_user = db.get_user_by_email("aarav.apple@spendly.com")
    assert new_user is not None
    assert new_user["theme_preference"] == "light"

    isolated_client.post(
        "/login",
        data={"email": "aarav.apple@spendly.com", "password": "password123"},
    )
    assert 'data-theme-preference="light"' in isolated_client.get("/dashboard").get_data(as_text=True)

    # User can opt into dark or system via profile settings API and re-hydrate cleanly
    switch_dark = isolated_client.post("/api/profile/theme", json={"theme_preference": "dark"})
    assert switch_dark.status_code == 200
    assert switch_dark.get_json()["theme_preference"] == "dark"
    assert 'data-theme-preference="dark"' in isolated_client.get("/profile").get_data(as_text=True)

    switch_system = isolated_client.post("/api/profile/theme", json={"theme_preference": "system"})
    assert switch_system.status_code == 200
    assert 'data-theme-preference="system"' in isolated_client.get("/dashboard").get_data(as_text=True)


def test_unified_liquid_glass_dock_and_minimal_top_utility_header(isolated_client):
    """All pages use the minimal top utility bar + unified floating Liquid Glass dock without old navbar."""
    for pub_route in ("/", "/login", "/register"):
        html = isolated_client.get(pub_route).get_data(as_text=True)
        assert 'class="top-utility-header"' in html
        assert 'id="liquidDockShell" data-dock-count="5"' in html
        assert 'id="liquidDock"' in html
        assert 'id="openCommandPaletteBtn"' in html
        assert 'class="navbar"' not in html
        assert 'id="navMobileDrawer"' not in html

    isolated_client.post("/login", data={"email": "demo@spendly.com", "password": "demo123"})

    for route, dock_id in (
        ("/dashboard", "home"),
        ("/expenses", "expenses"),
        ("/analytics", "analytics"),
        ("/profile", "profile"),
    ):
        html = isolated_client.get(route).get_data(as_text=True)
        assert 'class="top-utility-header"' in html
        assert 'id="topProfileShortcut"' in html
        assert 'id="openCommandPaletteBtn"' in html
        assert 'id="liquidDockShell" data-dock-count="4"' in html
        assert 'id="liquidDock"' in html
        assert f'data-dock-id="{dock_id}"' in html
        assert 'data-dock-id="budgets"' not in html
        assert 'data-dock-id="transactions"' not in html
        assert 'id="navAccountDropdown"' not in html
        assert 'id="navMobileDrawer"' not in html
        assert 'class="navbar"' not in html

    legacy_tx = isolated_client.get("/transactions", follow_redirects=False)
    assert legacy_tx.status_code == 302
    assert legacy_tx.headers["Location"].endswith("/expenses")


def test_minimalist_wallet_homepage_omits_budgets_and_charts(isolated_client):
    """Home page renders the minimalist Spendly card, Wallet Bento overview, Recent Expenses, and Add Expense."""
    isolated_client.post("/login", data={"email": "demo@spendly.com", "password": "demo123"})
    dash_html = isolated_client.get("/dashboard").get_data(as_text=True)

    for required in (
        'id="spendingCardSection"',
        'id="spendingCardStage"',
        'id="dynamicSpendingCard"',
        "spending-card-brand",
        "spending-card-brand-mark",
        "Spendly",
        "spending-card-mesh",
        "spending-card-frost",
        "spending-card-sheen",
        "spending-card-edge",
        "spending-visual-body",
        "spending-visual-sculpture",
        'id="spendingCardLegend"',
        "spending_card.js",
        "Total Spending",
        "Shopping",
        "30.4%",
        "₹7,069.00",
        "₹883.62",
        "dash-compact-flows",
        "Top Category",
        "Average Expense",
        "Recent Expenses",
        "dash-quick-bar",
        'id="openAddExpenseBtn"',
        'id="periodSelector"',
        'id="recentTransactionsSection"',
        'data-minimal-list="true"',
        'id="viewAllTransactionsBtn"',
    ):
        assert required in dash_html

    for removed_or_income_token in (
        'id="walletCardStage"',
        'id="walletBalanceCard"',
        'id="financialOverviewSection"',
        "wallet_card.js",
        "Total Balance",
        "Total Income",
        "Net surplus",
        "Net deficit",
        'id="openAddIncomeBtn"',
        'id="txModeSwitch"',
        'id="txTypeFilterBar"',
        'id="spendingCardTotal"',
        'id="spendingCardPeriod"',
        'id="spendingCardDominant"',
        "Spending Atmosphere",
    ):
        assert removed_or_income_token not in dash_html

    # Verify visual hierarchy order: Welcome -> Spending Atmosphere Card -> Flows -> Recent Expenses -> Quick Add
    welcome_pos = dash_html.index("Welcome back,")
    card_pos = dash_html.index('id="dynamicSpendingCard"')
    flows_pos = dash_html.index("dash-compact-flows")
    tx_pos = dash_html.index('id="recentTransactionsSection"')
    quick_pos = dash_html.index("dash-quick-bar")
    assert welcome_pos < card_pos < flows_pos < tx_pos < quick_pos

    # Monthly budget cards, Analytics charts, and search clutter stay off homepage
    for excluded in (
        'id="budgetsSection"',
        'id="budgetOverallBanner"',
        "Remaining Monthly Budget",
        'id="categoryBreakdownSection"',
        'id="categoryDonutSvg"',
        'id="weeklyTrendSvg"',
        'id="monthlyTrendSvg"',
        'id="spendingTrendSvg"',
        'id="monthlyRecapSection"',
        'id="txSearchInput"',
        'id="txFilterBar"',
        "<table",
    ):
        assert excluded not in dash_html

    # Coloured Apple card is not duplicated on Analytics, while all other Analytics sections remain intact
    analytics_html = isolated_client.get("/analytics").get_data(as_text=True)
    assert 'id="spendingCardSection"' not in analytics_html
    assert 'id="dynamicSpendingCard"' not in analytics_html
    assert 'id="categoryBreakdownSection"' in analytics_html
    assert 'id="monthlyRecapSection"' in analytics_html

    assert len(re.findall(r'class="tx-row tx-row--native', dash_html)) <= 5

    # Card reflects real computed data for another user too (no hardcoded total)
    isolated_client.get("/logout")
    isolated_client.post(
        "/register",
        data={"name": "Rhea Nair", "email": "rhea.wallet@spendly.com", "password": "password123"},
    )
    isolated_client.post(
        "/login",
        data={"email": "rhea.wallet@spendly.com", "password": "password123"},
    )
    rhea_dash = isolated_client.get("/dashboard").get_data(as_text=True)
    assert 'data-empty="true"' in rhea_dash
    assert "Neutral · Ready" not in rhea_dash
    assert "No expenses yet" in rhea_dash
    assert "₹0.00" in rhea_dash
    assert "₹7,069.00" not in rhea_dash


def test_transactions_native_grouped_list_replaces_tables(isolated_client):
    """Expenses page renders native date-grouped rows without HTML tables or income filters, while Profile stays focused."""
    isolated_client.post("/login", data={"email": "demo@spendly.com", "password": "demo123"})

    tx_html = isolated_client.get("/expenses").get_data(as_text=True)
    for token in (
        "All Expenses",
        'class="tx-grouped-list"',
        'class="tx-date-group"',
        'class="tx-date-separator"',
        'class="tx-group-surface"',
        'class="tx-row tx-row--native',
        'class="tx-row-icon',
        'id="txSearchInput"',
        'id="txFilterBar"',
        'id="txSortDropdown"',
    ):
        assert token in tx_html
    assert 'id="txTypeFilterBar"' not in tx_html
    assert 'id="txModeSwitch"' not in tx_html
    assert "tx-row--income" not in tx_html
    assert "<table" not in tx_html
    assert "<tr" not in tx_html

    analytics_html = isolated_client.get("/analytics").get_data(as_text=True)
    for marker in ('id="weeklyTrendSvg"', 'id="monthlyTrendSvg"', 'id="spendingTrendSvg"', 'id="categoryDonutSvg"'):
        assert marker in analytics_html
    assert 'id="openAddIncomeBtn"' not in analytics_html

    # Profile remains dedicated Apple Settings workspace
    profile_html = isolated_client.get("/profile").get_data(as_text=True)
    for token in (
        'id="profileHeaderSection"',
        "Personal Information",
        "Account Preferences",
        'data-liquid-slider="theme-inline"',
        'id="profileSecuritySection"',
        'id="profileAccountManagementSection"',
        'id="profileLogoutBtn"',
        'id="openDeleteAccountBtn"',
    ):
        assert token in profile_html
    assert 'id="recentTransactionsSection"' not in profile_html
    assert 'id="budgetsSection"' not in profile_html


def test_scoped_liquid_glass_apple_tokens_and_reduced_motion():
    """CSS enforces Apple Charcoal + System Blue palette, system fonts, zero-hex modules, and motion safety."""
    base_html = (ROOT_DIR / "templates" / "base.html").read_text(encoding="utf-8")
    assert "fonts.googleapis.com" not in base_html
    assert "fonts.gstatic.com" not in base_html

    style_css = (ROOT_DIR / "static" / "css" / "style.css").read_text(encoding="utf-8")
    dashboard_css = (ROOT_DIR / "static" / "css" / "dashboard.css").read_text(encoding="utf-8")
    profile_css = (ROOT_DIR / "static" / "css" / "profile.css").read_text(encoding="utf-8")
    landing_css = (ROOT_DIR / "static" / "css" / "landing.css").read_text(encoding="utf-8")

    # Apple system font stack & single restrained System Blue accent in style.css
    assert "-apple-system" in style_css
    assert '"SF Pro Display"' in style_css
    assert "#000000" in style_css
    assert "#0A84FF" in style_css
    assert "#007AFF" in style_css
    assert "#30D158" in style_css
    assert "#FF453A" in style_css

    # Category badges preserved without shifting the global accent color per category
    assert "body[data-dominant-category=" not in style_css

    # Modular stylesheets have zero hardcoded hex literals
    hex_pattern = re.compile(r"#[0-9a-fA-F]{3,8}\b")
    for name, content in (
        ("dashboard.css", dashboard_css),
        ("profile.css", profile_css),
        ("landing.css", landing_css),
    ):
        assert hex_pattern.findall(content) == [], f"Unexpected hex literal in {name}"

    # All templates & partials contain zero inline HTML style attributes
    template_paths = list((ROOT_DIR / "templates").glob("*.html")) + list(
        (ROOT_DIR / "templates" / "partials").glob("*.html")
    )
    for tpl in template_paths:
        text = tpl.read_text(encoding="utf-8")
        assert 'style="' not in text, f"Inline style= found in {tpl.name}"
        assert "style='" not in text, f"Inline style=' found in {tpl.name}"

    # Static content cards remain flat tonal rather than applying backdrop-filter everywhere
    assert "backdrop-filter" not in dashboard_css.split("@supports")[0]
    for dead_token in ("--wallet-card-bg", "--wallet-card-sheen", "--wallet-card-reflection"):
        assert dead_token not in style_css
        assert dead_token not in dashboard_css
    assert not (ROOT_DIR / "static" / "js" / "wallet_card.js").exists()
    assert "max-width: 960px;" in profile_css
    assert "max-width: 450px;" in profile_css
    assert "max-width: 780px;" not in dashboard_css
    for css_tok in (
        "--cat-food: #FF9F0A;",
        "--cat-shopping: #FF375F;",
        "--cat-transport: #0A84FF;",
        "--cat-entertainment: #BF5AF2;",
        "--cat-health: #30D158;",
        "--cat-education: #32D7E8;",
        "--cat-bills: #FFD60A;",
        "--cat-other: #8E8E93;",
    ):
        assert css_tok in style_css
    assert ".spending-card-mesh" in profile_css
    assert ".spending-visual-sculpture" in profile_css
    for content in (style_css, dashboard_css, profile_css, landing_css):
        assert "prefers-reduced-motion: reduce" in content


def test_liquid_glass_rainbow_iridescence_and_edge_refraction():
    """Liquid Glass surfaces apply authentic optical speculars, ambient color spill, localized corner dispersion, SVG edge lensing, and reduced-motion safety."""
    style_css = (ROOT_DIR / "static" / "css" / "style.css").read_text(encoding="utf-8")
    dashboard_css = (ROOT_DIR / "static" / "css" / "dashboard.css").read_text(encoding="utf-8")
    profile_css = (ROOT_DIR / "static" / "css" / "profile.css").read_text(encoding="utf-8")
    landing_css = (ROOT_DIR / "static" / "css" / "landing.css").read_text(encoding="utf-8")
    base_html = (ROOT_DIR / "templates" / "base.html").read_text(encoding="utf-8")
    optics_js = (ROOT_DIR / "static" / "js" / "liquid_optics.js").read_text(encoding="utf-8")

    # Reject uniform conic rainbow gradient borders in favor of optical refraction & localized spectral bevels
    assert "conic-gradient(" not in style_css, "Optical Liquid Glass must not use generic conic-gradient rainbow rings"

    # Light and dark theme blocks must both define the optical specular, spill, and dispersion tokens
    light_marker = ':root,\nhtml[data-resolved-theme="light"] {'
    dark_marker = 'html[data-resolved-theme="dark"] {'
    light_start = style_css.index(light_marker)
    dark_start = style_css.index(dark_marker)
    theme_switch_start = style_css.index("html.is-theme-switching")
    light_block = style_css[light_start:dark_start]
    dark_block = style_css[dark_start:theme_switch_start]

    optical_tokens = (
        "--env-spill-a-color:",
        "--env-spill-b-color:",
        "--env-spill-c-color:",
        "--env-spill-d-color:",
        "--glass-cursor-peak:",
        "--glass-cursor-edge-peak:",
        "--glass-cursor-pool:",
        "--glass-cursor-fringe:",
        "--glass-dock-glaze:",
        "--glass-specular-rim:",
        "--glass-spectral-bevel:",
        "--glass-irid-nav-caustic:",
        "--glass-droplet-disp-cool:",
        "--glass-droplet-disp-warm:",
        "--glass-droplet-disp-gold:",
        "--glass-slider-refract-shadow:",
    )
    for block_name, block_text in (("dark", dark_block), ("light", light_block)):
        for tok in optical_tokens:
            assert tok in block_text, f"Missing {tok} in {block_name} theme block"

    # Masked specular rim & localized curved-corner spectral bevels must cover Liquid Glass surfaces
    assert "@supports ((mask-composite: exclude) or (-webkit-mask-composite: xor))" in style_css
    assert "mask-composite: exclude;" in style_css
    assert "-webkit-mask-composite: xor;" in style_css

    for glass_selector in (
        ".glass-subtle::before",
        ".glass-regular::before",
        ".glass-elevated::before",
        ".glass-tinted::before",
        ".top-brand::before",
        ".top-profile-pill::before",
        ".top-auth-pill::before",
        ".nav-cmd-trigger::before",
        ".liquid-dock-rim::before",
        ".liquid-droplet-rim::before",
        ".liquid-slider-pill::before",
        ".btn-ghost::before",
        ".hero-badge::before",
        ".hero-btn-secondary::before",
        ".dash-quick-bar-pill::before",
        ".spendly-modal-dialog::before",
        ".video-modal-content::before",
        ".period-custom-range::before",
        ".month-nav-pill::before",
        ".sort-trigger::before",
        ".tx-detail-hero::before",
        ".story-step::before",
        ".spending-card-edge::before",
        ".spending-orb-core::before",
    ):
        assert glass_selector in style_css, f"Missing optical edge rule for {glass_selector}"

    # Ambient spill, cursor light pool, item hover glow, and SVG displacement filters
    assert "@keyframes glassAmbientBreathe" in style_css
    assert "@keyframes glassSpectralBreath" in style_css
    assert ".liquid-dock-glass::before" in style_css
    assert ".liquid-dock-glass::after" in style_css
    assert ".liquid-dock-item::before" in style_css
    assert "html.has-svg-backdrop-lens .liquid-dock-glass" in style_css
    assert ".liquid-droplet-specular" in style_css
    assert "--droplet-sheen-x" in style_css

    assert '<svg class="liquid-optics-svg"' in base_html
    assert 'id="spendlyLiquidLens"' in base_html
    assert 'id="spendlyDropletLens"' in base_html
    assert "<feDisplacementMap" in base_html
    assert "js/liquid_optics.js" in base_html

    for js_symbol in ("initSvgEdgeLensing", "initAmbientSpillSystem", "initCursorIllumination", "prefersReducedMotion"):
        assert js_symbol in optics_js, f"Missing {js_symbol} in liquid_optics.js"

    reduced_block = style_css[style_css.index("@media (prefers-reduced-motion: reduce)") :]
    assert ".liquid-dock-glass::before" in reduced_block
    assert ".liquid-dock-glass::after" in reduced_block
    assert "animation: none !important;" in reduced_block

    # Scrollable sliders and wide modals keep clean edge refraction without scroll clipping
    assert "var(--glass-slider-refract-shadow)" in profile_css
    assert "var(--glass-slider-refract-shadow)" in landing_css
    assert "var(--glass-irid-nav-caustic)" in dashboard_css
    assert ".spendly-modal-dialog--wide > .spendly-modal-body" in profile_css


def test_expense_only_weekly_analytics_and_legacy_income_safety(isolated_client):
    """Rejects Income submissions across APIs, excludes legacy DB income rows safely, and builds Weekly Spending."""
    isolated_client.post(
        "/register",
        data={"name": "Meera Joshi", "email": "meera.expense@spendly.com", "password": "password123"},
    )
    isolated_client.post(
        "/login",
        data={"email": "meera.expense@spendly.com", "password": "password123"},
    )

    today = date.today()
    today_iso = today.isoformat()
    last_week_iso = (today - timedelta(days=7)).isoformat()
    month_key = today.strftime("%Y-%m")

    # Reject Income across expense, budget, and recurring endpoints
    assert (
        isolated_client.post(
            "/api/expenses",
            json={"title": "Salary", "amount": 50000, "category": "Income", "date": today_iso},
        ).status_code
        == 400
    )
    assert (
        isolated_client.post(
            "/api/budgets",
            json={"category": "Income", "month": month_key, "amount_limit": 5000},
        ).status_code
        == 400
    )
    assert (
        isolated_client.post(
            "/api/recurring",
            json={"title": "Salary", "amount": 50000, "category": "Income", "frequency": "monthly"},
        ).status_code
        == 400
    )

    # Create two expenses across two distinct weeks
    r1 = isolated_client.post(
        "/api/expenses",
        json={"title": "Metro Card", "amount": 600, "category": "Transportation", "date": last_week_iso},
    )
    assert r1.status_code == 201
    assert r1.get_json()["message"] == "Expense added."

    r2 = isolated_client.post(
        "/api/expenses",
        json={"title": "Grocery Run", "amount": 1400, "category": "Groceries", "date": today_iso},
    )
    assert r2.status_code == 201

    # Simulate a legacy Income row present in SQLite from before the transition
    meera = db.get_user_by_email("meera.expense@spendly.com")
    with db.get_db() as conn:
        conn.execute(
            "INSERT INTO expenses (user_id, title, amount, category, date, description) VALUES (?, ?, ?, ?, ?, ?)",
            (meera["id"], "Legacy Bonus", 80000.0, "Income", today_iso, "Legacy credit"),
        )
        conn.commit()

    # Legacy income row must be excluded from summaries, lists, weekly & monthly timelines
    summary = isolated_client.get("/api/profile/summary").get_json()
    assert summary["expense_count"] == 2
    assert summary["total_spent"] == 2000.0
    assert summary["avg_expense"] == 1000.0

    overview = isolated_client.get("/api/profile/overview").get_json()
    assert len(overview["transactions"]) == 2
    assert all(row["title"] != "Legacy Bonus" for row in overview["transactions"])
    assert len(overview["weekly_timeline"]) >= 2
    assert sum(w["expense_total"] for w in overview["weekly_timeline"]) == 2000.0
    assert sum(m["expense_total"] for m in overview["monthly_timeline"]) == 2000.0

    # Analytics page displays Weekly Spending chart & tagline without income toggles
    analytics_html = isolated_client.get("/analytics").get_data(as_text=True)
    assert 'id="weeklyTrendSvg"' in analytics_html
    assert 'id="weeklyTrendMeta"' in analytics_html
    assert "Weekly Spending" in analytics_html
    assert "Monthly Spending Trends" in analytics_html
    assert "Track what you spend. Understand where your money goes." in analytics_html
    assert 'id="openAddIncomeBtn"' not in analytics_html

    # Dashboard renders Wallet Bento grid with live trailing 7-day activity (zero inline CSS styles)
    dash_html = isolated_client.get("/dashboard").get_data(as_text=True)
    assert 'id="statTotalSpentBento"' in dash_html
    assert 'id="weeklyActivityCard"' in dash_html
    assert 'id="weeklyActivityBars"' in dash_html
    assert 'id="weeklyActivityTotal"' in dash_html
    assert "style=" not in dash_html

    assert "weekly_activity" in overview
    weekly = overview["weekly_activity"]
    assert len(weekly["days"]) == 7
    assert weekly["total"] == 1400.0
    assert any(d["category_key"] == "groceries" and d["pct"] == 100 for d in weekly["days"])

    # Charts module ships responsive non-overlapping X-axis tick striding
    charts_js = (ROOT_DIR / "static" / "js" / "dashboard_charts.js").read_text(encoding="utf-8")
    assert "function renderAxisTicksWithSpacing(" in charts_js
    assert "getComputedTextLength" in charts_js
