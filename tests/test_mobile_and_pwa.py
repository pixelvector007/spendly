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

    # Verify mobile slider touch-action overrides and 44px range styling
    assert ".liquid-slider .liquid-slider-option" in style_css
    assert ".liquid-slider.is-multi-row" in style_css
    assert ".crop-zoom-slider" in profile_css
    assert "::-webkit-slider-thumb" in profile_css
    assert "::-moz-range-thumb" in profile_css
    assert "--range-pct" in profile_css


def test_mobile_range_and_auto_multirow_slider_runtime(isolated_client):
    """Verify native range track-scrubbing and responsive auto-multirow liquid sliders via Node."""
    import shutil
    import subprocess

    modals_html = (ROOT_DIR / "templates" / "partials" / "financial_modals.html").read_text(encoding="utf-8")
    profile_html = (ROOT_DIR / "templates" / "profile.html").read_text(encoding="utf-8")
    assert 'data-liquid-slider="recurring-freq"' in modals_html
    assert 'data-slider-axis="auto"' in modals_html
    assert 'data-liquid-slider="theme-modal"' in profile_html

    node_bin = shutil.which("node") or "/opt/homebrew/bin/node"
    assert Path(node_bin).exists(), "Node binary required for mobile slider runtime verification"
    controls_js_path = (ROOT_DIR / "static" / "js" / "liquid_controls.js").as_posix()

    script = f"""
const fs = require("fs");
const vm = require("vm");
const assert = require("assert");

function makeClassList(initial = []) {{
    const set = new Set(initial);
    return {{
        add: (...cls) => cls.forEach((c) => set.add(c)),
        remove: (...cls) => cls.forEach((c) => set.delete(c)),
        toggle: (c, force) => {{
            if (force === undefined) {{
                if (set.has(c)) {{ set.delete(c); return false; }}
                set.add(c); return true;
            }}
            if (force) set.add(c); else set.delete(c);
            return Boolean(force);
        }},
        contains: (c) => set.has(c),
    }};
}}

function makeStyle() {{
    const props = {{}};
    return {{
        setProperty: (k, v) => {{ props[k] = String(v); }},
        getPropertyValue: (k) => props[k] || "",
        _props: props,
    }};
}}

function makeEl(tag, opts = {{}}) {{
    const listeners = {{}};
    const attrs = Object.assign({{}}, opts.attrs || {{}});
    const el = {{
        tagName: tag.toUpperCase(),
        min: opts.min || "0",
        max: opts.max || "100",
        step: opts.step || "1",
        value: opts.value || "0",
        disabled: false,
        hidden: false,
        classList: makeClassList(opts.classes || []),
        style: makeStyle(),
        children: [],
        offsetLeft: opts.offsetLeft || 0,
        offsetTop: opts.offsetTop || 0,
        offsetWidth: opts.offsetWidth || 0,
        offsetHeight: opts.offsetHeight || 0,
        clientWidth: opts.clientWidth || 0,
        clientHeight: opts.clientHeight || 0,
        clientLeft: 0,
        clientTop: 0,
        scrollWidth: opts.scrollWidth || opts.clientWidth || 0,
        scrollLeft: 0,
        scrollTop: 0,
        setAttribute: (k, v) => {{ attrs[k] = String(v); }},
        getAttribute: (k) => (k in attrs ? attrs[k] : null),
        hasAttribute: (k) => k in attrs,
        insertBefore: (n, ref) => {{
            n.parentNode = el;
            const idx = ref ? el.children.indexOf(ref) : -1;
            if (idx >= 0) el.children.splice(idx, 0, n); else el.children.unshift(n);
            return n;
        }},
        appendChild: (n) => {{ n.parentNode = el; el.children.push(n); return n; }},
        contains: (other) => el === other || el.children.includes(other),
        querySelector: (sel) => sel === ".liquid-slider-pill" ? (el.children.find((c) => c.classList.contains("liquid-slider-pill")) || null) : null,
        querySelectorAll: (sel) => el.children.filter((c) => !c.classList.contains("liquid-slider-pill")),
        closest: (sel) => null,
        getBoundingClientRect: () => ({{
            left: opts.rectLeft || 0,
            top: opts.rectTop || 50,
            right: (opts.rectLeft || 0) + (opts.rectWidth || el.clientWidth || 200),
            bottom: (opts.rectTop || 50) + (el.clientHeight || 44),
            width: opts.rectWidth || el.clientWidth || 200,
            height: el.clientHeight || 44,
        }}),
        addEventListener: (ev, fn) => {{ listeners[ev] = listeners[ev] || []; listeners[ev].push(fn); }},
        dispatchEvent: (ev) => {{
            if (ev.preventDefault === undefined) ev.preventDefault = () => {{}};
            if (ev.stopPropagation === undefined) ev.stopPropagation = () => {{}};
            (listeners[ev.type] || []).forEach((fn) => fn(ev));
        }},
        setPointerCapture: (id) => {{ el._cap = id; }},
        hasPointerCapture: (id) => el._cap === id,
        releasePointerCapture: (id) => {{ if (el._cap === id) el._cap = null; }},
        click: () => {{ el._clicks = (el._clicks || 0) + 1; }},
    }};
    return el;
}}

const winListeners = {{}};
const rangeEl = makeEl("input", {{ min: "1", max: "3", step: "0.02", value: "1", rectLeft: 20, rectWidth: 200 }});
const freqGrid = makeEl("div", {{
    classes: ["recurring-freq-grid", "liquid-slider"],
    clientWidth: 280,
    clientHeight: 96,
    attrs: {{ "data-liquid-slider": "recurring-freq", "data-slider-active-class": "is-selected", "data-slider-axis": "auto" }},
}});
freqGrid.appendChild(makeEl("span", {{ classes: ["liquid-slider-pill"] }}));
const freqCoords = [[3, 3], [142, 3], [3, 51], [142, 51]];
const freqBtns = freqCoords.map(([lx, ty], i) => {{
    const b = makeEl("button", {{
        classes: i === 2 ? ["expense-cat-pill", "liquid-slider-option", "is-selected"] : ["expense-cat-pill", "liquid-slider-option"],
        offsetLeft: lx, offsetTop: ty, offsetWidth: 134, offsetHeight: 44,
    }});
    freqGrid.appendChild(b);
    return b;
}});

let nowMs = 1000;
let rafMap = new Map();
let rafSeq = 1;
const sandbox = {{
    Math, Number, Array, Object, Boolean, String, Infinity, Set, WeakMap,
    Event: function(type, init) {{ return Object.assign({{ type }}, init || {{}}); }},
    performance: {{ now: () => nowMs }},
    document: {{
        readyState: "complete",
        createElement: (t) => makeEl(t),
        querySelectorAll: (sel) => {{
            if (sel === "[data-liquid-slider]") return [freqGrid];
            if (sel === 'input[type="range"]') return [rangeEl];
            return [];
        }},
        addEventListener: () => {{}},
    }},
    window: {{
        matchMedia: () => ({{ matches: false }}),
        requestAnimationFrame: (cb) => {{ const id = rafSeq++; rafMap.set(id, cb); return id; }},
        cancelAnimationFrame: (id) => rafMap.delete(id),
        addEventListener: (ev, fn) => {{ winListeners[ev] = winListeners[ev] || []; winListeners[ev].push(fn); }},
        removeEventListener: (ev, fn) => {{
            if (!winListeners[ev]) return;
            winListeners[ev] = winListeners[ev].filter((f) => f !== fn);
        }},
    }},
}};
sandbox.window.window = sandbox.window;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync({controls_js_path!r}, "utf-8"), sandbox);

// 1. Verify native range track tap + scrub (including touchmove scroll guard & out-of-bounds window release)
assert.strictEqual(rangeEl.style.getPropertyValue("--range-pct"), "0.00%");
let prevented = false;
rangeEl.dispatchEvent({{ type: "pointerdown", button: 0, pointerId: 10, clientX: 120, pointerType: "touch", cancelable: true }});
assert(rangeEl.classList.contains("is-scrubbing"));
assert.strictEqual(rangeEl.value, "2.00", "Track tap at center must jump directly to midpoint 2.00");
assert.strictEqual(rangeEl.style.getPropertyValue("--range-pct"), "50.00%");
rangeEl.dispatchEvent({{ type: "touchmove", cancelable: true, preventDefault: () => {{ prevented = true; }} }});
assert(prevented, "Active range scrub must prevent touchmove scrolling");
(winListeners.pointermove || []).slice().forEach((fn) => fn({{ type: "pointermove", pointerId: 10, clientX: 220, pointerType: "touch", cancelable: true, preventDefault: () => {{}} }}));
assert.strictEqual(rangeEl.value, "3.00", "Window pointermove must scrub smoothly to max");
assert.strictEqual(rangeEl.style.getPropertyValue("--range-pct"), "100.00%");
(winListeners.pointerup || []).slice().forEach((fn) => fn({{ type: "pointerup", pointerId: 10, clientX: 220, pointerType: "touch" }}));
assert(!rangeEl.classList.contains("is-scrubbing"));

// 2. Verify auto-axis 2x2 recurring grid detects multi-row on mobile and allows vertical/diagonal drag via window fallback
assert(freqGrid.classList.contains("is-multi-row"), "Wrapped 2x2 recurring grid must enable multi-row mode");
freqGrid.dispatchEvent({{ type: "pointerdown", button: 0, pointerId: 11, clientX: 70, clientY: 120, pointerType: "touch" }});
(winListeners.pointermove || []).slice().forEach((fn) => fn({{ type: "pointermove", pointerId: 11, clientX: 210, clientY: 70, pointerType: "touch", cancelable: true, preventDefault: () => {{}} }}));
(winListeners.pointerup || []).slice().forEach((fn) => fn({{ type: "pointerup", pointerId: 11, clientX: 210, clientY: 70, pointerType: "touch" }}));
assert(freqBtns[1].classList.contains("is-selected"), "Multi-row drag from bottom-left to top-right must select Weekly");
"""
    res = subprocess.run([node_bin, "-e", script], capture_output=True, text=True, check=False)
    assert res.returncode == 0, f"Mobile slider runtime check failed:\\nSTDOUT: {res.stdout}\\nSTDERR: {res.stderr}"


def test_landing_demo_video_modal_serves_mp4_and_bypasses_sw_range_cache(isolated_client):
    """Landing 'How Spendly works' modal embeds local MP4 tutorial with range support & SW bypass."""
    landing_html = isolated_client.get("/").get_data(as_text=True)
    assert 'id="howItWorksModal"' in landing_html
    assert 'id="howItWorksVideo"' in landing_html
    assert "<video" in landing_html
    assert "muted" in landing_html
    assert "playsinline" in landing_html
    assert "/static/video/spendly-demo.mp4" in landing_html
    assert "/static/video/spendly-demo-poster.png" in landing_html
    assert "dQw4w9WgXcQ" not in landing_html

    video_resp = isolated_client.get("/static/video/spendly-demo.mp4")
    assert video_resp.status_code == 200
    assert video_resp.mimetype == "video/mp4"
    video_bytes = video_resp.get_data()
    assert len(video_bytes) > 10000

    poster_resp = isolated_client.get("/static/video/spendly-demo-poster.png")
    assert poster_resp.status_code == 200
    assert poster_resp.mimetype == "image/png"
    assert len(poster_resp.get_data()) > 1000

    range_resp = isolated_client.get(
        "/static/video/spendly-demo.mp4",
        headers={"Range": "bytes=0-1023"},
    )
    assert range_resp.status_code == 206
    assert range_resp.headers.get("Content-Range", "").startswith("bytes 0-1023/")
    assert len(range_resp.get_data()) == 1024

    sw_js = (ROOT_DIR / "static" / "sw.js").read_text(encoding="utf-8")
    assert '"/static/video/"' in sw_js
    assert 'req.headers.has("range")' in sw_js

    landing_css = (ROOT_DIR / "static" / "css" / "landing.css").read_text(encoding="utf-8")
    assert ".video-modal-body video" in landing_css

