"""Regression tests for mobile-browser-only Spendly fixes.

Covers:
- single active blue dock item during touch press/drag/release and rapid navigation
- touch-compatible dock magnification that settles cleanly
- mobile-only dollar-bill default profile avatar while preserving uploaded avatars
- ultra-translucent mobile spending-card duration selector
"""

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
    test_db = tmp_path / "test_mobile_browser_fixes.db"
    monkeypatch.setattr(db, "DB_PATH", str(test_db))
    with app_module.app.app_context():
        db.init_db()
        db.seed_db()
    app_module.app.config["TESTING"] = True
    with app_module.app.test_client() as test_client:
        yield test_client


def test_mobile_dock_active_colour_and_touch_magnification_runtime():
    """Touch gestures keep exactly one blue dock item and magnify smoothly without stuck hover."""
    node_bin = shutil.which("node") or "/opt/homebrew/bin/node"
    if not Path(node_bin).exists():
        pytest.skip("Node.js binary not available")

    liquid_js_path = (ROOT_DIR / "static" / "js" / "liquid_nav.js").as_posix()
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
    }};
}}

function makeNode(tag, opts = {{}}) {{
    const listeners = {{}};
    const attrs = Object.assign({{}}, opts.attrs || {{}});
    const el = {{
        tagName: tag.toUpperCase(),
        id: opts.id || "",
        classList: makeClassList(opts.classes || []),
        style: makeStyle(),
        children: [],
        clientWidth: opts.clientWidth || 0,
        clientHeight: opts.clientHeight || 0,
        offsetLeft: opts.offsetLeft || 0,
        offsetWidth: opts.offsetWidth || 0,
        setAttribute: (k, v) => {{ attrs[k] = String(v); }},
        getAttribute: (k) => (k in attrs ? attrs[k] : null),
        removeAttribute: (k) => {{ delete attrs[k]; }},
        hasAttribute: (k) => k in attrs,
        appendChild: (c) => {{ c.parentNode = el; el.children.push(c); return c; }},
        querySelector: (sel) => sel.startsWith(".") ? (el.children.find((c) => c.classList.contains(sel.slice(1))) || null) : null,
        querySelectorAll: (sel) => sel.startsWith(".") ? el.children.filter((c) => c.classList.contains(sel.slice(1))) : [],
        closest: () => null,
        matches: () => false,
        focus: () => {{}},
        cloneNode: () => makeNode(tag, opts),
        getBoundingClientRect: () => opts.rect || {{ left: 0, top: 100, right: 304, bottom: 146, width: 304, height: 46 }},
        addEventListener: (ev, fn) => {{ listeners[ev] = listeners[ev] || []; listeners[ev].push(fn); }},
        dispatchEvent: (ev) => {{ (listeners[ev.type] || []).forEach((fn) => fn(ev)); }},
        contains: (other) => el === other || el.children.includes(other),
        setPointerCapture: () => {{}},
        hasPointerCapture: () => false,
        releasePointerCapture: () => {{}},
        set innerHTML(_v) {{ el.children = []; }},
    }};
    return el;
}}

const routes = [
    ["home", "/dashboard"],
    ["expenses", "/expenses"],
    ["analytics", "/analytics"],
    ["profile", "/profile"],
];
const dockItems = routes.map(([id, path], i) => {{
    const item = makeNode("a", {{
        classes: i === 0 ? ["liquid-dock-item", "is-active"] : ["liquid-dock-item"],
        offsetLeft: i * 76,
        offsetWidth: 76,
        attrs: {{ "data-dock-id": id, "data-dock-path": path, "href": path }},
    }});
    item.appendChild(makeNode("span", {{ classes: ["liquid-dock-icon"] }}));
    item.appendChild(makeNode("span", {{ classes: ["liquid-dock-label"] }}));
    return item;
}});
const itemsWrap = makeNode("div", {{ id: "liquidDockItems" }});
dockItems.forEach((it) => itemsWrap.appendChild(it));
const track = makeNode("div", {{
    id: "liquidDockTrack",
    clientWidth: 296,
    clientHeight: 46,
    rect: {{ left: 4, top: 104, right: 300, bottom: 146, width: 296, height: 46 }},
}});
const droplet = makeNode("div", {{ id: "liquidDroplet", classes: ["liquid-droplet"] }});
const lensStrip = makeNode("div", {{ id: "liquidDropletLensStrip" }});
const dock = makeNode("div", {{
    id: "liquidDock",
    classes: ["liquid-dock"],
    clientWidth: 304,
    rect: {{ left: 0, top: 100, right: 304, bottom: 146, width: 304, height: 54 }},
}});
const shell = makeNode("div", {{
    id: "liquidDockShell",
    classes: ["liquid-dock-shell"],
    clientWidth: 304,
    attrs: {{ "data-active-dock-id": "home" }},
}});
const nodesById = {{
    liquidDockShell: shell,
    liquidDock: dock,
    liquidDockTrack: track,
    liquidDockItems: itemsWrap,
    liquidDroplet: droplet,
    liquidDropletLensStrip: lensStrip,
}};

let nowMs = 1000;
let rafQueue = new Map();
let nextRafId = 1;
const winListeners = {{}};
const sandbox = {{
    Math, Number, Array, Object, Boolean, String, Infinity,
    performance: {{ now: () => nowMs }},
    document: {{
        readyState: "complete",
        activeElement: null,
        documentElement: {{ scrollHeight: 900 }},
        createElement: (tag) => makeNode(tag),
        getElementById: (id) => nodesById[id] || null,
        querySelector: () => null,
        addEventListener: () => {{}},
    }},
    window: {{
        location: {{ pathname: "/dashboard", hash: "", href: "/dashboard" }},
        history: {{ replaceState: () => {{}} }},
        scrollY: 0,
        innerHeight: 800,
        innerWidth: 390,
        scrollTo: () => {{}},
        matchMedia: (q) => ({{
            matches: q.includes("coarse") || q.includes("hover: none") || q.includes("max-width: 600px"),
        }}),
        requestAnimationFrame: (cb) => {{ const id = nextRafId++; rafQueue.set(id, cb); return id; }},
        cancelAnimationFrame: (id) => rafQueue.delete(id),
        setTimeout: () => 1,
        clearTimeout: () => {{}},
        addEventListener: (ev, fn) => {{ winListeners[ev] = winListeners[ev] || []; winListeners[ev].push(fn); }},
    }},
}};
sandbox.window.window = sandbox.window;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync({liquid_js_path!r}, "utf-8"), sandbox);

function stepRaf(dtMs = 16) {{
    nowMs += dtMs;
    const pending = Array.from(rafQueue.entries());
    rafQueue.clear();
    pending.forEach(([, cb]) => cb(nowMs));
}}

function settle(maxFrames = 120) {{
    for (let i = 0; i < maxFrames && rafQueue.size > 0; i += 1) stepRaf(16);
}}

function activeIndexes() {{
    return dockItems.map((it, idx) => it.classList.contains("is-active") ? idx : -1).filter((idx) => idx >= 0);
}}

function targetIndexes() {{
    return dockItems.map((it, idx) => it.classList.contains("is-target") ? idx : -1).filter((idx) => idx >= 0);
}}

function checkSingleActive(label) {{
    assert.strictEqual(activeIndexes().length, 1, label + ": expected exactly one active item");
    assert(targetIndexes().length <= 1, label + ": expected at most one target item");
    if (dock.classList.contains("has-target-slot")) {{
        assert.strictEqual(targetIndexes().length, 1, label + ": target slot must have one target");
    }}
}}

function touchDown(x, y, id = 1) {{
    dock.dispatchEvent({{ type: "pointerdown", button: 0, pointerId: id, pointerType: "touch", clientX: x, clientY: y }});
}}
function touchMove(x, y, id = 1) {{
    dock.dispatchEvent({{ type: "pointermove", pointerId: id, pointerType: "touch", clientX: x, clientY: y }});
}}
function touchUp(x, y, id = 1) {{
    dock.dispatchEvent({{ type: "pointerup", button: 0, pointerId: id, pointerType: "touch", clientX: x, clientY: y }});
}}

// Press Expenses: old active is suppressed by .has-target-slot while Expenses becomes the only target.
touchDown(118, 120);
checkSingleActive("touchdown");
assert.strictEqual(dock.classList.contains("has-target-slot"), true);
assert.strictEqual(dockItems[0].classList.contains("is-active"), true);
assert.strictEqual(dockItems[0].classList.contains("is-target"), false);
assert.strictEqual(dockItems[1].classList.contains("is-target"), true);

settle(24);
let hs = sandbox.window.SpendlyLiquidNav.getHoverState();
assert.strictEqual(hs.isMagnifying, true, "touch press should activate magnification");
assert(hs.items[1].iconScale > 1.20, "touched item should scale up smoothly");

// Drag toward Analytics, keeping a smooth clamped profile and a single target.
for (let x = 124; x <= 194; x += 10) {{
    touchMove(x, 121);
    for (let k = 0; k < 2; k += 1) stepRaf(16);
    checkSingleActive("drag x=" + x);
}}
hs = sandbox.window.SpendlyLiquidNav.getHoverState();
assert(hs.items[2].iconScale > 1.20, "dragged-over item should magnify");
assert(hs.items[0].iconScale < 1.02, "far item should not magnify");

// Release on Analytics: active classes hand off in the same frame and touch magnification settles back to 1.
touchUp(194, 121);
checkSingleActive("release analytics");
assert.strictEqual(activeIndexes()[0], 2);
assert.strictEqual(dock.classList.contains("has-target-slot"), false);
settle(140);
assert.strictEqual(sandbox.window.SpendlyLiquidNav.getHoverState().isMagnifying, false, "touch release must clear magnification");
sandbox.window.SpendlyLiquidNav.getHoverState().items.forEach((it) => {{
    assert.strictEqual(it.iconScale, 1, "item scale should return to 1 after touch release");
}});

// Rapid switching across every direction: Analytics -> Profile -> Home -> Expenses -> Analytics -> Profile.
const rapidSequence = [
    [270, 3, "/profile"],
    [42, 0, "/dashboard"],
    [118, 1, "/expenses"],
    [194, 2, "/analytics"],
    [270, 3, "/profile"],
];
for (const [x, expectedIdx, path] of rapidSequence) {{
    touchDown(x, 120, 10 + expectedIdx);
    stepRaf(16);
    touchUp(x, 120, 10 + expectedIdx);
    sandbox.window.location.pathname = path;
    assert.strictEqual(activeIndexes()[0], expectedIdx, "rapid tap should activate destination");
    checkSingleActive("rapid tap " + path);
    settle(8);
}}

// Repeated taps on the same active item keep exactly one active item and do not flicker targets.
const activeX = 42 + activeIndexes()[0] * 76;
for (let i = 0; i < 3; i += 1) {{
    touchDown(activeX, 120, 30 + i);
    stepRaf(16);
    checkSingleActive("repeated tap down");
    touchUp(activeX, 120, 30 + i);
    checkSingleActive("repeated tap up");
    assert.strictEqual(activeIndexes()[0], 3);
    settle(20);
}}

// Cancelled gesture restores previous active and clears all target / magnification state.
touchDown(42, 120, 50);
stepRaf(16);
assert.strictEqual(dock.classList.contains("has-target-slot"), true);
dock.dispatchEvent({{ type: "pointercancel", pointerId: 50, pointerType: "touch", clientX: 42, clientY: 120 }});
checkSingleActive("cancel");
assert.strictEqual(activeIndexes()[0], 3, "cancelled drag keeps previous active item");
assert.strictEqual(dock.classList.contains("has-target-slot"), false);
settle(140);
assert.strictEqual(dock.classList.contains("is-hover-magnify"), false);
"""
    res = subprocess.run([node_bin, "-e", script], capture_output=True, text=True, check=False)
    assert res.returncode == 0, f"Mobile dock runtime failed:\nSTDOUT: {res.stdout}\nSTDERR: {res.stderr}"


def test_mobile_fix_css_is_scoped_and_selector_guards_present():
    """Mobile CSS fixes stay inside mobile media guards and preserve desktop isolation guards."""
    style_css = (ROOT_DIR / "static" / "css" / "style.css").read_text(encoding="utf-8")
    profile_css = (ROOT_DIR / "static" / "css" / "profile.css").read_text(encoding="utf-8")
    dashboard_css = (ROOT_DIR / "static" / "css" / "dashboard.css").read_text(encoding="utf-8")

    # Active colour handoff only while a drag/touch target exists; desktop has no has-target-slot rule.
    active_guard = ".liquid-dock.has-target-slot .liquid-dock-item.is-active:not(.is-target)"
    assert active_guard in style_css
    mobile_style_start = style_css.index("Mobile Browser Only: Dock Active State")
    assert active_guard in style_css[mobile_style_start:]
    assert ".liquid-dock.has-target-slot .liquid-dock-item.is-active:not(.is-target)" not in style_css[:mobile_style_start]

    # Default banknote avatar is global across desktop and mobile, not hidden by a desktop-only rule.
    assert ".nav-user-avatar-default,\n.dock-default-avatar-dollar {\n    display: none;\n}" not in style_css
    assert ".nav-user-avatar-default {" in style_css[:mobile_style_start]
    assert ".nav-user-avatar-default svg" in style_css[:mobile_style_start]
    assert ".liquid-dock-icon .dock-default-avatar-dollar" in style_css[:mobile_style_start]
    assert ".liquid-dock-mini-icon .dock-default-avatar-dollar" in style_css[:mobile_style_start]
    assert ".profile-avatar-default {\n    display: none;\n}" not in profile_css
    assert ".edit-avatar-preview-default {\n    display: none;\n}" not in profile_css
    assert ".profile-avatar-default {" in profile_css
    assert ".edit-avatar-preview-default {" in profile_css
    assert "Mobile Browser Only: Default Dollar-Bill Profile Picture" not in profile_css

    # Mobile duration selector is ultra-translucent: no heavy solid dark overlays, local subtle blur tokens.
    assert "rgba(28, 28, 32, 0.52)" not in dashboard_css
    assert "rgba(38, 38, 44, 0.74)" not in dashboard_css
    assert "--glass-tint-elevated: rgba(255, 255, 255, 0.055);" in dashboard_css
    assert "--glass-blur-subtle: blur(2.5px) saturate(135%);" in dashboard_css
    assert "--glass-blur-elevated: blur(7px) saturate(145%);" in dashboard_css
    assert "background: rgba(255, 255, 255, 0.02);" in dashboard_css
    assert ".card-period-dropdown {\n    display: none;\n}" in dashboard_css
    assert "backdrop-filter" not in dashboard_css.split("@supports")[0]
    assert re.findall(r"#[0-9a-fA-F]{3,8}\b", dashboard_css) == []
    assert re.findall(r"#[0-9a-fA-F]{3,8}\b", profile_css) == []


def test_global_default_banknote_avatar_markup_and_uploaded_avatar_override(isolated_client):
    """Default profile picture shows the premium banknote illustration only when no avatar is uploaded."""
    isolated_client.post("/login", data={"email": "demo@spendly.com", "password": "demo123"})

    profile_html = isolated_client.get("/profile").get_data(as_text=True)
    dash_html = isolated_client.get("/dashboard").get_data(as_text=True)

    # Top nav + dock default layers exist globally and are marked as default state.
    assert "nav-user-avatar--default" in profile_html
    assert 'class="nav-user-avatar-default"' in profile_html
    assert 'id="dockProfileIcon"' in profile_html
    assert "dock-default-avatar-svg" not in profile_html
    assert "dock-default-avatar-dollar" in profile_html
    assert "spendly-default-avatar" in profile_html
    assert "banknote-avatar" in profile_html
    assert "banknote-paper" in profile_html
    assert "banknote-medallion" in profile_html
    assert "banknote-rupee" in profile_html
    assert 'id="spendlyDefaultAvatarTemplate"' in profile_html
    assert profile_html.count("default-dollar-bill") >= 4
    assert dash_html.count("default-dollar-bill") >= 2
    assert "spendly-default-avatar" in dash_html

    # Profile header avatar and edit-modal preview both have global default layers.
    header_default_tag = re.search(r'<span class="profile-avatar-default"[^>]*>', profile_html)
    assert header_default_tag is not None and "hidden" not in header_default_tag.group(0)
    preview_default_tag = re.search(r'<span class="edit-avatar-preview-default"[^>]*>', profile_html)
    assert preview_default_tag is not None and "hidden" not in preview_default_tag.group(0)

    # Uploaded avatar overrides every default layer in server-rendered markup.
    uploaded_filename = "avatar_1_" + ("a" * 32) + ".png"
    uploaded_url = "/avatars/" + uploaded_filename
    with app_module.app.app_context():
        user = db.get_user_by_email("demo@spendly.com")
        db.update_user_profile_picture(user["id"], uploaded_filename)
    uploaded_profile = isolated_client.get("/profile").get_data(as_text=True)
    uploaded_dash = isolated_client.get("/dashboard").get_data(as_text=True)
    assert "nav-user-avatar--default" not in uploaded_profile
    assert 'class="nav-user-avatar-default"' not in uploaded_profile
    assert "dock-default-avatar-dollar" not in uploaded_profile
    assert "dock-default-avatar-dollar" not in uploaded_dash
    assert f'src="{uploaded_url}"' in uploaded_profile
    assert f'src="{uploaded_url}"' in uploaded_dash
    uploaded_header_tag = re.search(r'<span class="profile-avatar-default"[^>]*>', uploaded_profile)
    assert uploaded_header_tag is not None and "hidden" in uploaded_header_tag.group(0)
    uploaded_preview_tag = re.search(r'<span class="edit-avatar-preview-default"[^>]*>', uploaded_profile)
    assert uploaded_preview_tag is not None and "hidden" in uploaded_preview_tag.group(0)

    # Profile editor script rebuilds the shared default banknote component after avatar removal.
    editor_js = (ROOT_DIR / "static" / "js" / "profile_editor.js").read_text(encoding="utf-8")
    for token in (
        "spendlyDefaultAvatarTemplate",
        "fallbackDefaultAvatarSvgMarkup",
        "defaultDollarBillSvgMarkup",
        "defaultDockDollarSvgMarkup",
        "spendly-default-avatar",
        "banknote-rupee",
        "nav-user-avatar--default",
        "nav-user-avatar-default",
        "previewDefault",
        "headerAvatarDefault",
    ):
        assert token in editor_js, f"profile_editor.js missing {token}"

    # The spending card template remains untouched by avatar changes and keeps all dropdown hooks.
    assert 'id="mobileCardPeriodDropdown"' in dash_html
