"""Tests for the iOS 26 Liquid Glass range slider optics, spring physics, and Spendly integration."""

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
    """Provide an isolated Flask test client."""
    test_db = tmp_path / "test_liquid_range.db"
    monkeypatch.setattr(db, "DB_PATH", str(test_db))
    db.init_db()
    db.seed_db()
    app_module.app.config["TESTING"] = True
    with app_module.app.test_client() as test_client:
        yield test_client


def test_dev_showcase_route_and_base_script_wiring(client):
    """Dev showcase renders high-contrast mesh stage and base includes liquid_range_slider.js."""
    base_html = (ROOT_DIR / "templates" / "base.html").read_text(encoding="utf-8")
    assert "liquid_range_slider.js" in base_html
    assert base_html.index("liquid_range_slider.js") < base_html.index("liquid_controls.js")

    assert "liquid_range_slider.css" in base_html

    range_css = (ROOT_DIR / "static" / "css" / "liquid_range_slider.css").read_text(encoding="utf-8")
    for snippet in (
        ".liquid-range-control",
        ".liquid-range-track",
        ".liquid-range-thumb.is-svg-optics",
        ".liquid-range-thumb.is-fallback-optics",
        "backdrop-filter: blur(4px) saturate(180%);",
        "conic-gradient(",
        "@media (prefers-reduced-motion: reduce)",
    ):
        assert snippet in range_css

    style_css = (ROOT_DIR / "static" / "css" / "style.css").read_text(encoding="utf-8")
    assert "conic-gradient(" not in style_css

    resp = client.get("/dev/liquid-slider")
    assert resp.status_code == 200
    html = resp.get_data(as_text=True)
    assert 'id="devPrimaryLiquidSlider"' in html
    assert 'data-refraction="1.0"' in html
    assert 'data-chromatic="1.0"' in html
    assert 'data-stiffness="380"' in html
    assert 'id="devRefractionSlider"' in html

    # Authenticated dashboard & budgets must embed the optical Liquid Glass amount & budget sliders cleanly
    client.post("/login", data={"email": "demo@spendly.com", "password": "demo123"})
    dash_html = client.get("/dashboard").get_data(as_text=True)
    budgets_html = client.get("/budgets").get_data(as_text=True)
    for page_html in (dash_html, budgets_html):
        assert 'id="expenseAmountSlider"' in page_html
        assert 'id="budgetLimitSlider"' in page_html
        assert 'id="expenseAmountSliderReadout"' in page_html
        assert 'id="budgetLimitSliderReadout"' in page_html

    # Verify segmented .liquid-slider-pill optical CSS classes remain wired
    assert ".liquid-slider-pill.is-svg-pill-optics" in range_css
    assert ".liquid-slider-pill.is-fallback-pill-optics" in range_css


def test_liquid_range_slider_optics_math_spring_and_fallbacks_in_node():
    """Verify SDF displacement vectors, 3-pass R/G/B SVG filter, spring velocity stretch, & UA fallback."""
    node_bin = shutil.which("node") or "/opt/homebrew/bin/node"
    assert Path(node_bin).exists(), "Node binary required for optical range slider JS tests"

    range_js = ROOT_DIR / "static" / "js" / "liquid_range_slider.js"
    script = f"""
const fs = require("fs");
const vm = require("vm");
const assert = require("assert");

let capturedSdfPixels = null;
const createdSvgs = [];
let nowMs = 1000;
const rafQueue = new Map();
let rafSeq = 1;
const winListeners = {{}};

function makeEl(tag, ns) {{
    const listeners = {{}};
    const attrs = {{}};
    const styleProps = new Map();
    const classSet = new Set();
    const el = {{
        tagName: tag.toUpperCase(),
        namespaceURI: ns || "http://www.w3.org/1999/xhtml",
        type: "",
        min: "0",
        max: "100",
        step: "1",
        value: "50",
        disabled: false,
        children: [],
        parentNode: null,
        isConnected: true,
        offsetWidth: tag === "div" ? 260 : 54,
        offsetHeight: 32,
        innerHTML: "",
        attributes: attrs,
        classList: {{
            add: (...c) => c.forEach((n) => classSet.add(n)),
            remove: (...c) => c.forEach((n) => classSet.delete(n)),
            toggle: (n, f) => {{
                const on = f === undefined ? !classSet.has(n) : Boolean(f);
                if (on) classSet.add(n); else classSet.delete(n);
                return on;
            }},
            contains: (n) => classSet.has(n),
        }},
        style: {{
            cssText: "",
            width: "",
            transform: "",
            setProperty: (k, v) => styleProps.set(k, v),
            getPropertyValue: (k) => styleProps.get(k) || "",
            removeProperty: (k) => styleProps.delete(k),
        }},
        setAttribute: (k, v) => {{
            attrs[k] = String(v);
            if (k === "id") el.id = String(v);
        }},
        getAttribute: (k) => Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null,
        hasAttribute: (k) => Object.prototype.hasOwnProperty.call(attrs, k),
        appendChild: (c) => {{ c.parentNode = el; el.children.push(c); return c; }},
        removeChild: (c) => {{ el.children = el.children.filter((x) => x !== c); return c; }},
        remove: () => {{}},
        insertBefore: (n, ref) => {{ n.parentNode = el; el.children.push(n); return n; }},
        querySelector: (sel) => {{
            if (sel === "defs") return el.children.find((c) => c.tagName === "DEFS") || null;
            return null;
        }},
        getBoundingClientRect: () => ({{ left: 100, top: 200, width: 260, height: 48, right: 360, bottom: 248 }}),
        addEventListener: (ev, fn) => {{ listeners[ev] = listeners[ev] || []; listeners[ev].push(fn); }},
        removeEventListener: (ev, fn) => {{ if (listeners[ev]) listeners[ev] = listeners[ev].filter((f) => f !== fn); }},
        dispatchEvent: (ev) => {{ el._dispatched = el._dispatched || []; el._dispatched.push(ev.type); (listeners[ev.type] || []).slice().forEach((fn) => fn(ev)); return true; }},
        focus: () => {{}},
        setPointerCapture: () => {{}},
        releasePointerCapture: () => {{}},
        hasPointerCapture: () => false,
        getContext: (kind) => {{
            if (tag.toLowerCase() !== "canvas" || kind !== "2d") return null;
            return {{
                createImageData: (w, h) => ({{ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }}),
                putImageData: (img) => {{ capturedSdfPixels = img; }},
            }};
        }},
        toDataURL: () => "data:image/png;base64,MOCKSDF",
    }};
    if (tag.toLowerCase() === "svg") createdSvgs.push(el);
    return el;
}}

function runInUa(ua, chromeObj, computedFilterStr) {{
    capturedSdfPixels = null;
    createdSvgs.length = 0;
    const host = makeEl("div");
    host.offsetWidth = 260;
    const byId = {{}};
    const doc = {{
        readyState: "complete",
        documentElement: makeEl("html"),
        body: makeEl("body"),
        createElement: (t) => makeEl(t),
        createElementNS: (ns, t) => {{
            const n = makeEl(t, ns);
            const origSet = n.setAttribute;
            n.setAttribute = (k, v) => {{
                origSet(k, v);
                if (k === "id") byId[v] = n;
            }};
            return n;
        }},
        getElementById: (id) => byId[id] || null,
        querySelector: () => null,
        querySelectorAll: () => [],
        addEventListener: () => {{}},
    }};
    doc.body.appendChild(host);
    const sandbox = {{
        Math, Number, Array, Object, Boolean, String, Map, Set, WeakMap,
        Event: function(type, init) {{ return Object.assign({{ type }}, init || {{}}); }},
        performance: {{ now: () => nowMs }},
        navigator: {{ userAgent: ua }},
        CSS: {{ supports: () => true }},
        SVGFEImageElement: function() {{}},
        SVGFEDisplacementMapElement: function() {{}},
        SVGFEColorMatrixElement: function() {{}},
        ResizeObserver: function() {{ return {{ observe: () => {{}}, disconnect: () => {{}} }}; }},
        document: doc,
        window: {{
            chrome: chromeObj,
            navigator: {{ userAgent: ua }},
            CSS: {{ supports: () => true }},
            SVGFEImageElement: function() {{}},
            SVGFEDisplacementMapElement: function() {{}},
            SVGFEColorMatrixElement: function() {{}},
            getComputedStyle: () => ({{ backdropFilter: computedFilterStr }}),
            matchMedia: () => ({{ matches: false }}),
            requestAnimationFrame: (cb) => {{ const id = rafSeq++; rafQueue.set(id, cb); return id; }},
            cancelAnimationFrame: (id) => rafQueue.delete(id),
            addEventListener: (ev, fn) => {{ winListeners[ev] = winListeners[ev] || []; winListeners[ev].push(fn); }},
            removeEventListener: (ev, fn) => {{ if (winListeners[ev]) winListeners[ev] = winListeners[ev].filter((f) => f !== fn); }},
        }},
    }};
    sandbox.window.window = sandbox.window;
    sandbox.window.CSS = sandbox.CSS;
    sandbox.requestAnimationFrame = sandbox.window.requestAnimationFrame;
    sandbox.cancelAnimationFrame = sandbox.window.cancelAnimationFrame;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync({str(range_js)!r}, "utf-8"), sandbox);
    return {{ sandbox, host, doc }};
}}

// 1. Desktop Chromium -> Advanced SVG SDF Mode + 3-channel RGB separation + spring physics
const chromeEnv = runInUa(
    "Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/134.0.0.0 Safari/537.36",
    {{}},
    'url("#liquid-glass-filter-probe") blur(1px)'
);
const changes = [];
const ctrl = chromeEnv.sandbox.window.SpendlyLiquidRangeSlider.create(chromeEnv.host, {{
    min: 0,
    max: 100,
    value: 25,
    refractionStrength: 1.3,
    chromaticAberration: 1.2,
    springStiffness: 400,
    onChange: (val) => changes.push(val),
}});
assert.strictEqual(ctrl.getMode(), "advanced", "Desktop Chromium must activate SVG optical refraction mode");
assert(capturedSdfPixels && capturedSdfPixels.width >= 100, "Must generate offscreen SDF pixel map");

// Verify center pixel (width/2, height/2) has neutral R=128, G=128 displacement, while bevel pixel shifts from 128
const cx = Math.floor(capturedSdfPixels.width / 2);
const cy = Math.floor(capturedSdfPixels.height / 2);
const centerIdx = (cy * capturedSdfPixels.width + cx) * 4;
assert.strictEqual(capturedSdfPixels.data[centerIdx], 128, "Center R displacement must be neutral 128");
assert.strictEqual(capturedSdfPixels.data[centerIdx + 1], 128, "Center G displacement must be neutral 128");
const leftBevelIdx = (cy * capturedSdfPixels.width + 2) * 4;
assert(capturedSdfPixels.data[leftBevelIdx] > 150, "Left outer curved bevel must shift R > 128 inward for convex lens pull");

// Verify SVG filter structure: feImage + 3 feDisplacementMap (R, G, B scales ascending) + 3 feColorMatrix + 2 feBlend(screen)
const filterEl = chromeEnv.doc.getElementById("liquid-glass-filter");
assert(filterEl && filterEl.getAttribute("color-interpolation-filters") === "sRGB");
const disps = filterEl.children.filter((c) => c.tagName === "FEDISPLACEMENTMAP");
const mats = filterEl.children.filter((c) => c.tagName === "FECOLORMATRIX");
const blends = filterEl.children.filter((c) => c.tagName === "FEBLEND");
assert.strictEqual(disps.length, 3, "Must create 3 displacement passes for R, G, B chromatic aberration");
assert.strictEqual(mats.length, 3, "Must isolate R, G, B channels with feColorMatrix");
assert.strictEqual(blends.length, 2, "Must recombine R, G, B with 2 feBlend screen passes");
assert(parseFloat(disps[0].getAttribute("scale")) < parseFloat(disps[1].getAttribute("scale")));
assert(parseFloat(disps[1].getAttribute("scale")) < parseFloat(disps[2].getAttribute("scale")));

// Simulate rapid drag across 3 animation frames to test velocity-driven horizontal stretch + elastic release settle
chromeEnv.host.dispatchEvent({{ type: "pointerdown", button: 0, pointerId: 1, clientX: 160, pointerType: "touch", preventDefault: () => {{}}, cancelable: true }});
for (const nextX of [210, 260, 310]) {{
    nowMs += 16;
    (winListeners.pointermove || []).slice().forEach((fn) => fn({{ type: "pointermove", pointerId: 1, clientX: nextX, pointerType: "touch", preventDefault: () => {{}}, cancelable: true }}));
    const frameBatch = Array.from(rafQueue.entries());
    rafQueue.clear();
    frameBatch.forEach(([_id, cb]) => cb(nowMs));
}}
const movingState = ctrl.getState();
assert(movingState.value > 70, "Drag must update value continuously");
assert(movingState.stretch > 0.04, `Rapid drag must elongate thumb horizontally (got stretch=${{movingState.stretch}})`);

// Release pointer and step spring frames to verify elastic settle back toward rest
(winListeners.pointerup || []).slice().forEach((fn) => fn({{ type: "pointerup", pointerId: 1, clientX: 300, pointerType: "touch" }}));
for (let k = 0; k < 45; k += 1) {{
    nowMs += 16;
    const batch = Array.from(rafQueue.entries());
    rafQueue.clear();
    batch.forEach(([_id, cb]) => cb(nowMs));
}}
assert(Math.abs(ctrl.getState().stretch) < 0.02, "Spring must settle cleanly back to resting shape");
assert(changes.length >= 1, "onChange callback must fire with updated value");

// 1b. Each completed gesture must emit onChange exactly once (no duplicate release callback)
changes.length = 0;
chromeEnv.host.dispatchEvent({{ type: "pointerdown", button: 0, pointerId: 11, clientX: 260, pointerType: "touch", preventDefault: () => {{}}, cancelable: true }});
(winListeners.pointermove || []).slice().forEach((fn) => fn({{ type: "pointermove", pointerId: 11, clientX: 250, pointerType: "touch", preventDefault: () => {{}}, cancelable: true }}));
assert.strictEqual(changes.length, 0, "Intermediate drag movement must not emit committed onChange");
(winListeners.pointerup || []).slice().forEach((fn) => fn({{ type: "pointerup", pointerId: 11, clientX: 170, pointerType: "touch" }}));
assert.strictEqual(changes.length, 1, `Release must emit onChange exactly once (got ${{changes.length}})`);
assert.strictEqual(changes[0], ctrl.getValue(), "Release onChange must carry the final committed value");

// 1c. Cancelled gestures must not emit committed onChange
changes.length = 0;
const valueBeforeCancel = ctrl.getValue();
chromeEnv.host.dispatchEvent({{ type: "pointerdown", button: 0, pointerId: 12, clientX: 260, pointerType: "touch", preventDefault: () => {{}}, cancelable: true }});
(winListeners.pointermove || []).slice().forEach((fn) => fn({{ type: "pointermove", pointerId: 12, clientX: 280, pointerType: "touch", preventDefault: () => {{}}, cancelable: true }}));
assert.notStrictEqual(ctrl.getValue(), valueBeforeCancel, "Drag should move value before cancel");
(winListeners.pointercancel || []).slice().forEach((fn) => fn({{ type: "pointercancel", pointerId: 12, clientX: 280, pointerType: "touch" }}));
assert.strictEqual(changes.length, 0, "Cancelled gesture must not emit onChange");

// 1d. Native range input proxy: release dispatches one native change and one onChange
const nativeInput = makeEl("input");
nativeInput.type = "range";
nativeInput.value = "30";
nativeInput.min = "0";
nativeInput.max = "100";
nativeInput.step = "1";
const nativeParent = makeEl("div");
nativeParent.appendChild(nativeInput);
const nativeChanges = [];
const nativeCtrl = chromeEnv.sandbox.window.SpendlyLiquidRangeSlider.create(nativeInput, {{
    value: 30,
    forceFallback: true,
    onChange: (val) => nativeChanges.push(val),
}});
assert(nativeCtrl, "Native range input should initialize");
nativeInput._dispatched = [];
nativeInput.dispatchEvent({{ type: "pointerdown", button: 0, pointerId: 21, clientX: 160, pointerType: "touch", preventDefault: () => {{}}, cancelable: true }});
(winListeners.pointermove || []).slice().forEach((fn) => fn({{ type: "pointermove", pointerId: 21, clientX: 230, pointerType: "touch", preventDefault: () => {{}}, cancelable: true }}));
nativeInput.dispatchEvent({{ type: "pointerup", pointerId: 21, clientX: 300, pointerType: "touch" }});
const nativeChangeCount = nativeInput._dispatched.filter((t) => t === "change").length;
assert.strictEqual(nativeChangeCount, 1, `Native change must dispatch exactly once on release (got ${{nativeChangeCount}})`);
assert.strictEqual(nativeChanges.length, 1, `Native proxy onChange must fire exactly once (got ${{nativeChanges.length}})`);
assert.strictEqual(nativeChanges[0], nativeCtrl.getValue(), "Native onChange must match final slider value");

nativeInput._dispatched = [];
nativeChanges.length = 0;
nativeInput.dispatchEvent({{ type: "pointerdown", button: 0, pointerId: 22, clientX: 170, pointerType: "touch", preventDefault: () => {{}}, cancelable: true }});
(winListeners.pointermove || []).slice().forEach((fn) => fn({{ type: "pointermove", pointerId: 22, clientX: 210, pointerType: "touch", preventDefault: () => {{}}, cancelable: true }}));
(winListeners.pointercancel || []).slice().forEach((fn) => fn({{ type: "pointercancel", pointerId: 22, clientX: 210, pointerType: "touch" }}));
assert.strictEqual(nativeInput._dispatched.filter((t) => t === "change").length, 0, "Cancelled native gesture must not dispatch change");
assert.strictEqual(nativeChanges.length, 0, "Cancelled native gesture must not call onChange");

// 2. Safari / Firefox / iOS CriOS must safely select fallback mode even if CSS.supports returned true
const safariEnv = runInUa(
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
    undefined,
    "blur(1px)"
);
const safariCtrl = safariEnv.sandbox.window.SpendlyLiquidRangeSlider.create(safariEnv.host, {{ value: 30 }});
assert.strictEqual(safariCtrl.getMode(), "fallback", "Safari must enter CSS prismatic fallback mode");

const firefoxEnv = runInUa(
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:135.0) Gecko/20100101 Firefox/135.0",
    undefined,
    'url("#liquid-glass-filter-probe")'
);
assert.strictEqual(firefoxEnv.sandbox.window.SpendlyLiquidRangeSlider.detectSvgBackdropSupport(), false, "Firefox must enter fallback mode");

// 3. Segmented .liquid-slider-pill optical SDF enhancement & dynamic motion dispersion
const pillEl = makeEl("span");
const pillOptics = chromeEnv.sandbox.window.SpendlyLiquidRangeSlider.enhancePill(pillEl);
assert.strictEqual(pillOptics.getMode(), "advanced", "Desktop Chromium segmented pills must enable optical SDF mode");
assert(pillEl.classList.contains("is-svg-pill-optics"));
pillOptics.setMotion(900, true);
assert(parseFloat(pillEl.style.getPropertyValue("--lg-dispersion")) > 0.5, "Pill velocity motion must boost dispersion variable");
pillOptics.destroy();
"""
    res = subprocess.run([node_bin, "-e", script], capture_output=True, text=True, check=False)
    assert res.returncode == 0, f"Liquid range slider verification failed:\\nSTDOUT: {res.stdout}\\nSTDERR: {res.stderr}"


def test_liquid_range_slider_track_click_transform_scale_and_repeated_drags():
    """Verify track click, touch drag, CSS scale compensation, and repeated drags stay responsive."""
    node_bin = shutil.which("node") or "/opt/homebrew/bin/node"
    if not Path(node_bin).exists():
        pytest.skip("Node.js binary not available")

    range_js = (ROOT_DIR / "static" / "js" / "liquid_range_slider.js").as_posix()
    script = f"""
const fs = require("fs");
const vm = require("vm");
const assert = require("assert");

let nowMs = 500;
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
        value: opts.value || "50",
        min: "0",
        max: "100",
        step: "1",
        disabled: false,
        offsetWidth: opts.width || 240,
        offsetHeight: opts.height || 40,
        type: opts.type || "",
        parentNode: null,
        children: [],
        classList: makeClassList(opts.classes || []),
        style: {{
            props: {{}},
            setProperty(k, v) {{ this.props[k] = String(v); }},
            getPropertyValue(k) {{ return this.props[k] || ""; }},
            removeProperty(k) {{ delete this.props[k]; }},
        }},
        setAttribute(k, v) {{ attrs[k] = String(v); }},
        getAttribute(k) {{ return k in attrs ? attrs[k] : null; }},
        hasAttribute(k) {{ return k in attrs; }},
        setAttributeNS(ns, k, v) {{ attrs[k] = String(v); }},
        insertBefore(c, ref) {{ c.parentNode = el; el.children.push(c); return c; }},
        appendChild(c) {{ c.parentNode = el; el.children.push(c); return c; }},
        querySelector() {{ return null; }},
        getBoundingClientRect() {{
            if (opts.getRect) return opts.getRect();
            const isTrack = el.classList.contains("liquid-range-track");
            return {{ left: 20, top: 20, width: isTrack ? 216 : (opts.rectWidth || el.offsetWidth), height: el.offsetHeight }};
        }},
        addEventListener(type, fn) {{
            if (!listeners[type]) listeners[type] = [];
            listeners[type].push(fn);
        }},
        dispatchEvent(ev) {{
            ev.target = ev.target || el;
            ev.currentTarget = el;
            ev.preventDefault = ev.preventDefault || (() => {{}});
            (listeners[ev.type] || []).forEach((fn) => fn(ev));
        }},
    }};
    return el;
}}

const createdEls = [];
const sandbox = {{
    console,
    Math,
    Number,
    String,
    Array,
    Boolean,
    WeakMap,
    Event: function (type) {{ this.type = type; }},
    performance: {{ now: () => nowMs }},
    window: {{
        matchMedia: () => ({{ matches: false }}),
        requestAnimationFrame: () => 1,
        cancelAnimationFrame: () => {{}},
        addEventListener(type, fn) {{
            if (!winListeners[type]) winListeners[type] = [];
            winListeners[type].push(fn);
        }},
        removeEventListener(type, fn) {{
            winListeners[type] = (winListeners[type] || []).filter((f) => f !== fn);
        }},
    }},
    document: {{
        head: makeEl("HEAD"),
        body: makeEl("BODY"),
        createElement: (t) => {{
            const node = makeEl(t, {{ width: 240, height: 48 }});
            createdEls.push(node);
            return node;
        }},
        createElementNS: (_ns, t) => makeEl(t),
        querySelectorAll: () => [],
    }},
}};
sandbox.window.document = sandbox.document;
vm.runInNewContext(fs.readFileSync({range_js!r}, "utf8"), sandbox);

const hostParent = makeEl("DIV", {{ width: 260, height: 60 }});
const nativeInput = makeEl("INPUT", {{ tagName: "INPUT", type: "range", width: 240, height: 48, value: "0" }});
hostParent.appendChild(nativeInput);
let captured = false;
nativeInput.hasPointerCapture = () => captured;
nativeInput.setPointerCapture = () => {{ captured = true; }};
nativeInput.releasePointerCapture = () => {{
    captured = false;
    // Simulate synchronous browser lostpointercapture during release
    nativeInput.dispatchEvent({{ type: "lostpointercapture", pointerId: 7, pointerType: "mouse" }});
}};

const inputs = [];
const changes = [];
const slider = sandbox.window.SpendlyLiquidRangeSlider.create(nativeInput, {{
    min: 0,
    max: 100,
    step: 1,
    value: 0,
    onInput: (v) => inputs.push(v),
    onChange: (v) => changes.push(v),
}});
const rootEl = createdEls[0];

// Ensure track click + touch drag + scale compensation (216px visual / 240px layout = 0.9x) work cleanly
nativeInput.dispatchEvent({{ type: "pointerdown", button: 0, pointerId: 7, pointerType: "touch", clientX: 200, target: nativeInput }});
assert(rootEl.classList.contains("is-scrubbing"));
nowMs += 16;
winListeners.pointermove.forEach((fn) => fn({{ type: "pointermove", pointerId: 7, pointerType: "touch", clientX: 80 }}));
nowMs += 16;
winListeners.pointerup.forEach((fn) => fn({{ type: "pointerup", pointerId: 7, pointerType: "touch", clientX: 218 }}));
assert(!rootEl.classList.contains("is-scrubbing"), "Must exit scrubbing cleanly even when lostpointercapture fires");
const afterFirst = slider.getValue();
assert(afterFirst >= 90, "Scaled end value should reach upper range, got " + afterFirst);

// Second immediate mouse drag back down
nativeInput.dispatchEvent({{ type: "pointerdown", button: 0, pointerId: 8, pointerType: "mouse", buttons: 1, clientX: 218, target: nativeInput }});
nowMs += 16;
winListeners.pointermove.forEach((fn) => fn({{ type: "pointermove", pointerId: 8, pointerType: "mouse", buttons: 1, clientX: 40 }}));
winListeners.pointerup.forEach((fn) => fn({{ type: "pointerup", pointerId: 8, pointerType: "mouse", clientX: 40 }}));
assert(slider.getValue() <= 15, "Second drag back toward min must work cleanly, got " + slider.getValue());
assert(changes.length >= 2, "Commit callbacks must fire for repeated interactions");
"""
    res = subprocess.run([node_bin, "-e", script], capture_output=True, text=True, check=False)
    assert res.returncode == 0, f"Range slider repeated drag test failed:\nSTDOUT: {res.stdout}\nSTDERR: {res.stderr}"
