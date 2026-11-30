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


def test_profile_requires_authentication(client):
    """GET /profile redirects unauthenticated requests to /login."""
    resp = client.get("/profile", follow_redirects=False)
    assert resp.status_code == 302
    assert resp.headers["Location"].endswith("/login")


def test_profile_renders_demo_user_and_synthetic_data(client):
    """Authenticated user sees identity card, synthetic INR stats, and recent transactions."""
    client.post("/login", data={"email": "demo@spendly.com", "password": "demo123"})

    resp = client.get("/profile")
    html = resp.get_data(as_text=True)

    assert resp.status_code == 200
    assert "Demo User" in html
    assert "demo@spendly.com" in html
    assert "DU" in html
    assert "Member since " in html
    assert "₹3,800.00" in html
    assert ">8<" in html
    assert "Bills" in html
    assert "Recent Transactions" in html
    assert "Category Breakdown" in html
    assert "Apr 08, 2026" in html
    assert "Lunch with colleagues" in html
    assert "Miscellaneous" in html
    assert "New earphones" in html
    assert "Movie tickets" in html
    assert "Pharmacy — vitamins" in html
    assert "css/profile.css" in html

    demo_user = db.get_user_by_email("demo@spendly.com")
    assert "password_hash" not in html
    assert demo_user["password_hash"] not in html


def test_profile_renders_for_newly_registered_user(client):
    """A newly registered user sees their own identity details alongside synthetic transactions."""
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

    resp = client.get("/profile")
    html = resp.get_data(as_text=True)

    assert resp.status_code == 200
    assert "Nitish Singh" in html
    assert "nitish@spendly.com" in html
    assert "NS" in html
    assert "₹3,800.00" in html
    assert "Recent Transactions" in html


def test_profile_clears_stale_session_user(client):
    """If session user_id no longer exists in DB, /profile clears session and redirects."""
    with client.session_transaction() as sess:
        sess["user_id"] = 999999
        sess["user_name"] = "Ghost User"

    resp = client.get("/profile", follow_redirects=False)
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
def test_authenticated_user_redirects_to_profile_from_auth_routes(client, path):
    """Logged-in users visiting /login or /register are automatically redirected to /profile."""
    client.post("/login", data={"email": "demo@spendly.com", "password": "demo123"})

    resp = client.get(path, follow_redirects=False)
    assert resp.status_code == 302
    assert resp.headers["Location"].endswith("/profile")


def test_authenticated_user_can_visit_home_page(client):
    """Clicking the Spendly logo (/) renders the home page even when logged in."""
    client.post("/login", data={"email": "demo@spendly.com", "password": "demo123"})

    resp = client.get("/", follow_redirects=False)
    html = resp.get_data(as_text=True)

    assert resp.status_code == 200
    assert "Demo User" in html
    assert 'href="/profile"' in html
    assert "Log out" in html
