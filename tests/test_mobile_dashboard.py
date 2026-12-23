"""Verification tests for the mobile-only Spendly dashboard layout and card period dropdown."""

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
    """Provide an isolated Flask test client with a fresh seeded SQLite database."""
    test_db = tmp_path / "test_mobile_dashboard.db"
    monkeypatch.setattr(db, "DB_PATH", str(test_db))
    with app_module.app.app_context():
        db.init_db()
        db.seed_db()
    app_module.app.config["TESTING"] = True
    with app_module.app.test_client() as test_client:
        yield test_client


def test_mobile_dashboard_markup_and_desktop_isolation(isolated_client):
    """Dashboard retains full desktop markup while adding the mobile card period dropdown inside the spending card."""
    isolated_client.post("/login", data={"email": "demo@spendly.com", "password": "demo123"})

    dash_html = isolated_client.get("/dashboard").get_data(as_text=True)

    # Desktop header & toolbar remain intact
    assert 'class="dash-minimal-top"' in dash_html
    assert "Welcome back," in dash_html
    assert "Track what you spend. Understand where your money goes." in dash_html
    assert 'id="periodSelector"' in dash_html
    assert 'id="customPeriodForm"' in dash_html

    # Mobile duration dropdown sits inside the spending card's top row after brand
    card_start = dash_html.index('id="dynamicSpendingCard"')
    legend_start = dash_html.index('id="spendingCardLegend"')
    card_html = dash_html[card_start:legend_start]

    assert "spending-card-backdrop" in card_html
    assert card_html.index("spending-card-backdrop") < card_html.index("spending-card-edge")
    assert card_html.index("spending-card-edge") < card_html.index("spending-visual-content")
    assert card_html.index("spending-card-brand") < card_html.index('id="mobileCardPeriodDropdown"')

    for required in (
        'id="mobileCardPeriodDropdown"',
        'id="mobileCardPeriodTrigger"',
        'id="mobileCardPeriodLabel"',
        'id="mobileCardPeriodMenu"',
        'aria-haspopup="listbox"',
        'aria-expanded="false"',
        'role="listbox"',
        'role="option"',
    ):
        assert required in card_html

    # Default selection is All Time and all 9 supported periods are present
    assert '<span class="card-period-trigger-label" id="mobileCardPeriodLabel">All Time</span>' in card_html
    expected_options = [
        ("all", "All Time"),
        ("today", "Today"),
        ("yesterday", "Yesterday"),
        ("this-week", "This Week"),
        ("last-week", "Last Week"),
        ("this-month", "This Month"),
        ("last-month", "Last Month"),
        ("this-year", "This Year"),
        ("custom", "Custom Range"),
    ]
    for period_key, label in expected_options:
        assert f'data-period="{period_key}"' in card_html
        assert f">{label}<" in card_html

    # Card period menu preserves the canonical option order.
    card_menu_start = card_html.index('id="mobileCardPeriodMenu"')
    card_menu_html = card_html[card_menu_start:card_html.index("spending-visual-body", card_menu_start)]
    card_offsets = [card_menu_html.index(f'data-period="{period_key}"') for period_key, _ in expected_options]
    assert card_offsets == sorted(card_offsets)

    all_opt_match = re.search(
        r'<button[^>]*class="card-period-option is-selected"[^>]*data-period="all"',
        card_html,
    )
    assert all_opt_match is not None

    # Deep-linked period renders corresponding initial label on the mobile card dropdown
    month_html = isolated_client.get("/dashboard?period=this-month").get_data(as_text=True)
    assert '<span class="card-period-trigger-label" id="mobileCardPeriodLabel">This Month</span>' in month_html
    assert re.search(
        r'<button[^>]*class="card-period-option is-selected"[^>]*data-period="this-month"',
        month_html,
    )

    # Other pages keep their own period toolbar and never receive the card dropdown
    for other_route in ("/expenses", "/analytics"):
        other_html = isolated_client.get(other_route).get_data(as_text=True)
        assert 'id="periodSelector"' in other_html
        assert 'id="mobileCardPeriodDropdown"' not in other_html

    # Token & no-inline-style guardrails
    assert 'style="' not in dash_html
    assert "style='" not in dash_html


def test_mobile_dashboard_css_isolation_and_overflow_guards():
    """Mobile rules live exclusively inside max-width: 600px, scoped to .dash-minimal-page, without altering desktop."""
    dashboard_css = (ROOT_DIR / "static" / "css" / "dashboard.css").read_text(encoding="utf-8")
    profile_css = (ROOT_DIR / "static" / "css" / "profile.css").read_text(encoding="utf-8")

    # Zero hex literals & backdrop-filter placement guardrail
    hex_pattern = re.compile(r"#[0-9a-fA-F]{3,8}\b")
    assert hex_pattern.findall(dashboard_css) == []
    assert hex_pattern.findall(profile_css) == []
    assert "backdrop-filter" not in dashboard_css.split("@supports")[0]

    # Desktop stays completely untouched: card-period-dropdown hidden outside mobile media queries,
    # and .spending-card.spending-visual keeps overflow: hidden on desktop in profile.css.
    mobile_section_start = dashboard_css.index("/* Mobile-Only Dashboard Compact Header Removal & Card Period Selector */")
    desktop_part = dashboard_css[:mobile_section_start]
    mobile_part = dashboard_css[mobile_section_start:]

    assert ".card-period-dropdown {\n    display: none;\n}" in desktop_part
    assert ".dash-minimal-top {\n        display: none;\n    }" not in desktop_part
    assert ".spending-card.spending-visual {\n    position: relative;\n    width: 100%;\n    min-height: 204px;\n    border-radius: var(--radius-xl);\n    border: 1px solid var(--border);\n    overflow: hidden;" in profile_css
    assert ".spending-card-backdrop {" in profile_css

    # Mobile rules are strictly guarded by @media (max-width: 600px) and scoped to .dash-minimal-page
    assert "@media (max-width: 600px)" in mobile_part
    for required_mobile_rule in (
        ".dash-minimal-page .dash-minimal-top {",
        ".dash-minimal-page .period-segmented {",
        '.dash-minimal-page:not([data-active-period="custom"]) > .dash-minimal-container > .period-toolbar {',
        '.dash-minimal-page[data-active-period="custom"] .period-toolbar {',
        ".dash-minimal-page .spending-card-backdrop {",
        ".dash-minimal-page .spending-card.spending-visual {",
        "overflow: visible;",
        ".dash-minimal-page .spending-card-showcase.has-period-dropdown-open {",
        ".dash-minimal-page .spending-card.spending-visual.has-period-dropdown-open .spending-visual-content {",
        "z-index: 12;",
        ".dash-minimal-page .spending-visual-top {",
        "flex-wrap: nowrap;",
        ".dash-minimal-page .card-period-dropdown {",
        ".dash-minimal-page .card-period-trigger {",
        ".dash-minimal-page .card-period-menu {",
        ".dash-minimal-page .card-period-dropdown.is-dropup .card-period-menu {",
        "transform-origin: bottom right;",
        ".dash-minimal-page .card-period-option {",
        "min-height: 44px;",
        "var(--glass-tint-elevated)",
        "var(--glass-blur-elevated)",
        "var(--glass-blur-subtle)",
        "@media (max-width: 600px) and (hover: hover)",
        "@media (max-width: 359px)",
        "@media (prefers-reduced-motion: reduce)",
    ):
        assert required_mobile_rule in mobile_part, f"Missing mobile rule: {required_mobile_rule}"


def test_mobile_card_period_dropdown_runtime_interaction():
    """Run expenses_manager.js in Node vm to verify mobile dropdown interactions, API reload, and closing paths."""
    node_bin = shutil.which("node") or "/opt/homebrew/bin/node"
    if not Path(node_bin).exists():
        pytest.skip("Node.js binary not available")

    js_path = (ROOT_DIR / "static" / "js" / "expenses_manager.js").as_posix()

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
        removeProperty: (k) => {{ delete props[k]; }},
    }};
}}

const docListeners = {{}};
const winListeners = {{}};
let desktopMqHandler = null;

function makeEl(id, opts = {{}}) {{
    const listeners = {{}};
    const attrs = Object.assign({{}}, opts.attrs || {{}});
    const el = {{
        id: id || "",
        tagName: (opts.tagName || "DIV").toUpperCase(),
        hidden: Boolean(opts.hidden),
        disabled: false,
        value: opts.value || "",
        textContent: opts.textContent || "",
        innerHTML: "",
        classList: makeClassList(opts.classes || []),
        style: makeStyle(),
        children: [],
        parentNode: null,
        focused: false,
        setAttribute: (k, v) => {{ attrs[k] = String(v); }},
        getAttribute: (k) => (k in attrs ? attrs[k] : null),
        hasAttribute: (k) => k in attrs,
        appendChild: (c) => {{ c.parentNode = el; el.children.push(c); return c; }},
        contains: (target) => {{
            if (!target) return false;
            let cur = target;
            while (cur) {{
                if (cur === el) return true;
                cur = cur.parentNode;
            }}
            return false;
        }},
        querySelectorAll: (sel) => {{
            const out = [];
            function walk(node) {{
                for (const c of node.children) {{
                    if (sel === ".period-pill[data-period]" && c.classList.contains("period-pill") && c.hasAttribute("data-period")) out.push(c);
                    else if (sel === ".card-period-option[data-period]" && c.classList.contains("card-period-option") && c.hasAttribute("data-period")) out.push(c);
                    walk(c);
                }}
            }}
            walk(el);
            return out;
        }},
        querySelector: (sel) => {{
            if (sel === ".period-pill.is-active") {{
                return el.querySelectorAll(".period-pill[data-period]").find((c) => c.classList.contains("is-active")) || null;
            }}
            if (sel === '.period-pill[data-period="all"]') {{
                return el.querySelectorAll(".period-pill[data-period]").find((c) => c.getAttribute("data-period") === "all") || null;
            }}
            return null;
        }},
        addEventListener: (ev, fn) => {{ listeners[ev] = listeners[ev] || []; listeners[ev].push(fn); }},
        dispatchEvent: (ev) => {{
            const eventObj = Object.assign({{
                target: el,
                currentTarget: el,
                _stopped: false,
                _defaultPrevented: false,
                stopPropagation() {{ this._stopped = true; }},
                preventDefault() {{ this._defaultPrevented = true; }},
            }}, ev);
            let cur = el;
            while (cur) {{
                const list = (cur._listeners && cur._listeners[eventObj.type]) || [];
                list.slice().forEach((fn) => fn(eventObj));
                if (eventObj._stopped) break;
                cur = cur.parentNode;
            }}
            if (!eventObj._stopped && docListeners[eventObj.type]) {{
                docListeners[eventObj.type].slice().forEach((fn) => fn(eventObj));
            }}
            return eventObj;
        }},
        focus: () => {{ el.focused = true; }},
        click: () => el.dispatchEvent({{ type: "click", detail: 1 }}),
        getBoundingClientRect: () => Object.assign(
            {{ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }},
            typeof opts.getRect === "function" ? opts.getRect() : (opts.rect || {{}})
        ),
        get offsetHeight() {{
            return typeof opts.getHeight === "function" ? opts.getHeight() : (opts.height || 0);
        }},
        _listeners: listeners,
    }};
    return el;
}}

const periods = [
    ["all", "All Time"],
    ["today", "Today"],
    ["yesterday", "Yesterday"],
    ["this-week", "This Week"],
    ["last-week", "Last Week"],
    ["this-month", "This Month"],
    ["last-month", "Last Month"],
    ["this-year", "This Year"],
    ["custom", "Custom Range"],
];

const dashboardPage = makeEl("dashboardPage", {{
    tagName: "SECTION",
    attrs: {{ "data-financial-app": "dashboard", "data-active-period": "all", "data-default-limit": "5" }},
}});
const periodSelector = makeEl("periodSelector");
const periodActivePill = makeEl("periodActivePill");
const desktopPills = periods.map(([k, lbl], idx) => {{
    const btn = makeEl("", {{
        tagName: "BUTTON",
        classes: idx === 0 ? ["period-pill", "is-active"] : ["period-pill"],
        textContent: lbl,
        attrs: {{ "data-period": k, "aria-pressed": idx === 0 ? "true" : "false" }},
    }});
    periodSelector.appendChild(btn);
    return btn;
}});

const customPeriodForm = makeEl("customPeriodForm", {{ hidden: true }});
const periodStartInput = makeEl("periodStartInput", {{ tagName: "INPUT" }});
const periodEndInput = makeEl("periodEndInput", {{ tagName: "INPUT" }});
const applyCustomPeriodBtn = makeEl("applyCustomPeriodBtn", {{ tagName: "BUTTON" }});

const spendingCardSection = makeEl("spendingCardSection");
const spendingCardStage = makeEl("spendingCardStage");
const dynamicSpendingCard = makeEl("dynamicSpendingCard");
let cardClickBubbled = 0;
dynamicSpendingCard.addEventListener("click", () => {{ cardClickBubbled += 1; }});

const mobileCardPeriodDropdown = makeEl("mobileCardPeriodDropdown", {{ classes: ["card-period-dropdown"] }});
const mobileCardPeriodTrigger = makeEl("mobileCardPeriodTrigger", {{
    tagName: "BUTTON",
    classes: ["card-period-trigger"],
    attrs: {{ "aria-expanded": "false" }},
}});
const mobileCardPeriodLabel = makeEl("mobileCardPeriodLabel", {{ tagName: "SPAN", textContent: "All Time" }});
const mobileCardPeriodMenu = makeEl("mobileCardPeriodMenu", {{ classes: ["card-period-menu"] }});
let cardPeriodTriggerRect = {{ left: 200, top: 120, right: 320, bottom: 154, width: 120, height: 34 }};
let cardPeriodMenuHeight = 0;
mobileCardPeriodTrigger.getBoundingClientRect = () => cardPeriodTriggerRect;
mobileCardPeriodMenu.getBoundingClientRect = () => ({{ left: 136, top: 162, right: 320, bottom: 162 + cardPeriodMenuHeight, width: 184, height: cardPeriodMenuHeight }});
Object.defineProperty(mobileCardPeriodMenu, "offsetHeight", {{ get: () => cardPeriodMenuHeight, configurable: true }});
const mobileOptions = periods.map(([k, lbl], idx) => {{
    const opt = makeEl("", {{
        tagName: "BUTTON",
        classes: idx === 0 ? ["card-period-option", "is-selected"] : ["card-period-option"],
        textContent: lbl,
        attrs: {{ "data-period": k, "aria-selected": idx === 0 ? "true" : "false" }},
    }});
    mobileCardPeriodMenu.appendChild(opt);
    return opt;
}});

mobileCardPeriodTrigger.appendChild(mobileCardPeriodLabel);
mobileCardPeriodDropdown.appendChild(mobileCardPeriodTrigger);
mobileCardPeriodDropdown.appendChild(mobileCardPeriodMenu);
dynamicSpendingCard.appendChild(mobileCardPeriodDropdown);
spendingCardStage.appendChild(dynamicSpendingCard);
spendingCardSection.appendChild(spendingCardStage);

const outsideArea = makeEl("outsideArea");
const statTotalSpentBento = makeEl("statTotalSpentBento", {{ textContent: "₹7,069.00" }});
const statExpenseCountBento = makeEl("statExpenseCountBento", {{ textContent: "8 expenses · All time" }});

const idMap = new Map([
    ["dashboardPage", dashboardPage],
    ["periodSelector", periodSelector],
    ["periodActivePill", periodActivePill],
    ["customPeriodForm", customPeriodForm],
    ["periodStartInput", periodStartInput],
    ["periodEndInput", periodEndInput],
    ["applyCustomPeriodBtn", applyCustomPeriodBtn],
    ["spendingCardSection", spendingCardSection],
    ["spendingCardStage", spendingCardStage],
    ["dynamicSpendingCard", dynamicSpendingCard],
    ["mobileCardPeriodDropdown", mobileCardPeriodDropdown],
    ["mobileCardPeriodTrigger", mobileCardPeriodTrigger],
    ["mobileCardPeriodLabel", mobileCardPeriodLabel],
    ["mobileCardPeriodMenu", mobileCardPeriodMenu],
    ["statTotalSpentBento", statTotalSpentBento],
    ["statExpenseCountBento", statExpenseCountBento],
]);

const fetchCalls = [];
const cardUpdates = [];

function buildMockOverview(url) {{
    const u = new URL("https://spendly.local" + url);
    const p = u.searchParams.get("period") || "all";
    const labels = {{
        "all": "All time",
        "today": "Today",
        "yesterday": "Yesterday",
        "this-week": "This week",
        "last-week": "Last week",
        "this-month": "This month",
        "last-month": "Last month",
        "this-year": "This year",
        "custom": "Custom range",
    }};
    const totals = {{
        "all": "₹7,069.00",
        "today": "₹320.00",
        "yesterday": "₹260.00",
        "this-week": "₹1,450.00",
        "last-week": "₹1,180.00",
        "this-month": "₹3,210.00",
        "last-month": "₹2,800.00",
        "this-year": "₹7,069.00",
        "custom": "₹990.00",
    }};
    return {{
        period: p,
        period_label: labels[p] || "All time",
        start_date: u.searchParams.get("start_date") || "",
        end_date: u.searchParams.get("end_date") || "",
        dominant_category_name: "Food & Dining",
        dominant_category_key: "food",
        dominant_category_share: 100,
        summary: {{
            expense_count: p === "today" ? 1 : 4,
            total_spent: 100,
            formatted_total_spent: totals[p] || "₹0.00",
            avg_expense: 100,
            formatted_avg_expense: totals[p] || "₹0.00",
            top_category_name: "Food & Dining",
        }},
        categories: [{{ key: "food", category: "Food & Dining", pct: 100, count: 1, formatted_total: totals[p] }}],
        timeline: [],
        weekly_timeline: [],
        monthly_timeline: [],
        insights: [],
        transactions: [],
        spending_card: {{
            period: p,
            period_label: labels[p] || "All time",
            dominant_category_key: "food",
            formatted_total_spent: totals[p] || "₹0.00",
            categories: [{{ key: "food", category: "Food & Dining", pct: 100 }}],
            slots: [],
        }},
    }};
}}

const sandbox = {{
    Math, Number, Array, Object, Boolean, String, Set, Map, RegExp, Date, Promise, URLSearchParams, URL,
    setTimeout: (fn) => {{ fn(); return 1; }},
    clearTimeout: () => {{}},
    fetch: (url) => {{
        fetchCalls.push(url);
        return Promise.resolve({{
            ok: true,
            redirected: false,
            json: () => Promise.resolve(buildMockOverview(url)),
        }});
    }},
    document: {{
        readyState: "complete",
        body: makeEl("body"),
        activeElement: null,
        getElementById: (id) => idMap.get(id) || null,
        querySelector: (sel) => (sel === "[data-financial-app]" ? dashboardPage : null),
        querySelectorAll: () => [],
        createElement: (t) => makeEl("", {{ tagName: t }}),
        addEventListener: (ev, fn) => {{ docListeners[ev] = docListeners[ev] || []; docListeners[ev].push(fn); }},
    }},
    window: {{
        location: {{ search: "", pathname: "/dashboard", hash: "" }},
        SpendlyMotion: {{ prefersReducedMotion: () => true }},
        SpendlySpendingCard: {{
            update: (payload) => {{ cardUpdates.push(payload); }},
            syncActiveFilter: () => {{}},
            setFilterHandler: () => {{}},
            setHoverHandler: () => {{}},
        }},
        innerHeight: 800,
        innerWidth: 390,
        matchMedia: (q) => ({{
            matches: q.includes("max-width: 600px"),
            addEventListener: (_ev, fn) => {{ if (q === "(min-width: 601px)") desktopMqHandler = fn; }},
        }}),
        requestAnimationFrame: (cb) => {{ cb(0); return 1; }},
        setTimeout: (fn) => {{ fn(); return 1; }},
        clearTimeout: () => {{}},
        addEventListener: (ev, fn) => {{ winListeners[ev] = winListeners[ev] || []; winListeners[ev].push(fn); }},
    }},
}};
sandbox.window.window = sandbox.window;
sandbox.window.document = sandbox.document;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync({js_path!r}, "utf-8"), sandbox);

(async () => {{
    // 1. Default selection is All Time and closed
    assert.strictEqual(mobileCardPeriodLabel.textContent, "All Time");
    assert.strictEqual(mobileCardPeriodTrigger.getAttribute("aria-expanded"), "false");
    assert(!mobileCardPeriodDropdown.classList.contains("is-open"));

    // 2. Tap trigger opens dropdown and raises stacking classes without bubbling to card
    mobileCardPeriodTrigger.dispatchEvent({{ type: "click", detail: 1 }});
    assert(mobileCardPeriodDropdown.classList.contains("is-open"));
    assert.strictEqual(mobileCardPeriodTrigger.getAttribute("aria-expanded"), "true");
    assert(spendingCardSection.classList.contains("has-period-dropdown-open"));
    assert(spendingCardStage.classList.contains("has-period-dropdown-open"));
    assert(dynamicSpendingCard.classList.contains("has-period-dropdown-open"));
    assert.strictEqual(cardClickBubbled, 0, "Dropdown click must not bubble to spending card iOS permission handler");

    // 3. Selecting This Month updates label, selection, closes dropdown, syncs desktop pills & card data
    mobileOptions[5].dispatchEvent({{ type: "click", detail: 1 }});
    await new Promise((r) => setTimeout(r, 0));
    assert(!mobileCardPeriodDropdown.classList.contains("is-open"));
    assert.strictEqual(mobileCardPeriodTrigger.getAttribute("aria-expanded"), "false");
    assert(!spendingCardSection.classList.contains("has-period-dropdown-open"));
    assert.strictEqual(mobileCardPeriodLabel.textContent, "This Month");
    assert(mobileOptions[5].classList.contains("is-selected"));
    assert.strictEqual(mobileOptions[5].getAttribute("aria-selected"), "true");
    assert(!mobileOptions[0].classList.contains("is-selected"));
    assert(desktopPills[5].classList.contains("is-active"));
    assert.strictEqual(statTotalSpentBento.textContent, "₹3,210.00");
    assert.strictEqual(cardUpdates[cardUpdates.length - 1].period, "this-month");
    assert(fetchCalls.some((u) => u.includes("period=this-month")));

    // 4. Verify all other preset durations (including Yesterday and Last Week) update cleanly
    for (const [idx, key, label] of [[1, "today", "Today"], [2, "yesterday", "Yesterday"], [3, "this-week", "This Week"], [4, "last-week", "Last Week"], [6, "last-month", "Last Month"], [7, "this-year", "This Year"]]) {{
        mobileCardPeriodTrigger.dispatchEvent({{ type: "click", detail: 1 }});
        assert(mobileCardPeriodDropdown.classList.contains("is-open"));
        mobileOptions[idx].dispatchEvent({{ type: "click", detail: 1 }});
        await new Promise((r) => setTimeout(r, 0));
        assert(!mobileCardPeriodDropdown.classList.contains("is-open"));
        assert.strictEqual(mobileCardPeriodLabel.textContent, label);
        assert.strictEqual(cardUpdates[cardUpdates.length - 1].period, key);
    }}

    // 5. Custom Range closes dropdown, sets data-active-period=custom, shows custom form, and applies dates
    mobileCardPeriodTrigger.dispatchEvent({{ type: "click", detail: 1 }});
    mobileOptions[8].dispatchEvent({{ type: "click", detail: 1 }});
    assert(!mobileCardPeriodDropdown.classList.contains("is-open"));
    assert.strictEqual(mobileCardPeriodLabel.textContent, "Custom Range");
    assert.strictEqual(dashboardPage.getAttribute("data-active-period"), "custom");
    assert.strictEqual(customPeriodForm.hidden, false);
    assert(customPeriodForm.classList.contains("is-open"));

    periodStartInput.value = "2026-01-01";
    periodEndInput.value = "2026-01-31";
    applyCustomPeriodBtn.dispatchEvent({{ type: "click", detail: 1 }});
    await new Promise((r) => setTimeout(r, 0));
    assert(fetchCalls.some((u) => u.includes("period=custom") && u.includes("start_date=2026-01-01") && u.includes("end_date=2026-01-31")));
    assert.strictEqual(statTotalSpentBento.textContent, "₹990.00");

    // 6. Switching back to All Time closes custom form and restores All Time
    mobileCardPeriodTrigger.dispatchEvent({{ type: "click", detail: 1 }});
    mobileOptions[0].dispatchEvent({{ type: "click", detail: 1 }});
    await new Promise((r) => setTimeout(r, 0));
    assert.strictEqual(mobileCardPeriodLabel.textContent, "All Time");
    assert.strictEqual(customPeriodForm.hidden, true);
    assert.strictEqual(dashboardPage.getAttribute("data-active-period"), "all");

    // 7. Outside pointerdown closes open dropdown (crucial on mobile Safari)
    mobileCardPeriodTrigger.dispatchEvent({{ type: "click", detail: 1 }});
    assert(mobileCardPeriodDropdown.classList.contains("is-open"));
    outsideArea.dispatchEvent({{ type: "pointerdown" }});
    assert(!mobileCardPeriodDropdown.classList.contains("is-open"));

    // 8. Keyboard ArrowDown / Escape navigation
    mobileCardPeriodTrigger.dispatchEvent({{ type: "keydown", key: "ArrowDown" }});
    assert(mobileCardPeriodDropdown.classList.contains("is-open"));
    assert(mobileOptions[0].focused);
    mobileOptions[0].dispatchEvent({{ type: "keydown", key: "ArrowDown" }});
    assert(mobileOptions[1].focused);
    mobileOptions[1].dispatchEvent({{ type: "keydown", key: "Escape" }});
    assert(!mobileCardPeriodDropdown.classList.contains("is-open"));
    assert(mobileCardPeriodTrigger.focused);

    // 9. Crossing desktop media query closes open mobile dropdown cleanly
    mobileCardPeriodTrigger.dispatchEvent({{ type: "click", detail: 1 }});
    assert(mobileCardPeriodDropdown.classList.contains("is-open"));
    assert(desktopMqHandler, "Desktop media query listener should be registered");
    desktopMqHandler({{ matches: true }});
    assert(!mobileCardPeriodDropdown.classList.contains("is-open"));

    // 10. Near the bottom of the viewport the 9-option menu flips upward and caps scrollable height
    cardPeriodMenuHeight = 380;
    cardPeriodTriggerRect = {{ left: 200, top: 660, right: 320, bottom: 704, width: 120, height: 44 }};
    mobileCardPeriodTrigger.dispatchEvent({{ type: "click", detail: 1 }});
    assert(mobileCardPeriodDropdown.classList.contains("is-open"));
    assert(mobileCardPeriodDropdown.classList.contains("is-dropup"));
    assert.strictEqual(mobileCardPeriodMenu.style.getPropertyValue("max-height"), "588px");
    outsideArea.dispatchEvent({{ type: "pointerdown" }});
    assert(!mobileCardPeriodDropdown.classList.contains("is-open"));
    assert(!mobileCardPeriodDropdown.classList.contains("is-dropup"));
    assert.strictEqual(mobileCardPeriodMenu.style.getPropertyValue("max-height"), "");

    assert.strictEqual(cardClickBubbled, 0);
}})().catch((err) => {{
    console.error(err);
    process.exit(1);
}});
"""
    res = subprocess.run([node_bin, "-e", script], capture_output=True, text=True, check=False)
    assert res.returncode == 0, f"Mobile card period dropdown JS check failed:\\nSTDOUT: {res.stdout}\\nSTDERR: {res.stderr}"
