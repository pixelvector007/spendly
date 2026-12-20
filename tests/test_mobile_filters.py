"""Verification tests for mobile-only compact duration and category dropdowns."""

from pathlib import Path
import re
import shutil
import subprocess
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
    test_db = tmp_path / "test_mobile_filters.db"
    monkeypatch.setattr(db, "DB_PATH", str(test_db))
    with app_module.app.app_context():
        db.init_db()
        db.seed_db()
    app_module.app.config["TESTING"] = True
    with app_module.app.test_client() as test_client:
        yield test_client


def test_mobile_filter_dropdown_markup_and_desktop_isolation(isolated_client):
    """Expenses and Analytics render mobile dropdowns while desktop controls remain in markup."""
    isolated_client.post("/login", data={"email": "demo@spendly.com", "password": "demo123"})

    expenses_html = isolated_client.get("/expenses").get_data(as_text=True)
    analytics_html = isolated_client.get("/analytics?period=this-month").get_data(as_text=True)
    dashboard_html = isolated_client.get("/dashboard").get_data(as_text=True)

    expected_periods = [
        ("all", "All Time"),
        ("today", "Today"),
        ("yesterday", "Yesterday"),
        ("this-week", "This Week"),
        ("last-week", "Last Week"),
        ("this-month", "This Month"),
        ("last-month", "Last Month"),
        ("this-year", "This Year"),
        ("custom", "Custom Range"),
    ]

    for route_html in (expenses_html, analytics_html):
        # Desktop segmented toolbar remains in markup.
        assert 'id="periodSelector"' in route_html
        assert 'id="customPeriodForm"' in route_html
        # Mobile duration dropdown reuses the Sort dropdown visual classes.
        assert 'id="mobilePeriodDropdown"' in route_html
        assert 'class="sort-dropdown mobile-filter-dropdown mobile-period-dropdown"' in route_html
        assert 'id="mobilePeriodTrigger"' in route_html
        assert 'class="sort-trigger"' in route_html
        assert 'class="sort-menu glass-elevated"' in route_html
        assert 'id="mobilePeriodMenu"' in route_html
        for period_key, label in expected_periods:
            assert f'data-period="{period_key}"' in route_html
            assert f">{label}</button>" in route_html

        # Mobile period menu preserves the canonical option order.
        menu_start = route_html.index('id="mobilePeriodMenu"')
        menu_html = route_html[menu_start:route_html.index("</div>", menu_start)]
        period_offsets = [menu_html.index(f'data-period="{period_key}"') for period_key, _ in expected_periods]
        assert period_offsets == sorted(period_offsets)

    # Expenses keeps desktop controls and adds the mobile category dropdown.
    assert 'id="txSortDropdown"' in expenses_html
    assert 'class="sort-dropdown"' in expenses_html
    assert 'id="txAddExpenseBtn"' in expenses_html
    assert 'id="txFilterBar"' in expenses_html
    assert 'id="txCategoryDropdown"' in expenses_html
    assert 'id="txCategoryTrigger"' in expenses_html
    assert 'id="txCategoryMenu"' in expenses_html
    assert 'data-filter-category="all">All Categories</button>' in expenses_html

    # Analytics gets the mobile category dropdown alongside its category breakdown.
    assert 'id="analyticsCategoryDropdown"' in analytics_html
    assert 'id="analyticsCategoryTrigger"' in analytics_html
    assert 'data-filter-category="all">All Categories</button>' in analytics_html
    assert '<span id="mobilePeriodLabel" class="sort-trigger-label">This Month</span>' in analytics_html
    assert re.search(
        r'<button[^>]*class="sort-option is-selected"[^>]*data-period="this-month"[^>]*>This Month</button>',
        analytics_html,
    )

    # Dashboard uses its card dropdown only; no duplicate page-level mobile period dropdown.
    assert 'id="mobilePeriodDropdown"' not in dashboard_html
    assert 'id="mobileCardPeriodDropdown"' in dashboard_html

    # No inline styles added.
    assert 'style="' not in expenses_html
    assert 'style="' not in analytics_html


def test_mobile_filter_dropdown_css_is_scoped_and_reuses_sort_design():
    """Mobile-only dropdown rules are hidden on desktop and scoped to max-width: 600px."""
    profile_css = (ROOT_DIR / "static" / "css" / "profile.css").read_text(encoding="utf-8")

    assert re.findall(r"#[0-9a-fA-F]{3,8}\b", profile_css) == []

    marker = "Mobile Browser Only: Compact Filter Dropdowns & Spacing"
    assert marker in profile_css
    marker_index = profile_css.index(marker)
    desktop_part = profile_css[:marker_index]
    mobile_part = profile_css[marker_index:]

    assert ".mobile-filter-dropdown,\n.category-mobile-filter-wrap {\n    display: none;\n}" in desktop_part
    assert ".mobile-filter-dropdown[hidden] {\n    display: none !important;\n}" in desktop_part

    # Desktop category filter wraps all chips into visible rows instead of horizontally clipping them.
    assert ".tx-filter-bar {\n    position: relative;\n    display: inline-flex;\n    align-items: center;\n    flex-wrap: wrap;\n    max-width: 100%;\n    overflow: visible;" in desktop_part
    # Time-period pills use a balanced 3-column grid instead of a hardcoded 7-option nth-of-type split.
    assert ".period-pill:nth-of-type(n+5)" not in profile_css
    assert profile_css.count("grid-template-columns: repeat(3, minmax(0, 1fr));") >= 3

    assert "@media (max-width: 600px)" in mobile_part
    for required_rule in (
        ".financial-page:not(.dash-minimal-page) .period-toolbar {",
        ".financial-page:not(.dash-minimal-page) .period-toolbar .period-segmented,",
        ".tx-ledger-section .tx-filter-bar.liquid-slider {",
        ".mobile-filter-dropdown {",
        ".mobile-filter-dropdown[hidden] {",
        ".mobile-period-dropdown .sort-trigger {",
        "#txAddExpenseBtn {",
        "display: none;",
        ".tx-ledger-section .tx-filter-stack {",
        ".category-mobile-filter-wrap {",
        "min-height: 44px;",
        "max-height: min(360px, calc(100dvh - 8.5rem));",
        "overscroll-behavior: contain;",
        "z-index: 170;",
        ".sort-dropdown.is-dropup .sort-menu {",
        "#expensesPage > .profile-container,",
        "#analyticsPage > .profile-container {",
    ):
        assert required_rule in mobile_part, f"Missing mobile rule: {required_rule}"

    # Mobile refinements stay scoped away from Dashboard and Budgets.
    assert ".financial-page .dash-page-header {" not in mobile_part
    assert ".financial-page .dash-page-title {" not in mobile_part
    assert "> .profile-container {\n        gap: 1.05rem;\n    }" in mobile_part

    # Desktop-specific layout rules are not changed outside the mobile guard.
    assert ".period-toolbar .period-segmented {\n        display: none;\n    }" not in desktop_part
    assert "#txAddExpenseBtn {\n    display: none;\n}" not in desktop_part


def test_mobile_filter_dropdown_runtime_interactions():
    """Run the dropdown interactions in Node to verify period, custom range, and category flows."""
    node_bin = shutil.which("node") or "/opt/homebrew/bin/node"
    if not Path(node_bin).exists():
        pytest.skip("Node.js binary not available")

    js_runner = ROOT_DIR / "tests" / "js" / "mobile_filter_dropdowns.test.js"
    manager_js = ROOT_DIR / "static" / "js" / "expenses_manager.js"
    res = subprocess.run(
        [node_bin, str(js_runner), str(manager_js)],
        capture_output=True,
        text=True,
        check=False,
    )
    assert res.returncode == 0, f"Mobile filter dropdown JS check failed:\nSTDOUT: {res.stdout}\nSTDERR: {res.stderr}"
