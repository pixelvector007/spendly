"""Verification tests for the Spendly Apple-inspired Liquid Glass UI redesign."""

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


def test_dark_first_theme_defaults_and_switching(isolated_client):
    """Unauthenticated, seeded, and newly registered accounts default to dark theme with working switchers."""
    # Unauthenticated pages resolve to dark-first immediately before paint
    for path in ("/", "/login", "/register", "/terms", "/privacy"):
        html = isolated_client.get(path).get_data(as_text=True)
        assert 'data-theme-preference="dark"' in html

    # Seeded Demo User defaults to dark
    demo_user = db.get_user_by_email("demo@spendly.com")
    assert demo_user is not None
    assert demo_user["theme_preference"] == "dark"

    # Newly registered user defaults to dark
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
    assert new_user["theme_preference"] == "dark"

    isolated_client.post(
        "/login",
        data={"email": "aarav.apple@spendly.com", "password": "password123"},
    )
    assert 'data-theme-preference="dark"' in isolated_client.get("/dashboard").get_data(as_text=True)

    # User can opt into light or system via profile settings API and re-hydrate cleanly
    switch_light = isolated_client.post("/api/profile/theme", json={"theme_preference": "light"})
    assert switch_light.status_code == 200
    assert switch_light.get_json()["theme_preference"] == "light"
    assert 'data-theme-preference="light"' in isolated_client.get("/profile").get_data(as_text=True)

    switch_system = isolated_client.post("/api/profile/theme", json={"theme_preference": "system"})
    assert switch_system.status_code == 200
    assert 'data-theme-preference="system"' in isolated_client.get("/dashboard").get_data(as_text=True)


def test_unified_liquid_glass_dock_and_minimal_top_utility_header(isolated_client):
    """All pages use the minimal top utility bar + unified floating Liquid Glass dock without old navbar."""
    for pub_route in ("/", "/login", "/register"):
        html = isolated_client.get(pub_route).get_data(as_text=True)
        assert 'class="top-utility-header"' in html
        assert 'id="liquidDock"' in html
        assert 'id="openCommandPaletteBtn"' in html
        assert 'class="navbar"' not in html
        assert 'id="navMobileDrawer"' not in html

    isolated_client.post("/login", data={"email": "demo@spendly.com", "password": "demo123"})

    for route, dock_id in (
        ("/dashboard", "home"),
        ("/transactions", "transactions"),
        ("/budgets", "budgets"),
        ("/analytics", "analytics"),
        ("/profile", "profile"),
    ):
        html = isolated_client.get(route).get_data(as_text=True)
        assert 'class="top-utility-header"' in html
        assert 'id="topProfileShortcut"' in html
        assert 'id="openCommandPaletteBtn"' in html
        assert 'id="liquidDock"' in html
        assert f'data-dock-id="{dock_id}"' in html
        assert 'id="navAccountDropdown"' not in html
        assert 'id="navMobileDrawer"' not in html
        assert 'class="navbar"' not in html


def test_minimalist_wallet_homepage_omits_budgets_and_charts(isolated_client):
    """Homepage prioritizes Total Balance, flows, quick actions, period bar, and up to 5 recent items."""
    isolated_client.post("/login", data={"email": "demo@spendly.com", "password": "demo123"})
    dash_html = isolated_client.get("/dashboard").get_data(as_text=True)

    for required in (
        "dash-wallet-hero",
        "Total Balance",
        "Total Income",
        "Total Expenses",
        'id="openAddExpenseBtn"',
        'id="openAddIncomeBtn"',
        'id="periodSelector"',
        'id="recentTransactionsSection"',
        'data-minimal-list="true"',
        'id="viewAllTransactionsBtn"',
    ):
        assert required in dash_html

    # Monthly budget cards, Analytics charts, and Transaction search clutter stay off homepage
    for excluded in (
        'id="budgetsSection"',
        'id="budgetOverallBanner"',
        "Remaining Monthly Budget",
        'id="spendingCardSection"',
        'id="categoryBreakdownSection"',
        'id="categoryDonutSvg"',
        'id="monthlyTrendSvg"',
        'id="spendingTrendSvg"',
        'id="monthlyRecapSection"',
        'id="txSearchInput"',
        'id="txFilterBar"',
        "<table",
    ):
        assert excluded not in dash_html

    assert len(re.findall(r'class="tx-row tx-row--native', dash_html)) <= 5


def test_transactions_native_grouped_list_replaces_tables(isolated_client):
    """Transactions page renders native date-grouped rows without HTML tables, while Profile stays focused."""
    isolated_client.post("/login", data={"email": "demo@spendly.com", "password": "demo123"})

    tx_html = isolated_client.get("/transactions").get_data(as_text=True)
    for token in (
        'class="tx-grouped-list"',
        'class="tx-date-group"',
        'class="tx-date-separator"',
        'class="tx-group-surface"',
        'class="tx-row tx-row--native',
        'class="tx-row-icon',
        'id="txSearchInput"',
        'id="txFilterBar"',
        'id="txTypeFilterBar"',
        'id="txSortDropdown"',
    ):
        assert token in tx_html
    assert "<table" not in tx_html
    assert "<tr" not in tx_html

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
    for content in (style_css, dashboard_css, profile_css, landing_css):
        assert "prefers-reduced-motion: reduce" in content
