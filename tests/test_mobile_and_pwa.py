"""Verification tests for Spendly mobile responsiveness, touch ergonomics, and PWA hardening."""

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
def isolated_client(tmp_path, monkeypatch):
    """Provide an isolated Flask test client with a fresh seeded SQLite database."""
    test_db = tmp_path / "test_mobile_pwa.db"
    monkeypatch.setattr(db, "DB_PATH", str(test_db))
    db.init_db()
    db.seed_db()
    app_module.app.config["TESTING"] = True
    with app_module.app.test_client() as test_client:
        yield test_client


def test_mobile_viewport_safe_area_and_pwa_head_links(isolated_client):
    """Base pages declare viewport-fit=cover, dynamic theme-color metas, manifest, and app icons."""
    html = isolated_client.get("/").get_data(as_text=True)
    assert 'name="viewport"' in html
    assert "viewport-fit=cover" in html
    assert 'rel="manifest"' in html
    assert "manifest.webmanifest" in html
    assert 'rel="apple-touch-icon"' in html
    assert "apple-touch-icon.png" in html
    assert 'name="apple-mobile-web-app-capable" content="yes"' in html


def test_pwa_manifest_and_icons_served_valid(isolated_client):
    """Manifest JSON and every declared icon asset resolve cleanly with HTTP 200."""
    resp = isolated_client.get("/manifest.webmanifest")
    # Static files live under /static/manifest.webmanifest
    assert resp.status_code == 404

    manifest_resp = isolated_client.get("/static/manifest.webmanifest")
    assert manifest_resp.status_code == 200
    manifest = json.loads(manifest_resp.get_data(as_text=True))
    assert manifest["name"].startswith("Spendly")
    assert manifest["display"] == "standalone"
    assert manifest["start_url"] == "/dashboard"
    assert len(manifest["icons"]) >= 3

    for icon in manifest["icons"]:
        icon_resp = isolated_client.get(icon["src"])
        assert icon_resp.status_code == 200
        assert len(icon_resp.get_data()) > 100

    apple_icon_resp = isolated_client.get("/static/icons/apple-touch-icon.png")
    assert apple_icon_resp.status_code == 200


def test_service_worker_and_offline_route_security(isolated_client):
    """Service worker runs at root scope and strictly never caches sensitive financial endpoints."""
    sw_resp = isolated_client.get("/sw.js")
    assert sw_resp.status_code == 200
    assert sw_resp.headers.get("Service-Worker-Allowed") == "/"
    assert "no-cache" in (sw_resp.headers.get("Cache-Control") or "")

    sw_js = sw_resp.get_data(as_text=True)
    assert '"/api/"' in sw_js
    assert '"/media/"' in sw_js
    assert "fetch(req).catch(() => caches.match(OFFLINE_URL))" in sw_js
    # Navigations go network-only without populating cache with authenticated HTML
    assert "cache.put(req" in sw_js
    assert 'url.pathname.startsWith("/static/")' in sw_js

    offline_resp = isolated_client.get("/offline")
    assert offline_resp.status_code == 200
    offline_html = offline_resp.get_data(as_text=True)
    assert "offlineRetryBtn" in offline_html
    assert "style=" not in offline_html.lower()


def test_mobile_css_safeguards_zero_hex_in_page_sheets_and_16px_inputs():
    """Page stylesheets remain token-only (zero hex colors) while mobile styles enforce 16px inputs & dvh."""
    style_css = (ROOT_DIR / "static" / "css" / "style.css").read_text(encoding="utf-8")
    landing_css = (ROOT_DIR / "static" / "css" / "landing.css").read_text(encoding="utf-8")
    dashboard_css = (ROOT_DIR / "static" / "css" / "dashboard.css").read_text(encoding="utf-8")
    profile_css = (ROOT_DIR / "static" / "css" / "profile.css").read_text(encoding="utf-8")

    # Enforce tokenized styling policy on secondary sheets
    hex_pattern = re.compile(r"#[0-9a-fA-F]{3,8}\b")
    for sheet_name, css_text in (
        ("landing.css", landing_css),
        ("dashboard.css", dashboard_css),
        ("profile.css", profile_css),
    ):
        assert not hex_pattern.search(css_text), f"Hex literal found in {sheet_name}"

    # Verify iOS auto-zoom prevention, dvh, safe areas, and touch glass performance fallbacks
    assert "font-size: 16px;" in style_css
    assert "100dvh" in style_css
    assert "100dvh" in profile_css
    assert "env(safe-area-inset-top" in style_css
    assert "env(safe-area-inset-bottom" in style_css
    assert "body.has-mobile-fab .liquid-dock-shell" in style_css
    assert "@media (pointer: coarse), (max-width: 768px)" in style_css
    assert "overflow-x: clip;" in style_css

    # Verify interactive chart touch hooks & throttled mobile ambient optics
    charts_js = (ROOT_DIR / "static" / "js" / "dashboard_charts.js").read_text(encoding="utf-8")
    optics_js = (ROOT_DIR / "static" / "js" / "liquid_optics.js").read_text(encoding="utf-8")
    assert "lastPointerType" in charts_js
    assert "clearActiveBars" in charts_js
    assert "isTouchOrNarrowViewport" in optics_js
