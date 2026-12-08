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
    test_db = tmp_path / "test_spendly_profile.db"
    monkeypatch.setattr(db, "DB_PATH", str(test_db))
    db.init_db()
    db.seed_db()
    app_module.app.config["TESTING"] = True
    with app_module.app.test_client() as test_client:
        yield test_client


def _insert_expense(user_id, amount, category, iso_date, description):
    """Insert an expense directly into the active test database for isolation tests."""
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


@pytest.mark.parametrize(
    "path",
    [
        "/profile",
        "/api/profile/transactions",
        "/api/profile/summary",
        "/api/profile/categories",
    ],
)
def test_profile_routes_require_authentication(client, path):
    """Unauthenticated requests to /profile and profile APIs redirect to /login."""
    resp = client.get(path, follow_redirects=False)
    assert resp.status_code == 302
    assert resp.headers["Location"].endswith("/login")


def test_dashboard_renders_demo_user_seeded_database_data(client):
    """Authenticated demo user sees Home Dashboard metrics, real seeded INR stats, and recent transactions."""
    client.post("/login", data={"email": "demo@spendly.com", "password": "demo123"})

    resp = client.get("/dashboard")
    html = resp.get_data(as_text=True)

    assert resp.status_code == 200
    assert "Demo User" in html
    assert 'id="topProfileShortcut"' in html
    assert "DU" in html
    assert "Total Balance" in html
    assert "Total Income" in html
    assert "Total Expenses" in html
    assert "Remaining Monthly Budget" not in html
    assert "₹7,069.00" in html
    assert "8 expenses" in html
    assert "Shopping" in html
    assert "Recent Transactions" in html
    assert "Weekly groceries" in html
    assert "Courier and stationery" in html
    assert "Casual shirt and essentials" in html
    assert "Weekend movie tickets" in html
    assert "Pharmacy and vitamins" in html
    assert "css/dashboard.css" in html

    # Profile page displays user's email and stays dedicated to personal info and settings
    profile_check = client.get("/profile").get_data(as_text=True)
    assert "demo@spendly.com" in profile_check

    analytics_html = client.get("/analytics").get_data(as_text=True)
    assert "Category Breakdown" in analytics_html
    assert "Monthly Spending Trends" in analytics_html

    budgets_html = client.get("/budgets").get_data(as_text=True)
    assert "Monthly Budgets" in budgets_html

    demo_user = db.get_user_by_email("demo@spendly.com")
    assert "password_hash" not in html
    assert demo_user["password_hash"] not in html

    # Profile page stays strictly dedicated to personal info and account settings
    profile_html = client.get("/profile").get_data(as_text=True)
    assert "Personal Information" in profile_html
    assert "Account Security" in profile_html
    assert "Account Management" in profile_html
    assert "Member since " in profile_html
    assert "Recent Transactions" not in profile_html


def test_dashboard_renders_empty_state_for_newly_registered_user(client):
    """A newly registered user with 0 expenses sees zeroed metrics and clean empty states on dashboard."""
    reg_resp = client.post(
        "/register",
        data={
            "name": "Nitish Singh",
            "email": "nitish@spendly.com",
            "password": "password123",
        },
        follow_redirects=False,
    )
    assert reg_resp.status_code == 302

    login_resp = client.post(
        "/login",
        data={"email": "nitish@spendly.com", "password": "password123"},
        follow_redirects=False,
    )
    assert login_resp.status_code == 302

    resp = client.get("/dashboard")
    html = resp.get_data(as_text=True)

    assert resp.status_code == 200
    assert "Nitish" in html
    assert 'id="topProfileShortcut"' in html
    assert "NS" in html
    assert "₹0.00" in html
    assert "0 expenses" in html
    assert "No transactions yet" in html

    profile_html = client.get("/profile").get_data(as_text=True)
    assert "nitish@spendly.com" in profile_html


def test_dashboard_and_apis_enforce_per_user_isolation(client):
    """Expenses belonging to User A are visible only to User A, never to Demo User."""
    client.post(
        "/register",
        data={"name": "Asha Rao", "email": "asha@spendly.com", "password": "password123"},
    )
    asha = db.get_user_by_email("asha@spendly.com")
    _insert_expense(asha["id"], 950.0, "Health", "2026-04-12", "Dental checkup")
    _insert_expense(asha["id"], 150.0, "Food", "2026-04-10", "Masala chai")

    client.post("/login", data={"email": "asha@spendly.com", "password": "password123"})
    asha_html = client.get("/dashboard").get_data(as_text=True)
    assert "₹1,100.00" in asha_html
    assert "2 expenses" in asha_html
    assert "Dental checkup" in asha_html
    assert "Weekly groceries" not in asha_html

    client.get("/logout")
    client.post("/login", data={"email": "demo@spendly.com", "password": "demo123"})
    demo_html = client.get("/dashboard").get_data(as_text=True)
    assert "₹7,069.00" in demo_html
    assert "Dental checkup" not in demo_html

    demo_tx = client.get("/api/profile/transactions?limit=20").get_json()
    assert demo_tx["count"] == 8
    assert all(item["description"] != "Dental checkup" for item in demo_tx["transactions"])


def test_profile_transactions_api_filters_sorts_and_limits(client):
    """GET /api/profile/transactions supports limit clamping, category filtering, and sorting."""
    client.post("/login", data={"email": "demo@spendly.com", "password": "demo123"})

    default_resp = client.get("/api/profile/transactions")
    assert default_resp.status_code == 200
    default_data = default_resp.get_json()
    assert default_data["count"] == 5
    assert default_data["transactions"][0]["description"] == "Weekly groceries"

    food_resp = client.get("/api/profile/transactions?category=food&sort=amount-asc")
    assert food_resp.status_code == 200
    food_data = food_resp.get_json()
    assert food_data["count"] == 2
    assert [item["amount"] for item in food_data["transactions"]] == [320.0, 780.0]

    desc_resp = client.get("/api/profile/transactions?limit=2&sort=amount-desc")
    assert desc_resp.status_code == 200
    desc_data = desc_resp.get_json()
    assert desc_data["count"] == 2
    assert [item["category"] for item in desc_data["transactions"]] == ["Shopping", "Bills"]

    invalid_sort_resp = client.get("/api/profile/transactions?limit=500&sort=DROP_TABLE")
    assert invalid_sort_resp.status_code == 200
    assert invalid_sort_resp.get_json()["count"] == 8


def test_profile_summary_api_returns_metrics_for_demo_and_empty_user(client):
    """GET /api/profile/summary returns accurate aggregate stats and handles 0 expenses."""
    client.post("/login", data={"email": "demo@spendly.com", "password": "demo123"})
    demo_summary = client.get("/api/profile/summary").get_json()
    assert demo_summary == {
        "expense_count": 8,
        "total_spent": 7069.0,
        "formatted_total_spent": "₹7,069.00",
        "income_count": 0,
        "total_income": 0.0,
        "formatted_total_income": "₹0.00",
        "balance": -7069.0,
        "formatted_balance": "-₹7,069.00",
        "is_balance_positive": False,
        "top_category_name": "Shopping",
        "top_category_amount": 2150.0,
        "formatted_top_category_amount": "₹2,150.00",
    }

    client.get("/logout")
    client.post(
        "/register",
        data={"name": "Empty User", "email": "empty@spendly.com", "password": "password123"},
    )
    client.post("/login", data={"email": "empty@spendly.com", "password": "password123"})
    empty_summary = client.get("/api/profile/summary").get_json()
    assert empty_summary == {
        "expense_count": 0,
        "total_spent": 0.0,
        "formatted_total_spent": "₹0.00",
        "income_count": 0,
        "total_income": 0.0,
        "formatted_total_income": "₹0.00",
        "balance": 0.0,
        "formatted_balance": "₹0.00",
        "is_balance_positive": True,
        "top_category_name": "No expenses yet",
        "top_category_amount": 0.0,
        "formatted_top_category_amount": "₹0.00",
    }


def test_profile_categories_api_returns_ordered_breakdown(client):
    """GET /api/profile/categories returns sorted category totals and percentages."""
    client.post("/login", data={"email": "demo@spendly.com", "password": "demo123"})
    resp = client.get("/api/profile/categories")
    assert resp.status_code == 200
    data = resp.get_json()

    assert data["total_spent"] == 7069.0
    assert data["formatted_total_spent"] == "₹7,069.00"
    assert len(data["categories"]) == 7
    assert data["categories"][0]["category"] == "Shopping"
    assert data["categories"][0]["total"] == 2150.0
    assert data["categories"][0]["formatted_total"] == "₹2,150.00"

    food_entry = next(item for item in data["categories"] if item["category"] == "Food")
    assert food_entry["count"] == 2
    assert food_entry["total"] == 1100.0


@pytest.mark.parametrize(
    "path",
    [
        "/profile",
        "/api/profile/transactions",
        "/api/profile/summary",
        "/api/profile/categories",
    ],
)
def test_profile_routes_clear_stale_session_user(client, path):
    """If session user_id no longer exists in DB, profile routes clear session and redirect."""
    with client.session_transaction() as sess:
        sess["user_id"] = 999999
        sess["user_name"] = "Ghost User"

    resp = client.get(path, follow_redirects=False)
    assert resp.status_code == 302
    assert resp.headers["Location"].endswith("/login")

    with client.session_transaction() as sess:
        assert dict(sess) == {}


def test_profile_css_and_template_enforce_design_rules():
    """profile.css has no hardcoded hex colors and profile.html has no hex colors or inline styles."""
    css_text = (ROOT_DIR / "static" / "css" / "profile.css").read_text(encoding="utf-8")
    html_text = (ROOT_DIR / "templates" / "profile.html").read_text(encoding="utf-8")

    hex_pattern = re.compile(r"#[0-9a-fA-F]{3,8}\b")
    assert hex_pattern.findall(css_text) == []
    assert hex_pattern.findall(html_text) == []
    assert 'style="' not in html_text
    assert "style='" not in html_text


@pytest.mark.parametrize("path", ["/login", "/register"])
def test_authenticated_user_redirects_to_dashboard_from_auth_routes(client, path):
    """Logged-in users visiting /login or /register are automatically redirected to /dashboard."""
    client.post("/login", data={"email": "demo@spendly.com", "password": "demo123"})

    resp = client.get(path, follow_redirects=False)
    assert resp.status_code == 302
    assert resp.headers["Location"].endswith("/dashboard")


def test_authenticated_user_root_redirects_to_dashboard_and_welcome_available(client):
    """Logged-in users visiting / land on Home Dashboard while /welcome remains accessible."""
    client.post("/login", data={"email": "demo@spendly.com", "password": "demo123"})

    root_redirect = client.get("/", follow_redirects=False)
    assert root_redirect.status_code == 302
    assert root_redirect.headers["Location"].endswith("/dashboard")

    dash_resp = client.get("/", follow_redirects=True)
    html = dash_resp.get_data(as_text=True)
    assert dash_resp.status_code == 200
    assert "Demo User" in html
    assert 'href="/profile"' in html
    assert 'id="liquidDock"' in html

    welcome_resp = client.get("/welcome")
    assert welcome_resp.status_code == 200
