from datetime import date
from io import BytesIO
from pathlib import Path
import re
import sys

import pytest

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

import app as spendly_app
from database import db


def _register_and_login(client, name, email, password="password123"):
    reg = client.post(
        "/register",
        data={"name": name, "email": email, "password": password},
        follow_redirects=False,
    )
    assert reg.status_code == 302
    login = client.post(
        "/login",
        data={"email": email, "password": password},
        follow_redirects=False,
    )
    assert login.status_code == 302
    return login


@pytest.fixture()
def isolated_client(tmp_path, monkeypatch):
    db_file = tmp_path / "test_dashboard_arch.db"
    avatar_dir = tmp_path / "avatars"
    receipt_dir = tmp_path / "receipts"
    avatar_dir.mkdir(parents=True, exist_ok=True)
    receipt_dir.mkdir(parents=True, exist_ok=True)

    monkeypatch.setattr(db, "DB_PATH", str(db_file))
    monkeypatch.setattr(spendly_app, "AVATAR_UPLOAD_DIR", str(avatar_dir))
    monkeypatch.setattr(spendly_app, "RECEIPT_UPLOAD_DIR", str(receipt_dir))

    with spendly_app.app.app_context():
        db.init_db()
        db.seed_db()

    spendly_app.app.config["TESTING"] = True
    with spendly_app.app.test_client() as test_client:
        yield test_client, avatar_dir, receipt_dir


@pytest.mark.parametrize(
    "path",
    [
        "/dashboard",
        "/expenses",
        "/transactions",
        "/budgets",
        "/analytics",
        "/profile",
    ],
)
def test_protected_pages_require_authentication(isolated_client, path):
    """Unauthenticated visitors are redirected to /login from every financial and account route."""
    client, _, _ = isolated_client
    resp = client.get(path, follow_redirects=False)
    assert resp.status_code == 302
    assert resp.headers["Location"].endswith("/login")


def test_post_security_endpoints_require_authentication(isolated_client):
    """Password update and account deletion endpoints require an authenticated session."""
    client, _, _ = isolated_client
    for path in ["/api/profile/password", "/api/profile/delete", "/api/profile/account"]:
        resp = client.post(path, json={}, follow_redirects=False)
        assert resp.status_code == 302
        assert resp.headers["Location"].endswith("/login")


def test_dashboard_calculations_expense_only_overview_and_quick_actions(isolated_client):
    """Dashboard calculates Total Spending, Top Category, Average Expense, and Weekly/Monthly Trends without Income."""
    client, _, _ = isolated_client
    _register_and_login(client, "Rohan Kulkarni", "rohan.dash@spendly.com")

    today = date.today()
    today_iso = today.isoformat()
    month_key = today.strftime("%Y-%m")

    # Income entries are rejected by the expense-only API
    inc_res = client.post(
        "/api/expenses",
        json={
            "title": "Monthly Stipend",
            "amount": 25000,
            "category": "Income",
            "date": today_iso,
            "payment_method": "Net Banking",
            "description": "Internship stipend",
        },
    )
    assert inc_res.status_code == 400

    # Two Expenses (₹1,800 Food + ₹2,400 Shopping = ₹4,200; Average = ₹2,100.00)
    e1 = client.post(
        "/api/expenses",
        json={
            "title": "Team Lunch",
            "amount": 1800,
            "category": "Food & Dining",
            "date": today_iso,
            "description": "Cafe lunch",
        },
    )
    assert e1.status_code == 201
    assert "transaction_type" not in e1.get_json()["expense"]

    e2 = client.post(
        "/api/expenses",
        json={
            "title": "Running Sneakers",
            "amount": 2400,
            "category": "Shopping",
            "date": today_iso,
        },
    )
    assert e2.status_code == 201

    # Set an overall monthly budget of ₹3,000 so spent (₹4,200) triggers exceeded warning on /budgets
    b_res = client.post(
        "/api/budgets",
        json={"category": "__total__", "month": month_key, "amount_limit": 3000},
    )
    assert b_res.status_code == 201

    dash_resp = client.get("/dashboard")
    assert dash_resp.status_code == 200
    html = dash_resp.get_data(as_text=True)

    # Minimalist Apple Wallet expense-only homepage
    for token in [
        "Total Spending",
        "Spendly",
        "₹4,200.00",
        "Top Category",
        "Average Expense",
        "₹2,100.00",
        "Recent Expenses",
        'id="openAddExpenseBtn"',
        'href="/expenses"',
        "Team Lunch",
        "Running Sneakers",
        'id="viewAllTransactionsBtn"',
        'id="periodSelector"',
    ]:
        assert token in html

    for excluded in [
        "Total Balance",
        "Total Income",
        "Monthly Stipend",
        'id="openAddIncomeBtn"',
        'id="txTypeFilterBar"',
        'id="txModeSwitch"',
        "Remaining Monthly Budget",
        'id="budgetsSection"',
        'id="budgetOverallBanner"',
        'id="budgetExceededWarning"',
        'id="categoryDonutSvg"',
        'id="monthlyTrendSvg"',
        'id="txSearchInput"',
        'id="txFilterBar"',
    ]:
        assert excluded not in html

    # Verify Analytics owns monthlyTrendSvg and weeklyTrendSvg
    analytics_html = client.get("/analytics").get_data(as_text=True)
    assert 'id="monthlyTrendSvg"' in analytics_html
    assert 'id="weeklyTrendSvg"' in analytics_html

    # Verify Budgets route remains intact with exceeded warning
    budgets_resp = client.get("/budgets")
    assert budgets_resp.status_code == 200
    budgets_html = budgets_resp.get_data(as_text=True)
    assert 'id="budgetsSection"' in budgets_html
    warning_match = re.search(r'<div[^>]*id="budgetExceededWarning"[^>]*>', budgets_html)
    assert warning_match is not None
    assert "hidden" not in warning_match.group(0)

    # Verify legacy /transactions route redirects cleanly to /expenses
    legacy_redirect = client.get("/transactions", follow_redirects=False)
    assert legacy_redirect.status_code == 302
    assert legacy_redirect.headers["Location"].endswith("/expenses")

    # Verify overview payload includes expense summary, weekly timeline, and monthly spending timeline without income
    overview = client.get("/api/profile/overview").get_json()
    assert overview["summary"]["expense_count"] == 2
    assert overview["summary"]["total_spent"] == 4200.0
    assert overview["summary"]["avg_expense"] == 2100.0
    assert "total_income" not in overview["summary"]
    assert "balance" not in overview["summary"]
    assert overview["summary"]["budget_status"] == "exceeded"
    assert len(overview["monthly_timeline"]) >= 1
    assert overview["monthly_timeline"][-1]["expense_total"] == 4200.0
    assert "income_total" not in overview["monthly_timeline"][-1]
    assert len(overview["weekly_timeline"]) >= 1
    assert sum(w["expense_total"] for w in overview["weekly_timeline"]) == 4200.0

    # Verify /dashboard limits Recent Expenses to latest 5 rows while /expenses renders all 6 entries
    for extra_i in range(4):
        client.post(
            "/api/expenses",
            json={
                "title": f"Extra Coffee {extra_i}",
                "amount": 100 + extra_i,
                "category": "Food & Dining",
                "date": today_iso,
            },
        )
    capped_dash = client.get("/dashboard").get_data(as_text=True)
    assert len(re.findall(r'class="tx-row tx-row--native', capped_dash)) == 5
    full_tx = client.get("/expenses").get_data(as_text=True)
    assert len(re.findall(r'class="tx-row tx-row--native', full_tx)) == 6
    assert "tx-date-group" in full_tx


def test_navigation_active_states_and_top_right_avatar_dropdown(isolated_client):
    """Unified floating dock highlights active section and minimal top bar links cleanly to Profile."""
    client, _, _ = isolated_client
    _register_and_login(client, "Ananya Iyer", "ananya.nav@spendly.com")

    for route, dock_id in [
        ("/dashboard", "home"),
        ("/expenses", "expenses"),
        ("/analytics", "analytics"),
        ("/profile", "profile"),
    ]:
        html = client.get(route).get_data(as_text=True)
        assert f'href="{route}"' in html
        assert f'data-dock-id="{dock_id}"' in html
        assert 'data-dock-id="budgets"' not in html
        assert 'data-dock-id="transactions"' not in html
        assert 'class="top-utility-header"' in html
        assert 'id="topProfileShortcut"' in html
        assert 'id="navUserName"' in html
        assert 'id="openCommandPaletteBtn"' in html
        assert 'id="navAccountDropdown"' not in html
        assert 'id="navMobileDrawer"' not in html

    profile_html = client.get("/profile").get_data(as_text=True)
    assert 'id="profileLogoutBtn"' in profile_html
    assert "Logout" in profile_html


def test_profile_excludes_financial_dashboard_and_supports_password_change_and_account_deletion(isolated_client):
    """Profile holds only personal/account/security settings; password change and deletion work safely."""
    client, avatar_dir, receipt_dir = isolated_client
    _register_and_login(client, "Vikram Joshi", "vikram.sec@spendly.com", password="initialpass123")

    # Add an expense and verify it does NOT leak onto /profile
    exp = client.post(
        "/api/expenses",
        json={
            "title": "Secret Laptop Charger",
            "amount": 4999,
            "category": "Shopping",
            "date": date.today().isoformat(),
        },
    ).get_json()["expense"]

    png_header = b"\x89PNG\r\n\x1a\n" + b"\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15\xc4\x89\x00\x00\x00\nIDATx\x9cc\x00\x01\x00\x00\x05\x00\x01\r\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
    up = client.post(
        f"/api/expenses/{exp['id']}/receipt",
        data={"receipt": (BytesIO(png_header), "rec.png", "image/png")},
        content_type="multipart/form-data",
    )
    assert up.status_code == 200
    assert len(list(receipt_dir.iterdir())) == 1

    profile_html = client.get("/profile").get_data(as_text=True)
    assert "Vikram Joshi" in profile_html
    assert "vikram.sec@spendly.com" in profile_html
    assert "Personal Information" in profile_html
    assert "Account Security" in profile_html
    assert "Account Management" in profile_html
    assert 'id="changePasswordForm"' in profile_html
    assert 'id="openDeleteAccountBtn"' in profile_html
    assert "Secret Laptop Charger" not in profile_html
    assert "₹4,999.00" not in profile_html
    assert 'id="financialOverviewSection"' not in profile_html
    assert 'id="recentTransactionsSection"' not in profile_html
    assert 'id="budgetsSection"' not in profile_html

    # Password validation checks
    bad_cur = client.post(
        "/api/profile/password",
        json={
            "current_password": "wrongpassword",
            "new_password": "newstrongpass123",
            "confirm_password": "newstrongpass123",
        },
    )
    assert bad_cur.status_code == 400
    assert "incorrect" in bad_cur.get_json()["error"].lower()

    mismatch = client.post(
        "/api/profile/password",
        json={
            "current_password": "initialpass123",
            "new_password": "newstrongpass123",
            "confirm_password": "differentpass123",
        },
    )
    assert mismatch.status_code == 400

    short_pw = client.post(
        "/api/profile/password",
        json={
            "current_password": "initialpass123",
            "new_password": "short",
            "confirm_password": "short",
        },
    )
    assert short_pw.status_code == 400

    # Valid password update
    ok_pw = client.post(
        "/api/profile/password",
        json={
            "current_password": "initialpass123",
            "new_password": "newstrongpass123",
            "confirm_password": "newstrongpass123",
        },
    )
    assert ok_pw.status_code == 200

    # Re-login verifies old password fails and new password succeeds
    client.get("/logout")
    old_login = client.post(
        "/login",
        data={"email": "vikram.sec@spendly.com", "password": "initialpass123"},
        follow_redirects=False,
    )
    assert old_login.status_code == 200
    assert "Invalid email or password." in old_login.get_data(as_text=True)

    new_login = client.post(
        "/login",
        data={"email": "vikram.sec@spendly.com", "password": "newstrongpass123"},
        follow_redirects=False,
    )
    assert new_login.status_code == 302
    assert new_login.headers["Location"].endswith("/dashboard")

    # Wrong password rejected for account deletion
    wrong_del = client.post("/api/profile/delete", json={"password": "wrong"})
    assert wrong_del.status_code == 400
    assert db.get_user_by_email("vikram.sec@spendly.com") is not None

    # Correct password permanently deletes account, receipts, and clears session
    ok_del = client.post("/api/profile/delete", json={"password": "newstrongpass123"})
    assert ok_del.status_code == 200
    assert ok_del.get_json()["redirect"].endswith("/login")
    assert db.get_user_by_email("vikram.sec@spendly.com") is None
    assert len(list(receipt_dir.iterdir())) == 0
    with client.session_transaction() as sess:
        assert dict(sess) == {}


def test_dashboard_css_and_templates_follow_design_token_rules():
    """Modular CSS and dashboard templates contain no hardcoded hex colors or inline style attributes."""
    hex_pattern = re.compile(r"#[0-9a-fA-F]{3,8}\b")
    for css_name in ("profile.css", "dashboard.css", "landing.css"):
        css_text = (ROOT_DIR / "static" / "css" / css_name).read_text(encoding="utf-8")
        assert hex_pattern.findall(css_text) == []

    for tpl_name in ("profile.html", "dashboard.html", "expenses.html", "budgets.html", "analytics.html"):
        html_text = (ROOT_DIR / "templates" / tpl_name).read_text(encoding="utf-8")
        assert hex_pattern.findall(html_text) == []
        assert 'style="' not in html_text
        assert "style='" not in html_text

    style_css = (ROOT_DIR / "static" / "css" / "style.css").read_text(encoding="utf-8")
    landing_css = (ROOT_DIR / "static" / "css" / "landing.css").read_text(encoding="utf-8")
    profile_css = (ROOT_DIR / "static" / "css" / "profile.css").read_text(encoding="utf-8")
    dashboard_css = (ROOT_DIR / "static" / "css" / "dashboard.css").read_text(encoding="utf-8")

    # Verify cohesive Liquid Glass design tokens & shared sliding components across stylesheets
    for token in [
        "--glass-blur-regular",
        "--glass-tint",
        "--glass-highlight",
        "--glass-input-bg",
        ".liquid-slider",
        ".liquid-slider-pill",
        ".btn-danger-glass",
        ".fab-add-btn",
        "backdrop-filter",
        "prefers-reduced-motion",
    ]:
        assert token in style_css

    assert "var(--glass-tint-elevated)" in landing_css
    assert "var(--glass-tint-elevated)" in profile_css
    assert "var(--glass-bg-subtle)" in dashboard_css
    assert "backdrop-filter:" in dashboard_css
    period_html = (ROOT_DIR / "templates" / "partials" / "period_toolbar.html").read_text(encoding="utf-8")
    for period_key in (
        "all",
        "today",
        "yesterday",
        "this-week",
        "last-week",
        "this-month",
        "last-month",
        "this-year",
        "custom",
    ):
        assert f'data-period="{period_key}"' in period_html
    assert 'data-liquid-slider="period"' in period_html
    base_html = (ROOT_DIR / "templates" / "base.html").read_text(encoding="utf-8")
    profile_html = (ROOT_DIR / "templates" / "profile.html").read_text(encoding="utf-8")
    assert "liquid_controls.js" in base_html
    assert 'id="liquidDock"' in base_html
    assert 'data-liquid-slider="theme-inline"' in profile_html
    assert 'id="mobileFabAddExpense"' in (ROOT_DIR / "templates" / "partials" / "financial_modals.html").read_text(encoding="utf-8")
