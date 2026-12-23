from pathlib import Path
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
    assert 'id="liquidDockMiniOrb"' in html
    assert 'data-tabbar-minimize="onScrollDown"' in html
    assert "liquid_nav.js" in html

    for label in ["Home", "Sign in", "Join", "Terms", "Privacy"]:
        assert label in html

    assert f'data-dock-id="{expected_id}"' in html
    assert 'aria-current="page"' in html


def test_authenticated_pages_render_spendly_dashboard_dock_destinations(client):
    """Authenticated users see simplified Home, Expenses, Analytics, and Profile dock destinations."""
    client.post("/login", data={"email": "demo@spendly.com", "password": "demo123"})

    dash_html = client.get("/dashboard").get_data(as_text=True)
    assert 'data-dock-id="home"' in dash_html
    assert 'data-dock-id="expenses"' in dash_html
    assert 'data-dock-id="analytics"' in dash_html
    assert 'data-dock-id="budgets"' in dash_html
    assert 'data-dock-id="profile"' in dash_html
    assert 'data-dock-id="transactions"' not in dash_html
    assert 'href="/dashboard"' in dash_html
    assert 'href="/expenses"' in dash_html
    assert 'href="/analytics"' in dash_html
    assert 'href="/budgets"' in dash_html
    assert 'href="/profile"' in dash_html
    assert 'id="recentTransactionsSection"' in dash_html
    assert 'id="spendingCardSection"' in dash_html
    assert 'id="financialOverviewSection"' not in dash_html

    analytics_html = client.get("/analytics").get_data(as_text=True)
    assert 'id="spendingCardSection"' not in analytics_html
    assert 'id="categoryBreakdownSection"' in analytics_html
    assert 'id="monthlyRecapSection"' in analytics_html

    profile_html = client.get("/profile").get_data(as_text=True)
    assert 'id="profileHeaderSection"' in profile_html
    assert 'id="profileSecuritySection"' in profile_html


def test_liquid_glass_styles_and_physics_script_requirements():
    """CSS and JS implement backdrop blur, specular rims, pointer drag physics, and reduced motion."""
    style_css = (ROOT_DIR / "static" / "css" / "style.css").read_text(encoding="utf-8")
    liquid_js = (ROOT_DIR / "static" / "js" / "liquid_nav.js").read_text(encoding="utf-8")

    assert ".liquid-dock-shell" in style_css
    assert '.liquid-dock-shell[data-dock-count="5"]' in style_css
    assert "grid-auto-columns: minmax(0, 1fr)" in style_css
    assert "repeat(5, minmax(0, 1fr))" not in style_css
    assert ".liquid-droplet" in style_css
    assert ".liquid-droplet-lens" in style_css
    assert "backdrop-filter:" in style_css
    assert "mask-image:" in style_css
    assert ".liquid-dock-shell.is-minimized" in style_css
    assert ".liquid-dock-mini-orb" in style_css
    assert "--dock-icon-scale" in style_css
    assert "--dock-label-scale" in style_css
    assert "--ease-apple-spring" in style_css
    assert "width: 54px;" in style_css

    for token in [
        "pointerdown",
        "pointermove",
        "pointerup",
        "setPointerCapture",
        "rubberBand",
        "stepPhysics",
        "stepHoverPhysics",
        "is-hover-magnify",
        "is-minimized",
        "prefersReducedMotion",
        "SpendlyLiquidNav",
    ]:
        assert token in liquid_js


def test_liquid_dock_slide_and_hold_physics_never_oscillates_or_vanishes():
    """Verify sliding and holding the dock droplet tracks monotonically without oscillation or disappearing."""
    node_bin = shutil.which("node") or "/opt/homebrew/bin/node"
    assert Path(node_bin).exists(), "Node binary required for JS runtime physics test"

    liquid_js_path = (ROOT_DIR / "static" / "js" / "liquid_nav.js").as_posix()
    harness = f"""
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
        _set: set,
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

function makeNode(tag, opts = {{}}) {{
    const listeners = {{}};
    const attrs = Object.assign({{}}, opts.attrs || {{}});
    const el = {{
        tagName: tag.toUpperCase(),
        id: opts.id || "",
        classList: makeClassList(opts.classes || []),
        style: makeStyle(),
        children: [],
        dataset: {{}},
        clientWidth: opts.clientWidth || 0,
        clientHeight: opts.clientHeight || 0,
        offsetLeft: opts.offsetLeft || 0,
        offsetWidth: opts.offsetWidth || 0,
        setAttribute: (k, v) => {{ attrs[k] = String(v); }},
        getAttribute: (k) => (k in attrs ? attrs[k] : null),
        removeAttribute: (k) => {{ delete attrs[k]; }},
        appendChild: (c) => {{ c.parentNode = el; el.children.push(c); return c; }},
        querySelector: (sel) => {{
            if (sel.startsWith(".")) {{
                const cls = sel.slice(1);
                return el.children.find((c) => c.classList.contains(cls)) || null;
            }}
            return null;
        }},
        querySelectorAll: (sel) => {{
            if (sel.startsWith(".")) {{
                const cls = sel.slice(1);
                return el.children.filter((c) => c.classList.contains(cls));
            }}
            return [];
        }},
        closest: () => null,
        matches: () => false,
        focus: () => {{}},
        cloneNode: () => makeNode(tag, opts),
        getBoundingClientRect: () => opts.rect || {{ left: 0, top: 0, right: 400, bottom: 58, width: 400, height: 58 }},
        addEventListener: (ev, fn) => {{
            listeners[ev] = listeners[ev] || [];
            listeners[ev].push(fn);
        }},
        dispatchEvent: (ev) => {{
            (listeners[ev.type] || []).forEach((fn) => fn(ev));
        }},
        contains: (other) => el === other || el.children.includes(other),
        setPointerCapture: (id) => {{ el._capturedId = id; }},
        hasPointerCapture: (id) => el._capturedId === id,
        releasePointerCapture: (id) => {{ if (el._capturedId === id) el._capturedId = null; }},
        set innerHTML(_v) {{ el.children = []; }},
    }};
    return el;
}}

const dockItems = [0, 1, 2, 3, 4].map((i) => {{
    const item = makeNode("a", {{
        classes: i === 0 ? ["liquid-dock-item", "is-active"] : ["liquid-dock-item"],
        offsetLeft: i * 80,
        offsetWidth: 80,
        attrs: {{ "data-dock-path": i === 0 ? "/dashboard" : "/tab-" + i, "href": "/tab-" + i }},
    }});
    item.appendChild(makeNode("span", {{ classes: ["liquid-dock-icon"] }}));
    item.appendChild(makeNode("span", {{ classes: ["liquid-dock-label"] }}));
    return item;
}});

const itemsWrap = makeNode("div", {{ id: "liquidDockItems" }});
dockItems.forEach((it) => itemsWrap.appendChild(it));

const track = makeNode("div", {{
    id: "liquidDockTrack",
    clientWidth: 400,
    clientHeight: 58,
    rect: {{ left: 0, top: 100, right: 400, bottom: 158, width: 400, height: 58 }},
}});
const droplet = makeNode("div", {{ id: "liquidDroplet", classes: ["liquid-droplet"] }});
const lensStrip = makeNode("div", {{ id: "liquidDropletLensStrip" }});
const dock = makeNode("div", {{
    id: "liquidDock",
    classes: ["liquid-dock"],
    rect: {{ left: 0, top: 95, right: 410, bottom: 163, width: 410, height: 68 }},
}});
const shell = makeNode("div", {{ id: "liquidDockShell", classes: ["liquid-dock-shell"] }});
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
const docListeners = {{}};
const winListeners = {{}};

const sandbox = {{
    Math, Number, Array, Object, Boolean, String, Infinity,
    performance: {{ now: () => nowMs }},
    document: {{
        readyState: "complete",
        activeElement: null,
        documentElement: {{ scrollHeight: 1000 }},
        createElement: (tag) => makeNode(tag),
        getElementById: (id) => nodesById[id] || null,
        querySelector: () => null,
        addEventListener: (ev, fn) => {{ docListeners[ev] = docListeners[ev] || []; docListeners[ev].push(fn); }},
    }},
    window: {{
        location: {{ pathname: "/dashboard", hash: "", href: "/dashboard" }},
        history: {{ replaceState: () => {{}} }},
        scrollY: 0,
        innerHeight: 800,
        scrollTo: () => {{}},
        matchMedia: () => ({{ matches: false }}),
        requestAnimationFrame: (cb) => {{
            const id = nextRafId++;
            rafQueue.set(id, cb);
            return id;
        }},
        cancelAnimationFrame: (id) => rafQueue.delete(id),
        setTimeout: () => 1,
        clearTimeout: () => {{}},
        addEventListener: (ev, fn) => {{ winListeners[ev] = winListeners[ev] || []; winListeners[ev].push(fn); }},
    }},
}};
sandbox.window.window = sandbox.window;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync({liquid_js_path!r}, "utf-8"), sandbox);

function stepRaf(dtMs) {{
    nowMs += dtMs;
    const pending = Array.from(rafQueue.entries());
    rafQueue.clear();
    pending.forEach(([, cb]) => cb(nowMs));
}}

function readLeftPx() {{
    const m = /translate3d\\(([-0-9.]+)px/.exec(droplet.style.transform || "");
    assert(m, "Missing valid translate3d transform on droplet: " + droplet.style.transform);
    const val = parseFloat(m[1]);
    assert(Number.isFinite(val), "Droplet x became non-finite!");
    return val;
}}

assert(dock.classList.contains("has-droplet-ready"), "Droplet must start ready/visible");
// Slide from slot 0 center (x=40, droplet half=40 -> left=0) toward x=210 (center=210 -> left=170)
dock.dispatchEvent({{ type: "pointerdown", button: 0, pointerId: 1, clientX: 40, clientY: 129, pointerType: "touch" }});
dock.dispatchEvent({{ type: "pointermove", pointerId: 1, clientX: 210, clientY: 129, pointerType: "touch", buttons: 1 }});

// Simulate holding stationary across frame stalls (16ms, 32ms, 48ms): droplet leftX must approach 170 monotonically
const holdSamples = [];
[16, 32, 48, 16, 32, 16, 16, 16, 16, 16, 16, 16].forEach((dt) => {{
    stepRaf(dt);
    holdSamples.push(readLeftPx());
}});

for (let i = 1; i < holdSamples.length; i++) {{
    assert(holdSamples[i] >= holdSamples[i - 1] - 0.01, "Oscillation detected during hold: " + JSON.stringify(holdSamples));
    assert(holdSamples[i] <= 170.05, "Overshoot detected during hold: " + JSON.stringify(holdSamples));
}}
assert(Math.abs(holdSamples[holdSamples.length - 1] - 170) < 0.25, "Did not hold cleanly at target");
assert(dock.classList.contains("has-droplet-ready"), "Droplet disappeared during hold");
assert(rafQueue.size === 0, "Animation loop must settle idle during stationary hold");

// Release at x=210 -> slot 2 (center=200 -> target left=160)
dock.dispatchEvent({{ type: "pointerup", button: 0, pointerId: 1, clientX: 210, clientY: 129, pointerType: "touch" }});
for (let i = 0; i < 40; i++) {{
    if (rafQueue.size === 0) break;
    stepRaf(16);
}}
assert.strictEqual(rafQueue.size, 0, "Snap animation should settle idle cleanly");
assert(Math.abs(readLeftPx() - 160) < 0.2, "Droplet did not settle cleanly on target slot");
assert(dock.classList.contains("has-droplet-ready"), "Droplet vanished after release");

// 2. TabBarMinimizeObserver: downward scroll collapses dock without vanishing, iOS bounce is ignored, upward scroll or tap restores
sandbox.document.documentElement.scrollHeight = 1600;
function triggerScroll(y) {{
    sandbox.window.scrollY = y;
    (winListeners.scroll || []).forEach((fn) => fn());
}}
triggerScroll(60);
assert.strictEqual(sandbox.window.SpendlyLiquidNav.getState().isMinimized, false, "Should not minimize on shallow initial scroll");
triggerScroll(140);
assert.strictEqual(sandbox.window.SpendlyLiquidNav.getState().isMinimized, true, "Should minimize when scrolling down past threshold");
assert(shell.classList.contains("is-minimized"), "Shell must carry .is-minimized");

// Simulate negative iOS Safari elastic bounce (-20px) and bottom bounce (> maxScroll): must stay minimized without flicker
triggerScroll(-20);
assert.strictEqual(sandbox.window.SpendlyLiquidNav.getState().isMinimized, true, "Top rubber-band bounce must not flicker minimized state");
triggerScroll(920);
assert.strictEqual(sandbox.window.SpendlyLiquidNav.getState().isMinimized, true, "Bottom rubber-band bounce must not flicker minimized state");

// Upward scroll (> 10px delta) cleanly restores expanded bar
triggerScroll(140);
triggerScroll(118);
assert.strictEqual(sandbox.window.SpendlyLiquidNav.getState().isMinimized, false, "Upward scroll should restore full dock capsule");

// Manual API minimize + pointer tap on minimized capsule restores expanded bar without starting accidental drag
sandbox.window.SpendlyLiquidNav.setMinimized(true);
assert.strictEqual(sandbox.window.SpendlyLiquidNav.getState().isMinimized, true);
dock.dispatchEvent({{ type: "pointerdown", button: 0, pointerId: 9, clientX: 20, clientY: 129, pointerType: "touch" }});
assert.strictEqual(sandbox.window.SpendlyLiquidNav.getState().isMinimized, false, "Tapping minimized capsule must expand bar");
assert.strictEqual(sandbox.window.SpendlyLiquidNav.getState().isDragging, false, "Expand tap must not start accidental item drag");
"""
    res = subprocess.run([node_bin, "-e", harness], capture_output=True, text=True, check=False)
    assert res.returncode == 0, f"Node physics verification failed:\nSTDOUT: {res.stdout}\nSTDERR: {res.stderr}"


def test_liquid_dock_desktop_hover_magnification_and_mobile_guard():
    """Verify macOS Dock-style continuous spring magnification on desktop pointers, clean exit restoration, and mobile touch/minimize guards."""
    node_bin = shutil.which("node") or "/opt/homebrew/bin/node"
    assert Path(node_bin).exists(), "Node binary required for desktop dock magnification test"

    liquid_js_path = (ROOT_DIR / "static" / "js" / "liquid_nav.js").as_posix()
    harness = f"""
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
        appendChild: (c) => {{ c.parentNode = el; el.children.push(c); return c; }},
        querySelector: (sel) => sel.startsWith(".") ? (el.children.find((c) => c.classList.contains(sel.slice(1))) || null) : null,
        querySelectorAll: (sel) => sel.startsWith(".") ? el.children.filter((c) => c.classList.contains(sel.slice(1))) : [],
        closest: () => null,
        matches: () => false,
        focus: () => {{}},
        cloneNode: () => makeNode(tag, opts),
        getBoundingClientRect: () => opts.rect || {{ left: 0, top: 100, right: 400, bottom: 158, width: 400, height: 58 }},
        addEventListener: (ev, fn) => {{
            listeners[ev] = listeners[ev] || [];
            listeners[ev].push(fn);
        }},
        dispatchEvent: (ev) => {{
            (listeners[ev.type] || []).forEach((fn) => fn(ev));
        }},
    }};
    return el;
}}

const dockItems = [0, 1, 2, 3, 4].map((i) => {{
    const item = makeNode("a", {{
        classes: i === 0 ? ["liquid-dock-item", "is-active"] : ["liquid-dock-item"],
        offsetLeft: i * 80,
        offsetWidth: 80,
        attrs: {{ "data-dock-path": i === 0 ? "/dashboard" : "/tab-" + i, "href": "/tab-" + i }},
    }});
    item.appendChild(makeNode("span", {{ classes: ["liquid-dock-icon"] }}));
    item.appendChild(makeNode("span", {{ classes: ["liquid-dock-label"] }}));
    return item;
}});

const itemsWrap = makeNode("div", {{ id: "liquidDockItems" }});
dockItems.forEach((it) => itemsWrap.appendChild(it));

const track = makeNode("div", {{
    id: "liquidDockTrack",
    clientWidth: 400,
    clientHeight: 58,
    rect: {{ left: 0, top: 100, right: 400, bottom: 158, width: 400, height: 58 }},
}});
const droplet = makeNode("div", {{ id: "liquidDroplet", classes: ["liquid-droplet"] }});
const lensStrip = makeNode("div", {{ id: "liquidDropletLensStrip" }});
const dock = makeNode("div", {{
    id: "liquidDock",
    classes: ["liquid-dock"],
    clientWidth: 408,
    rect: {{ left: 0, top: 96, right: 408, bottom: 162, width: 408, height: 66 }},
}});
const shell = makeNode("div", {{ id: "liquidDockShell", classes: ["liquid-dock-shell"], clientWidth: 408 }});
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
let hoverFine = true;

const sandbox = {{
    Math, Number, Array, Object, Boolean, String, Infinity,
    performance: {{ now: () => nowMs }},
    document: {{
        readyState: "complete",
        activeElement: null,
        documentElement: {{ scrollHeight: 1000 }},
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
        scrollTo: () => {{}},
        matchMedia: (q) => ({{ matches: hoverFine && q.includes("pointer: fine") }}),
        requestAnimationFrame: (cb) => {{ const id = nextRafId++; rafQueue.set(id, cb); return id; }},
        cancelAnimationFrame: (id) => rafQueue.delete(id),
        setTimeout: () => 1,
        clearTimeout: () => {{}},
        addEventListener: () => {{}},
    }},
}};
sandbox.window.window = sandbox.window;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync({liquid_js_path!r}, "utf-8"), sandbox);

function stepRaf(dtMs) {{
    nowMs += dtMs;
    const pending = Array.from(rafQueue.entries());
    rafQueue.clear();
    pending.forEach(([, cb]) => cb(nowMs));
}}

// 1. Touch events must NOT trigger hover magnification even on hybrid devices
dock.dispatchEvent({{ type: "pointerenter", pointerType: "touch", clientX: 200, clientY: 129 }});
dock.dispatchEvent({{ type: "pointermove", pointerType: "touch", clientX: 200, clientY: 129 }});
for (let i = 0; i < 6; i++) stepRaf(16);
let hs = sandbox.window.SpendlyLiquidNav.getHoverState();
assert.strictEqual(hs.isMagnifying, false, "Touch pointer must not activate dock magnification");
assert.strictEqual(hs.items[2].iconScale, 1);

// 2. Desktop mouse hover centered on slot 2 (x = 200): peak at slot 2, smaller on 1 & 3, untouched at 0 & 4
dock.dispatchEvent({{ type: "pointerenter", pointerType: "mouse", clientX: 200, clientY: 129 }});
dock.dispatchEvent({{ type: "pointermove", pointerType: "mouse", clientX: 200, clientY: 129 }});
for (let i = 0; i < 50; i++) {{
    if (rafQueue.size === 0) break;
    stepRaf(16);
}}
hs = sandbox.window.SpendlyLiquidNav.getHoverState();
assert.strictEqual(hs.isMagnifying, true);
assert(hs.items[2].iconScale > 1.30, "Center hovered slot must enlarge smoothly: " + hs.items[2].iconScale);
assert(hs.items[2].labelScale > 1.05 && hs.items[2].labelScale < hs.items[2].iconScale, "Label enlarges proportionally less than icon");
assert(hs.items[1].iconScale > 1.08 && hs.items[1].iconScale < hs.items[2].iconScale, "Adjacent left slot should have partial magnification");
assert(hs.items[3].iconScale > 1.08 && hs.items[3].iconScale < hs.items[2].iconScale, "Adjacent right slot should have partial magnification");
assert.strictEqual(hs.items[0].iconScale, 1, "Farther item 0 should stay at 1.0");
assert.strictEqual(hs.items[4].iconScale, 1, "Farther item 4 should stay at 1.0");
assert(hs.items[1].shiftX < 0 && hs.items[3].shiftX > 0, "Adjacent neighbors should part subtly outward without overlapping");

// 3. Leaving the dock restores all items smoothly back to 1.0 and settles rAF idle
dock.dispatchEvent({{ type: "pointerleave", pointerType: "mouse", clientX: 200, clientY: 50 }});
for (let i = 0; i < 60; i++) {{
    if (rafQueue.size === 0) break;
    stepRaf(16);
}}
hs = sandbox.window.SpendlyLiquidNav.getHoverState();
assert.strictEqual(rafQueue.size, 0, "Hover loop must stop cleanly after exit restoration");
assert.strictEqual(hs.isMagnifying, false);
hs.items.forEach((it, idx) => {{
    assert.strictEqual(it.iconScale, 1, "Slot " + idx + " did not reset iconScale to 1");
    assert.strictEqual(it.labelScale, 1, "Slot " + idx + " did not reset labelScale to 1");
    assert.strictEqual(it.shiftX, 0, "Slot " + idx + " did not reset shiftX to 0");
}});

// 4. Minimizing dock immediately resets active hover magnification
dock.dispatchEvent({{ type: "pointermove", pointerType: "mouse", clientX: 120, clientY: 129 }});
for (let i = 0; i < 20; i++) stepRaf(16);
assert.strictEqual(sandbox.window.SpendlyLiquidNav.getHoverState().isMagnifying, true);
sandbox.window.SpendlyLiquidNav.setMinimized(true);
hs = sandbox.window.SpendlyLiquidNav.getHoverState();
assert.strictEqual(hs.isMagnifying, false, "Minimizing dock must immediately clear magnification");
assert.strictEqual(hs.items[1].iconScale, 1);
"""
    res = subprocess.run([node_bin, "-e", harness], capture_output=True, text=True, check=False)
    assert res.returncode == 0, f"Desktop dock magnification test failed:\nSTDOUT: {res.stdout}\nSTDERR: {res.stderr}"


def test_all_nine_time_periods_supported_by_backend_and_ui(client):
    """Dashboard and overview API support all nine time periods in canonical order."""
    from datetime import date, timedelta

    client.post("/login", data={"email": "demo@spendly.com", "password": "demo123"})

    dash_html = client.get("/dashboard").get_data(as_text=True)
    for label in (
        "All Time",
        "Today",
        "Yesterday",
        "This Week",
        "Last Week",
        "This Month",
        "Last Month",
        "This Year",
        "Custom Range",
    ):
        assert label in dash_html

    for period_key in (
        "all",
        "today",
        "yesterday",
        "this-week",
        "last-week",
        "this-month",
        "last-month",
        "this-year",
    ):
        resp = client.get(f"/api/profile/overview?period={period_key}")
        assert resp.status_code == 200
        payload = resp.get_json()
        assert payload["period"] == period_key
        assert isinstance(payload["summary"]["expense_count"], int)

    today_payload = client.get("/api/profile/overview?period=today").get_json()
    assert today_payload["start_date"] == today_payload["end_date"]

    yesterday = date.today() - timedelta(days=1)
    yesterday_payload = client.get("/api/profile/overview?period=yesterday").get_json()
    assert yesterday_payload["start_date"] == yesterday.isoformat()
    assert yesterday_payload["end_date"] == yesterday.isoformat()
    assert yesterday_payload["period_label"] == "Yesterday"

    ref_day = date.today()
    this_monday = ref_day - timedelta(days=ref_day.weekday())
    last_monday = this_monday - timedelta(days=7)
    last_sunday = last_monday + timedelta(days=6)
    last_week_payload = client.get("/api/profile/overview?period=last-week").get_json()
    assert last_week_payload["start_date"] == last_monday.isoformat()
    assert last_week_payload["end_date"] == last_sunday.isoformat()
    assert last_week_payload["period_label"] == "Last week"

    year_payload = client.get("/api/profile/overview?period=this-year").get_json()
    assert year_payload["start_date"].endswith("-01-01")
    assert year_payload["end_date"].endswith("-12-31")


def test_reusable_liquid_slider_drag_hold_release_and_scroll_lock():
    """Verify SpendlyLiquidSlider tracks drag & hold smoothly, preserves vertical scroll, and supports 2D category grids."""
    node_bin = shutil.which("node") or "/opt/homebrew/bin/node"
    assert Path(node_bin).exists(), "Node binary required for SpendlyLiquidSlider JS runtime test"

    controls_js_path = (ROOT_DIR / "static" / "js" / "liquid_controls.js").as_posix()
    harness = f"""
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
        id: opts.id || "",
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
        querySelector: (sel) => {{
            if (sel === ".liquid-slider-pill") return el.children.find((c) => c.classList.contains("liquid-slider-pill")) || null;
            return null;
        }},
        querySelectorAll: (sel) => {{
            if (sel.includes("liquid-slider-option") || sel.includes("period-pill") || sel.includes("expense-cat-pill")) {{
                return el.children.filter((c) => !c.classList.contains("liquid-slider-pill"));
            }}
            return [];
        }},
        closest: (sel) => (sel && sel.includes("option") && el.classList.contains("liquid-slider-option")) ? el : null,
        getBoundingClientRect: () => ({{
            left: opts.rectLeft || 0,
            top: opts.rectTop || 80,
            right: (opts.rectLeft || 0) + (el.clientWidth || 340),
            bottom: (opts.rectTop || 80) + (el.clientHeight || 38),
            width: el.clientWidth || 340,
            height: el.clientHeight || 38,
        }}),
        scrollTo: (arg) => {{
            if (arg && typeof arg.left === "number") el.scrollLeft = arg.left;
        }},
        addEventListener: (ev, fn) => {{
            listeners[ev] = listeners[ev] || [];
            listeners[ev].push(fn);
        }},
        dispatchEvent: (ev) => {{
            if (ev.preventDefault === undefined) ev.preventDefault = () => {{}};
            if (ev.stopPropagation === undefined) ev.stopPropagation = () => {{}};
            (listeners[ev.type] || []).forEach((fn) => fn(ev));
        }},
        setPointerCapture: (id) => {{ el._capturedId = id; }},
        hasPointerCapture: (id) => el._capturedId === id,
        releasePointerCapture: (id) => {{ if (el._capturedId === id) el._capturedId = null; }},
        click: () => {{
            el._clicks = (el._clicks || 0) + 1;
            el.dispatchEvent({{ type: "click", target: el }});
        }},
    }};
    return el;
}}

let nowMs = 2000;
let rafQueue = new Map();
let nextRafId = 1;

const periodBar = makeEl("div", {{
    id: "periodSelector",
    classes: ["period-segmented", "liquid-slider"],
    clientWidth: 340,
    clientHeight: 38,
    scrollWidth: 630,
    attrs: {{ "data-liquid-slider": "period", "data-slider-active-class": "is-active", "data-slider-axis": "x" }},
}});
const periodPill = makeEl("span", {{ id: "periodActivePill", classes: ["period-active-pill", "liquid-slider-pill"] }});
periodBar.appendChild(periodPill);

const periods = [
    ["all", 48], ["today", 48], ["yesterday", 52], ["this-week", 54], ["last-week", 52],
    ["this-month", 100], ["last-month", 100], ["this-year", 85], ["custom", 110]
];
let curX = 4;
const periodBtns = periods.map(([key, w], idx) => {{
    const btn = makeEl("button", {{
        classes: idx === 0 ? ["period-pill", "liquid-slider-option", "is-active"] : ["period-pill", "liquid-slider-option"],
        offsetLeft: curX,
        offsetTop: 4,
        offsetWidth: w,
        offsetHeight: 30,
        attrs: {{ "data-period": key, "aria-pressed": idx === 0 ? "true" : "false" }},
    }});
    curX += w + 2;
    periodBar.appendChild(btn);
    return btn;
}});

const sandbox = {{
    Math, Number, Array, Object, Boolean, String, Infinity, Set, WeakMap,
    performance: {{ now: () => nowMs }},
    document: {{
        readyState: "complete",
        createElement: (tag) => makeEl(tag),
        querySelectorAll: (sel) => sel === "[data-liquid-slider]" ? [periodBar] : [],
        addEventListener: () => {{}},
    }},
    window: {{
        matchMedia: () => ({{ matches: false }}),
        requestAnimationFrame: (cb) => {{ const id = nextRafId++; rafQueue.set(id, cb); return id; }},
        cancelAnimationFrame: (id) => rafQueue.delete(id),
        addEventListener: () => {{}},
    }},
}};
sandbox.window.window = sandbox.window;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync({controls_js_path!r}, "utf-8"), sandbox);

function stepRaf(dtMs) {{
    nowMs += dtMs;
    const pending = Array.from(rafQueue.entries());
    rafQueue.clear();
    pending.forEach(([, cb]) => cb(nowMs));
}}

function readPillX() {{
    const m = /translate3d\\(([-0-9.]+)px/.exec(periodPill.style.transform || "");
    assert(m, "Missing transform on pill: " + periodPill.style.transform);
    return parseFloat(m[1]);
}}

const ctrl = sandbox.window.SpendlyLiquidSlider.get(periodBar);
assert(ctrl, "Period slider controller should auto-initialize");
assert(ctrl.getState().isReady, "Pill should be visible initially");

// 1. Vertical swipe must NOT lock horizontal drag (preserves vertical page scroll)
periodBar.dispatchEvent({{ type: "pointerdown", button: 0, pointerId: 1, clientX: 45, clientY: 100, pointerType: "touch" }});
periodBar.dispatchEvent({{ type: "pointermove", pointerId: 1, clientX: 47, clientY: 120, pointerType: "touch", cancelable: true }});
assert.strictEqual(ctrl.getState().isDragging, false, "Vertical swipe must not trigger horizontal drag");
periodBar.dispatchEvent({{ type: "pointerup", button: 0, pointerId: 1, clientX: 47, clientY: 120, pointerType: "touch" }});

// 2. Horizontal slide from All Time (slot 0) to This Month (center ~ 320) & prolonged stationary hold
periodBar.dispatchEvent({{ type: "pointerdown", button: 0, pointerId: 2, clientX: 45, clientY: 98, pointerType: "mouse", buttons: 1 }});
periodBar.dispatchEvent({{ type: "pointermove", pointerId: 2, clientX: 318, clientY: 99, pointerType: "mouse", buttons: 1, cancelable: true }});
assert.strictEqual(ctrl.getState().isDragging, true, "Horizontal move must lock drag");

const holdX = [];
[16, 32, 48, 16, 32, 16, 16, 16, 16, 16, 16, 16, 16].forEach((dt) => {{
    stepRaf(dt);
    holdX.push(readPillX());
}});
for (let i = 1; i < holdX.length; i++) {{
    assert(holdX[i] >= holdX[i - 1] - 0.05, "Oscillation detected during period hold: " + JSON.stringify(holdX));
}}
assert(ctrl.getState().isReady, "Sliding pill disappeared while held");
assert.strictEqual(rafQueue.size, 0, "Stationary hold must stop rAF loop without jitter");

// Release onto This Month -> index 5 (offsetLeft = 4 + 48 + 2 + 48 + 2 + 52 + 2 + 54 + 2 + 52 + 2 = 268)
periodBar.dispatchEvent({{ type: "pointerup", button: 0, pointerId: 2, clientX: 318, clientY: 99, pointerType: "mouse" }});
for (let i = 0; i < 40; i++) {{
    if (rafQueue.size === 0) break;
    stepRaf(16);
}}
assert.strictEqual(rafQueue.size, 0, "Snap after release must settle idle");
assert(Math.abs(readPillX() - periodBtns[5].offsetLeft) < 0.25, "Pill must land accurately on This Month");
assert(periodBtns[5].classList.contains("is-active"), "This Month should become active");
assert.strictEqual(periodBtns[5].getAttribute("aria-pressed"), "true");
assert.strictEqual(periodBtns[5]._clicks, 1, "Release must trigger selection cleanly once");

// 3. Verify 2D multi-row Category Grid slider works smoothly
const catGrid = makeEl("div", {{
    id: "expenseCategoryGrid",
    classes: ["expense-category-grid", "liquid-slider"],
    clientWidth: 360,
    clientHeight: 90,
    attrs: {{ "data-liquid-slider": "expense-category", "data-slider-active-class": "is-selected", "data-slider-axis": "2d" }},
}});
const catPill = makeEl("span", {{ classes: ["liquid-slider-pill"] }});
catGrid.appendChild(catPill);
const catCoords = [[4, 4], [122, 4], [240, 4], [4, 46], [122, 46]];
const catBtns = catCoords.map(([lx, ty], i) => {{
    const b = makeEl("button", {{
        classes: i === 0 ? ["expense-cat-pill", "liquid-slider-option", "is-selected"] : ["expense-cat-pill", "liquid-slider-option"],
        offsetLeft: lx, offsetTop: ty, offsetWidth: 114, offsetHeight: 36,
    }});
    catGrid.appendChild(b);
    return b;
}});
const catCtrl = sandbox.window.SpendlyLiquidSlider.attach(catGrid, {{ axis: "2d", activeClass: "is-selected" }});
assert(catCtrl.getState().isReady, "2D grid pill ready");
catGrid.dispatchEvent({{ type: "pointerdown", button: 0, pointerId: 3, clientX: 40, clientY: 98, pointerType: "touch" }});
catGrid.dispatchEvent({{ type: "pointermove", pointerId: 3, clientX: 165, clientY: 140, pointerType: "touch", cancelable: true }});
for (let i = 0; i < 12; i++) stepRaf(16);
catGrid.dispatchEvent({{ type: "pointerup", button: 0, pointerId: 3, clientX: 165, clientY: 140, pointerType: "touch" }});
for (let i = 0; i < 40; i++) {{ if (rafQueue.size === 0) break; stepRaf(16); }}
assert(catBtns[4].classList.contains("is-selected"), "2D category drag should select bottom-middle category cell");

// 4. Wrapped axis:auto category chips must not hijack vertical touch scrolling, but still allow drag across rows
const wrapBar = makeEl("div", {{
    id: "txFilterBar",
    classes: ["tx-filter-bar", "liquid-slider"],
    clientWidth: 340,
    clientHeight: 82,
    attrs: {{ "data-liquid-slider": "tx-category", "data-slider-active-class": "is-active", "data-slider-axis": "auto" }},
}});
wrapBar.appendChild(makeEl("span", {{ classes: ["liquid-slider-pill"] }}));
const wrapCoords = [[4, 4, 100, 34], [110, 4, 100, 34], [220, 4, 100, 34], [4, 44, 100, 34], [110, 44, 100, 34]];
const wrapBtns = wrapCoords.map(([lx, ty, w, h], i) => {{
    const b = makeEl("button", {{
        classes: i === 0 ? ["tx-filter-chip", "liquid-slider-option", "is-active"] : ["tx-filter-chip", "liquid-slider-option"],
        offsetLeft: lx, offsetTop: ty, offsetWidth: w, offsetHeight: h,
        attrs: {{ "aria-pressed": i === 0 ? "true" : "false" }},
    }});
    wrapBar.appendChild(b);
    return b;
}});
const wrapCtrl = sandbox.window.SpendlyLiquidSlider.attach(wrapBar, {{
    optionSelector: ".liquid-slider-option",
    activeClass: "is-active",
    axis: "auto",
}});
assert(wrapCtrl.getState().isReady, "Wrapped category slider should initialize");
assert(wrapBar.classList.contains("is-multi-row"), "Wrapped category chips should enter multi-row mode");
wrapBar.dispatchEvent({{ type: "pointerdown", button: 0, pointerId: 4, clientX: 40, clientY: 100, pointerType: "touch" }});
wrapBar.dispatchEvent({{ type: "pointermove", pointerId: 4, clientX: 44, clientY: 128, pointerType: "touch", cancelable: true }});
assert.strictEqual(wrapCtrl.getState().isDragging, false, "Vertical touch swipe on active wrapped chip must not hijack page scroll");
wrapBar.dispatchEvent({{ type: "pointerup", button: 0, pointerId: 4, clientX: 44, clientY: 128, pointerType: "touch" }});
wrapBar.dispatchEvent({{ type: "pointerdown", button: 0, pointerId: 5, clientX: 40, clientY: 100, pointerType: "touch" }});
wrapBar.dispatchEvent({{ type: "pointermove", pointerId: 5, clientX: 160, clientY: 141, pointerType: "touch", cancelable: true }});
assert.strictEqual(wrapCtrl.getState().isDragging, true, "Horizontal touch drag across wrapped rows should still lock");
wrapBar.dispatchEvent({{ type: "pointerup", button: 0, pointerId: 5, clientX: 160, clientY: 141, pointerType: "touch" }});
assert(wrapBtns[4].classList.contains("is-active"), "Drag across rows should select the target category chip");
assert.strictEqual(wrapBtns[4]._clicks, 1, "Wrapped category drag should trigger selection once");
"""
    res = subprocess.run([node_bin, "-e", harness], capture_output=True, text=True, check=False)
    assert res.returncode == 0, f"SpendlyLiquidSlider test failed:\nSTDOUT: {res.stdout}\nSTDERR: {res.stderr}"


def test_desktop_dock_add_expense_button_and_active_route_separation(client):
    """Desktop Add Expense button renders outside the 4-item dock, shares mobile icon, and routes keep single active item."""
    import re

    for pub_path in ("/", "/login", "/register", "/terms", "/privacy"):
        pub_html = client.get(pub_path).get_data(as_text=True)
        assert 'id="desktopDockAddExpenseBtn"' not in pub_html

    client.post("/login", data={"email": "demo@spendly.com", "password": "demo123"})

    for route, expected_id in [
        ("/dashboard", "home"),
        ("/expenses", "expenses"),
        ("/analytics", "analytics"),
        ("/budgets", "budgets"),
        ("/profile", "profile"),
    ]:
        html = client.get(route).get_data(as_text=True)
        assert 'id="liquidDockStage"' in html
        assert f'data-active-dock-id="{expected_id}"' in html
        assert 'id="desktopDockAddExpenseBtn"' in html
        assert 'id="expenseFormModal"' in html

        # Add Expense button must sit outside #liquidDock / #liquidDockShell
        dock_close_idx = html.index("</nav>")
        add_btn_idx = html.index('id="desktopDockAddExpenseBtn"')
        assert add_btn_idx > dock_close_idx

        # Exactly 5 nav items and exactly 1 active item matching expected_id
        dock_section = html[html.index('id="liquidDockItems"') : dock_close_idx]
        assert len(re.findall(r'class="liquid-dock-item', dock_section)) == 5
        assert len(re.findall(r'class="liquid-dock-item is-active"', dock_section)) == 1
        assert len(re.findall(r'aria-current="page"', dock_section)) == 1
        active_match = re.search(
            r'class="liquid-dock-item is-active"[^>]*data-dock-id="([^"]+)"',
            dock_section,
        )
        assert active_match is not None and active_match.group(1) == expected_id

        # Desktop add button reuses the exact same '+' SVG paths as mobile FAB
        desktop_svg = re.search(
            r'id="desktopDockAddExpenseBtn"[^>]*>\s*(<svg[^>]*>.*?</svg>)',
            html,
            re.DOTALL,
        )
        assert desktop_svg is not None
        assert '<path d="M12 5v14"/><path d="M5 12h14"/>' in desktop_svg.group(1)

    # Non-dock authenticated page (/welcome) must not falsely highlight Home
    welcome_html = client.get("/welcome").get_data(as_text=True)
    assert 'data-active-dock-id=""' in welcome_html
    assert 'id="desktopDockAddExpenseBtn"' in welcome_html
    welcome_dock = welcome_html[welcome_html.index('id="liquidDockItems"') : welcome_html.index("</nav>")]
    assert "is-active" not in welcome_dock

    # CSS reserves the accent colour for the active/target slot on every pointer type
    style_css = (ROOT_DIR / "static" / "css" / "style.css").read_text(encoding="utf-8")
    assert ".desktop-dock-add-btn" in style_css
    assert ".liquid-dock-item:hover {\n        color: var(--theme-accent-text);" not in style_css
    assert ".liquid-dock-item:hover .dock-user-avatar-img" not in style_css
    assert "@media (min-width: 601px) {" in style_css
    assert ".liquid-dock.has-target-slot .liquid-dock-item.is-active:not(.is-target) {" in style_css


def test_liquid_dock_route_priority_and_pageshow_bfcache_restore():
    """Route resolution overrides stale active DOM classes and pageshow restores true route active state."""
    node_bin = shutil.which("node") or "/opt/homebrew/bin/node"
    assert Path(node_bin).exists(), "Node binary required for bfcache restoration JS test"

    liquid_js_path = (ROOT_DIR / "static" / "js" / "liquid_nav.js").as_posix()
    harness = f"""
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
        hasAttribute: (k) => k in attrs,
        removeAttribute: (k) => {{ delete attrs[k]; }},
        appendChild: (c) => {{ c.parentNode = el; el.children.push(c); return c; }},
        querySelector: (sel) => sel.startsWith(".") ? (el.children.find((c) => c.classList.contains(sel.slice(1))) || null) : null,
        querySelectorAll: (sel) => sel.startsWith(".") ? el.children.filter((c) => c.classList.contains(sel.slice(1))) : [],
        closest: () => null,
        matches: () => false,
        focus: () => {{}},
        cloneNode: () => makeNode(tag, opts),
        getBoundingClientRect: () => opts.rect || {{ left: 0, top: 0, right: 304, bottom: 46, width: 304, height: 46 }},
        addEventListener: (ev, fn) => {{ listeners[ev] = listeners[ev] || []; listeners[ev].push(fn); }},
        dispatchEvent: (ev) => {{ (listeners[ev.type] || []).forEach((fn) => fn(ev)); }},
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
// Intentionally put stale is-active on Home while page is /analytics
const dockItems = routes.map(([id, path], i) => {{
    const item = makeNode("a", {{
        classes: i === 0 ? ["liquid-dock-item", "is-active"] : ["liquid-dock-item"],
        offsetLeft: i * 76,
        offsetWidth: 76,
        attrs: {{ "data-dock-id": id, "data-dock-path": path, "href": path }},
    }});
    if (i === 0) item.setAttribute("aria-current", "page");
    item.appendChild(makeNode("span", {{ classes: ["liquid-dock-icon"] }}));
    item.appendChild(makeNode("span", {{ classes: ["liquid-dock-label"] }}));
    return item;
}});

const itemsWrap = makeNode("div", {{ id: "liquidDockItems" }});
dockItems.forEach((it) => itemsWrap.appendChild(it));
const track = makeNode("div", {{ id: "liquidDockTrack", clientWidth: 304, clientHeight: 46 }});
const droplet = makeNode("div", {{ id: "liquidDroplet", classes: ["liquid-droplet"] }});
const lensStrip = makeNode("div", {{ id: "liquidDropletLensStrip" }});
const dock = makeNode("div", {{ id: "liquidDock", classes: ["liquid-dock"], clientWidth: 312 }});
const shell = makeNode("div", {{
    id: "liquidDockShell",
    classes: ["liquid-dock-shell"],
    clientWidth: 312,
    attrs: {{ "data-active-dock-id": "analytics" }},
}});
const mainContent = makeNode("main", {{ classes: ["main-content"] }});
const nodesById = {{
    liquidDockShell: shell,
    liquidDock: dock,
    liquidDockTrack: track,
    liquidDockItems: itemsWrap,
    liquidDroplet: droplet,
    liquidDropletLensStrip: lensStrip,
}};

const winListeners = {{}};
const sandbox = {{
    Math, Number, Array, Object, Boolean, String, Infinity,
    performance: {{ now: () => 1000 }},
    document: {{
        readyState: "complete",
        activeElement: null,
        documentElement: {{ scrollHeight: 900 }},
        createElement: (tag) => makeNode(tag),
        getElementById: (id) => nodesById[id] || null,
        querySelector: (sel) => sel === ".main-content" ? mainContent : null,
        addEventListener: () => {{}},
    }},
    window: {{
        location: {{ pathname: "/analytics", hash: "", href: "/analytics" }},
        history: {{ replaceState: () => {{}} }},
        scrollY: 0,
        innerHeight: 800,
        scrollTo: () => {{}},
        matchMedia: () => ({{ matches: false }}),
        requestAnimationFrame: () => 1,
        cancelAnimationFrame: () => {{}},
        setTimeout: () => 1,
        clearTimeout: () => {{}},
        addEventListener: (ev, fn) => {{ winListeners[ev] = winListeners[ev] || []; winListeners[ev].push(fn); }},
    }},
}};
sandbox.window.window = sandbox.window;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync({liquid_js_path!r}, "utf-8"), sandbox);

// 1. Server active route must override stale Home is-active
assert.strictEqual(sandbox.window.SpendlyLiquidNav.getState().activeIndex, 2);
assert.strictEqual(dockItems[0].classList.contains("is-active"), false, "Stale Home is-active must be cleared on /analytics");
assert.strictEqual(dockItems[0].getAttribute("aria-current"), null);
assert.strictEqual(dockItems[2].classList.contains("is-active"), true);
assert.strictEqual(dockItems[2].getAttribute("aria-current"), "page");

// 2. Clicking Home temporarily shifts indicator during leave, then bfcache pageshow restores Analytics
sandbox.window.SpendlyLiquidNav.selectIndex(0);
assert.strictEqual(sandbox.window.SpendlyLiquidNav.getState().activeIndex, 0);
(winListeners.pageshow || []).forEach((fn) => fn({{ persisted: true }}));
assert.strictEqual(sandbox.window.SpendlyLiquidNav.getState().activeIndex, 2, "pageshow must restore Analytics active on /analytics");
assert.strictEqual(dockItems[0].classList.contains("is-active"), false);
assert.strictEqual(dockItems[2].classList.contains("is-active"), true);
assert.strictEqual(mainContent.classList.contains("is-leaving"), false);

// 3. Repeated desktop navigation must always leave exactly one active slot and one aria-current
[1, 2, 3, 0, 3, 1].forEach((idx) => {{
    sandbox.window.SpendlyLiquidNav.selectIndex(idx);
    const activeItems = dockItems.filter((el) => el.classList.contains("is-active"));
    assert.strictEqual(activeItems.length, 1, "Exactly one dock item may be active after selecting index " + idx);
    assert.strictEqual(activeItems[0], dockItems[idx], "Wrong dock item active after selecting index " + idx);
    const currentItems = dockItems.filter((el) => el.getAttribute("aria-current") === "page");
    assert.strictEqual(currentItems.length, 1, "Exactly one aria-current dock item allowed");
    dockItems.forEach((el, i) => {{
        if (i !== idx) assert.strictEqual(el.getAttribute("aria-current"), null);
    }});
}});
"""
    res = subprocess.run([node_bin, "-e", harness], capture_output=True, text=True, check=False)
    assert res.returncode == 0, f"Route/bfcache test failed:\nSTDOUT: {res.stdout}\nSTDERR: {res.stderr}"




def test_liquid_slider_multi_row_mouse_drag_and_tablet_width():
    """Wrapped mouse drag, stationary padding clicks, and 700px tablet slider mode all work reliably."""
    node_bin = shutil.which("node") or "/opt/homebrew/bin/node"
    if not Path(node_bin).exists():
        pytest.skip("Node.js binary not available")

    controls_js = (ROOT_DIR / "static" / "js" / "liquid_controls.js").as_posix()
    script = f"""
const fs = require("fs");
const vm = require("vm");
const assert = require("assert");

let nowMs = 1000;
const winListeners = {{}};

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

function makeEl(tag, opts = {{}}) {{
    const listeners = {{}};
    const attrs = Object.assign({{}}, opts.attrs || {{}});
    const el = {{
        tagName: (tag || "DIV").toUpperCase(),
        hidden: false,
        offsetLeft: opts.left || 0,
        offsetTop: opts.top || 0,
        offsetWidth: opts.width || 90,
        offsetHeight: opts.height || 34,
        clientWidth: opts.clientWidth || 320,
        clientHeight: opts.clientHeight || 88,
        clientLeft: 0,
        clientTop: 0,
        scrollWidth: opts.clientWidth || 320,
        scrollLeft: 0,
        scrollTop: 0,
        parentNode: null,
        children: [],
        firstChild: null,
        classList: makeClassList(opts.classes || []),
        style: {{
            props: {{}},
            setProperty(k, v) {{ this.props[k] = String(v); }},
            removeProperty(k) {{ delete this.props[k]; }},
        }},
        setAttribute(k, v) {{ attrs[k] = String(v); }},
        getAttribute(k) {{ return k in attrs ? attrs[k] : null; }},
        hasAttribute(k) {{ return k in attrs; }},
        insertBefore(child, ref) {{
            child.parentNode = el;
            el.children.unshift(child);
            el.firstChild = el.children[0];
            return child;
        }},
        appendChild(child) {{
            child.parentNode = el;
            el.children.push(child);
            el.firstChild = el.children[0];
            return child;
        }},
        contains(target) {{
            let cur = target;
            while (cur) {{
                if (cur === el) return true;
                cur = cur.parentNode;
            }}
            return false;
        }},
        querySelector(sel) {{
            return el.querySelectorAll(sel)[0] || null;
        }},
        querySelectorAll(sel) {{
            const cls = sel.split(".")[1] ? sel.split(".")[1].split("[")[0] : "";
            return el.children.filter((c) => !cls || c.classList.contains(cls));
        }},
        closest(sel) {{
            let cur = el;
            while (cur) {{
                if (sel === ".tx-filter-chip[data-filter-category]" && cur.classList && cur.classList.contains("tx-filter-chip")) {{
                    return cur;
                }}
                cur = cur.parentNode;
            }}
            return null;
        }},
        getBoundingClientRect() {{
            return {{
                left: el._rectLeft || 0,
                top: el._rectTop || 0,
                width: el.clientWidth || el.offsetWidth,
                height: el.clientHeight || el.offsetHeight,
            }};
        }},
        addEventListener(type, fn) {{
            if (!listeners[type]) listeners[type] = [];
            listeners[type].push(fn);
        }},
        dispatchEvent(ev) {{
            ev.target = ev.target || el;
            ev.preventDefault = ev.preventDefault || (() => {{}});
            ev.stopPropagation = ev.stopPropagation || (() => {{}});
            const list = listeners[ev.type] || [];
            list.forEach((fn) => fn(ev));
        }},
        click() {{
            el.dispatchEvent({{ type: "click", target: el }});
        }},
    }};
    return el;
}}

const container = makeEl("DIV", {{ clientWidth: 320, clientHeight: 88, classes: ["tx-filter-bar", "liquid-slider"] }});
const pill = makeEl("SPAN", {{ classes: ["liquid-slider-pill"], width: 96, height: 34 }});
container.appendChild(pill);

const chips = [
    ["all", 4, 4, 96],
    ["food", 106, 4, 96],
    ["transport", 208, 4, 96],
    ["entertainment", 4, 44, 110],
    ["shopping", 120, 44, 90],
    ["bills", 216, 44, 88],
].map(([key, left, top, width], idx) => {{
    const btn = makeEl("BUTTON", {{
        left,
        top,
        width,
        height: 34,
        classes: idx === 0 ? ["tx-filter-chip", "liquid-slider-option", "is-active"] : ["tx-filter-chip", "liquid-slider-option"],
        attrs: {{ "data-filter-category": key, "aria-pressed": idx === 0 ? "true" : "false" }},
    }});
    container.appendChild(btn);
    return btn;
}});

const selectedKeys = [];
chips.forEach((chip) => {{
    chip.addEventListener("click", () => {{
        selectedKeys.push(chip.getAttribute("data-filter-category"));
    }});
}});

const sandbox = {{
    console,
    Math,
    Number,
    String,
    Array,
    Boolean,
    Set,
    Map,
    performance: {{ now: () => nowMs }},
    window: {{
        innerWidth: 700,
        matchMedia: (q) => ({{ matches: q.includes("600px") ? false : false }}),
        requestAnimationFrame: (fn) => 1,
        cancelAnimationFrame: () => {{}},
        addEventListener: (type, fn) => {{
            if (!winListeners[type]) winListeners[type] = [];
            winListeners[type].push(fn);
        }},
        removeEventListener: (type, fn) => {{
            winListeners[type] = (winListeners[type] || []).filter((f) => f !== fn);
        }},
    }},
    document: {{
        readyState: "complete",
        querySelectorAll: () => [],
        createElement: (t) => makeEl(t),
        addEventListener: () => {{}},
    }},
    getComputedStyle: () => ({{ overflowX: "visible", overflowY: "visible" }}),
}};
sandbox.window.document = sandbox.document;
vm.runInNewContext(fs.readFileSync({controls_js!r}, "utf8"), sandbox);

const slider = sandbox.window.SpendlyLiquidSlider.attach(container, {{
    optionSelector: ".tx-filter-chip[data-filter-category]",
    activeClass: "is-active",
    axis: "auto",
}});

// 1. Diagonal/vertical mouse drag across row 1 -> row 2 selects Entertainment without aborting
container.dispatchEvent({{ type: "pointerdown", button: 0, pointerId: 1, pointerType: "mouse", clientX: 48, clientY: 20, target: chips[0] }});
winListeners.pointermove.forEach((fn) => fn({{ type: "pointermove", pointerId: 1, pointerType: "mouse", buttons: 1, clientX: 52, clientY: 60 }}));
assert(container.classList.contains("is-dragging"), "Vertical/diagonal mouse drag across rows should engage dragging");
winListeners.pointerup.forEach((fn) => fn({{ type: "pointerup", pointerId: 1, pointerType: "mouse", clientX: 52, clientY: 60 }}));
assert(!container.classList.contains("is-dragging"), "is-dragging should clear on mouseup");
assert.strictEqual(selectedKeys[selectedKeys.length - 1], "entertainment");

// 2. Trailing synthetic click after drag is swallowed once, while immediate real click on another chip works
nowMs += 40;
container.dispatchEvent({{ type: "click", target: chips[0] }});
assert.strictEqual(selectedKeys.length, 1, "Single synthetic post-drag click should be suppressed");
nowMs += 20;
chips[4].click();
assert.strictEqual(selectedKeys[selectedKeys.length - 1], "shopping", "Immediate second click should not be swallowed");

// 3. Stationary click directly on pill/container padding selects nearest chip
nowMs += 200;
container.dispatchEvent({{ type: "pointerdown", button: 0, pointerId: 2, pointerType: "mouse", clientX: 250, clientY: 20, target: container }});
winListeners.pointerup.forEach((fn) => fn({{ type: "pointerup", pointerId: 2, pointerType: "mouse", clientX: 250, clientY: 20, target: container }}));
assert.strictEqual(selectedKeys[selectedKeys.length - 1], "transport");
"""
    res = subprocess.run([node_bin, "-e", script], capture_output=True, text=True, check=False)
    assert res.returncode == 0, f"Liquid slider multi-row test failed:\nSTDOUT: {res.stdout}\nSTDERR: {res.stderr}"
