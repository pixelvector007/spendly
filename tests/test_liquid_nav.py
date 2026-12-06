from pathlib import Path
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
    test_db = tmp_path / "test_spendly_liquid_nav.db"
    monkeypatch.setattr(db, "DB_PATH", str(test_db))
    db.init_db()
    db.seed_db()
    app_module.app.config["TESTING"] = True
    with app_module.app.test_client() as test_client:
        yield test_client


@pytest.mark.parametrize(
    "path, expected_id",
    [
        ("/", "home"),
        ("/login", "login"),
        ("/register", "register"),
        ("/terms", "terms"),
        ("/privacy", "privacy"),
    ],
)
def test_public_pages_render_liquid_glass_dock_with_active_route(client, path, expected_id):
    """Public pages render the floating Liquid Glass dock with the current route active."""
    resp = client.get(path)
    html = resp.get_data(as_text=True)

    assert resp.status_code == 200
    assert 'id="liquidDockShell"' in html
    assert 'id="liquidDock"' in html
    assert 'id="liquidDroplet"' in html
    assert 'id="liquidDropletLensStrip"' in html
    assert "liquid_nav.js" in html

    for label in ["Home", "Sign in", "Join", "Terms", "Privacy"]:
        assert label in html

    assert f'data-dock-id="{expected_id}"' in html
    assert 'aria-current="page"' in html


def test_authenticated_pages_render_spendly_dashboard_dock_destinations(client):
    """Authenticated users see Home, Transactions, Budgets, Analytics, and Profile destinations."""
    client.post("/login", data={"email": "demo@spendly.com", "password": "demo123"})

    dash_html = client.get("/dashboard").get_data(as_text=True)
    assert 'data-dock-id="home"' in dash_html
    assert 'data-dock-id="transactions"' in dash_html
    assert 'data-dock-id="budgets"' in dash_html
    assert 'data-dock-id="analytics"' in dash_html
    assert 'data-dock-id="profile"' in dash_html
    assert 'href="/dashboard"' in dash_html
    assert 'href="/transactions"' in dash_html
    assert 'href="/budgets"' in dash_html
    assert 'href="/analytics"' in dash_html
    assert 'href="/profile"' in dash_html
    assert 'id="recentTransactionsSection"' in dash_html
    assert 'id="categoryBreakdownSection"' in dash_html

    analytics_html = client.get("/analytics").get_data(as_text=True)
    assert 'id="spendingCardSection"' in analytics_html
    assert 'id="monthlyRecapSection"' in analytics_html

    profile_html = client.get("/profile").get_data(as_text=True)
    assert 'id="profileHeaderSection"' in profile_html
    assert 'id="profileSecuritySection"' in profile_html


def test_liquid_glass_styles_and_physics_script_requirements():
    """CSS and JS implement backdrop blur, specular rims, pointer drag physics, and reduced motion."""
    style_css = (ROOT_DIR / "static" / "css" / "style.css").read_text(encoding="utf-8")
    liquid_js = (ROOT_DIR / "static" / "js" / "liquid_nav.js").read_text(encoding="utf-8")

    assert ".liquid-dock-shell" in style_css
    assert ".liquid-droplet" in style_css
    assert ".liquid-droplet-lens" in style_css
    assert "backdrop-filter:" in style_css
    assert "mask-image:" in style_css
    assert ".liquid-dock-shell.is-minimized" in style_css

    for token in [
        "pointerdown",
        "pointermove",
        "pointerup",
        "setPointerCapture",
        "rubberBand",
        "stepPhysics",
        "is-minimized",
        "prefersReducedMotion",
        "SpendlyLiquidNav",
    ]:
        assert token in liquid_js
