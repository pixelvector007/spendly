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
"""
    res = subprocess.run([node_bin, "-e", harness], capture_output=True, text=True, check=False)
    assert res.returncode == 0, f"Node physics verification failed:\nSTDOUT: {res.stdout}\nSTDERR: {res.stderr}"

