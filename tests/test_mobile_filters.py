"""Verification tests for mobile-only compact duration and category dropdowns."""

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
    test_db = tmp_path / "test_mobile_filters.db"
    monkeypatch.setattr(db, "DB_PATH", str(test_db))
    with app_module.app.app_context():
        db.init_db()
        db.seed_db()
    app_module.app.config["TESTING"] = True
    with app_module.app.test_client() as test_client:
        yield test_client


def test_mobile_filter_dropdown_markup_and_desktop_isolation(isolated_client):
    """Expenses and Analytics render mobile dropdowns while desktop controls remain in markup."""
    isolated_client.post("/login", data={"email": "demo@spendly.com", "password": "demo123"})

    expenses_html = isolated_client.get("/expenses").get_data(as_text=True)
    analytics_html = isolated_client.get("/analytics?period=this-month").get_data(as_text=True)
    dashboard_html = isolated_client.get("/dashboard").get_data(as_text=True)

    expected_periods = [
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

    for route_html in (expenses_html, analytics_html):
        # Desktop segmented toolbar remains in markup.
        assert 'id="periodSelector"' in route_html
        assert 'id="customPeriodForm"' in route_html
        # Mobile duration dropdown reuses the Sort dropdown visual classes.
        assert 'id="mobilePeriodDropdown"' in route_html
        assert 'class="sort-dropdown mobile-filter-dropdown mobile-period-dropdown"' in route_html
        assert 'id="mobilePeriodTrigger"' in route_html
        assert 'class="sort-trigger"' in route_html
        assert 'class="sort-menu glass-elevated"' in route_html
        assert 'id="mobilePeriodMenu"' in route_html
        for period_key, label in expected_periods:
            assert f'data-period="{period_key}"' in route_html
            assert f">{label}</button>" in route_html

        # Mobile period menu preserves the canonical option order.
        menu_start = route_html.index('id="mobilePeriodMenu"')
        menu_html = route_html[menu_start:route_html.index("</div>", menu_start)]
        period_offsets = [menu_html.index(f'data-period="{period_key}"') for period_key, _ in expected_periods]
        assert period_offsets == sorted(period_offsets)

    # Expenses keeps desktop controls and adds the mobile category dropdown.
    assert 'id="txSortDropdown"' in expenses_html
    assert 'class="sort-dropdown"' in expenses_html
    assert 'id="txAddExpenseBtn"' in expenses_html
    assert 'id="txFilterBar"' in expenses_html
    assert 'id="txCategoryDropdown"' in expenses_html
    assert 'id="txCategoryTrigger"' in expenses_html
    assert 'id="txCategoryMenu"' in expenses_html
    assert 'data-filter-category="all">All Categories</button>' in expenses_html

    # Analytics gets the mobile category dropdown alongside its category breakdown.
    assert 'id="analyticsCategoryDropdown"' in analytics_html
    assert 'id="analyticsCategoryTrigger"' in analytics_html
    assert 'data-filter-category="all">All Categories</button>' in analytics_html
    assert '<span id="mobilePeriodLabel" class="sort-trigger-label">This Month</span>' in analytics_html
    assert re.search(
        r'<button[^>]*class="sort-option is-selected"[^>]*data-period="this-month"[^>]*>This Month</button>',
        analytics_html,
    )

    # Dashboard uses its card dropdown only; no duplicate page-level mobile period dropdown.
    assert 'id="mobilePeriodDropdown"' not in dashboard_html
    assert 'id="mobileCardPeriodDropdown"' in dashboard_html

    # No inline styles added.
    assert 'style="' not in expenses_html
    assert 'style="' not in analytics_html


def test_mobile_filter_dropdown_css_is_scoped_and_reuses_sort_design():
    """Mobile-only dropdown rules are hidden on desktop and scoped to max-width: 600px."""
    profile_css = (ROOT_DIR / "static" / "css" / "profile.css").read_text(encoding="utf-8")

    assert re.findall(r"#[0-9a-fA-F]{3,8}\b", profile_css) == []

    marker = "Mobile Browser Only: Compact Filter Dropdowns & Spacing"
    assert marker in profile_css
    marker_index = profile_css.index(marker)
    desktop_part = profile_css[:marker_index]
    mobile_part = profile_css[marker_index:]

    assert ".mobile-filter-dropdown,\n.category-mobile-filter-wrap {\n    display: none;\n}" in desktop_part
    assert ".mobile-filter-dropdown[hidden] {\n    display: none !important;\n}" in desktop_part

    # Desktop category filter wraps all chips into visible rows instead of horizontally clipping them.
    assert ".tx-filter-bar {\n    position: relative;\n    display: inline-flex;\n    align-items: center;\n    flex-wrap: wrap;\n    max-width: 100%;\n    overflow: visible;" in desktop_part
    # Time-period pills use a balanced 3-column grid instead of a hardcoded 7-option nth-of-type split.
    assert ".period-pill:nth-of-type(n+5)" not in profile_css
    assert profile_css.count("grid-template-columns: repeat(3, minmax(0, 1fr));") >= 3

    assert "@media (max-width: 600px)" in mobile_part
    for required_rule in (
        ".financial-page:not(.dash-minimal-page) .period-toolbar {",
        ".financial-page:not(.dash-minimal-page) .period-toolbar .period-segmented,",
        ".tx-ledger-section .tx-filter-bar.liquid-slider {",
        ".mobile-filter-dropdown {",
        ".mobile-filter-dropdown[hidden] {",
        ".mobile-period-dropdown .sort-trigger {",
        "#txAddExpenseBtn {",
        "display: none;",
        ".tx-ledger-section .tx-filter-stack {",
        ".category-mobile-filter-wrap {",
        "min-height: 44px;",
        "max-height: calc(100dvh - 8.5rem);",
        "overscroll-behavior: contain;",
        "z-index: 170;",
        ".sort-dropdown.is-dropup .sort-menu {",
        "#expensesPage > .profile-container,",
        "#analyticsPage > .profile-container {",
    ):
        assert required_rule in mobile_part, f"Missing mobile rule: {required_rule}"

    # Mobile refinements stay scoped away from Dashboard and Budgets.
    assert ".financial-page .dash-page-header {" not in mobile_part
    assert ".financial-page .dash-page-title {" not in mobile_part
    assert "> .profile-container {\n        gap: 1.05rem;\n    }" in mobile_part

    # Desktop-specific layout rules are not changed outside the mobile guard.
    assert ".period-toolbar .period-segmented {\n        display: none;\n    }" not in desktop_part
    assert "#txAddExpenseBtn {\n    display: none;\n}" not in desktop_part


def test_mobile_filter_dropdown_runtime_interactions():
    """Run the dropdown interactions in Node to verify period, custom range, and category flows."""
    node_bin = shutil.which("node") or "/opt/homebrew/bin/node"
    if not Path(node_bin).exists():
        pytest.skip("Node.js binary not available")

    js_runner = ROOT_DIR / "tests" / "js" / "mobile_filter_dropdowns.test.js"
    manager_js = ROOT_DIR / "static" / "js" / "expenses_manager.js"
    res = subprocess.run(
        [node_bin, str(js_runner), str(manager_js)],
        capture_output=True,
        text=True,
        check=False,
    )
    assert res.returncode == 0, f"Mobile filter dropdown JS check failed:\nSTDOUT: {res.stdout}\nSTDERR: {res.stderr}"


def test_expenses_page_shows_all_categories_without_clipping_and_all_periods(isolated_client):
    """SSR /expenses renders all categories immediately (not just 2) and all duration options."""
    from datetime import date

    isolated_client.post(
        "/register",
        data={"name": "Category User", "email": "allcats@example.com", "password": "password123"},
        follow_redirects=True,
    )
    login_res = isolated_client.post(
        "/login",
        data={"email": "allcats@example.com", "password": "password123"},
        follow_redirects=True,
    )
    assert login_res.status_code == 200

    today_iso = date.today().isoformat()
    sample_categories = [
        ("Food & Dining", 240, "Breakfast"),
        ("Transportation", 120, "Metro"),
        ("Entertainment", 450, "Cinema"),
        ("Shopping", 800, "Books"),
        ("Bills & Utilities", 600, "Internet"),
        ("Healthcare", 350, "Pharmacy"),
    ]
    for cat_name, amount, desc in sample_categories:
        create_res = isolated_client.post(
            "/api/expenses",
            json={
                "amount": amount,
                "category": cat_name,
                "date": today_iso,
                "description": desc,
                "payment_method": "UPI",
            },
        )
        assert create_res.status_code == 201

    page = isolated_client.get("/expenses")
    assert page.status_code == 200
    html = page.get_data(as_text=True)

    # All 6 categories plus "all" must be rendered inside both the chip slider bar and dropdown menu
    for key in ("all", "food", "transport", "entertainment", "shopping", "bills", "health"):
        assert f'data-filter-category="{key}"' in html

    # All duration options must be present
    for period_key in ("all", "today", "yesterday", "this-week", "last-week", "this-month", "last-month", "this-year", "custom"):
        assert f'data-period="{period_key}"' in html


def test_css_no_reveal_clipping_on_open_dropdowns():
    """Reveal wrappers must not clip open menus or trap dropdowns below sibling surfaces."""
    style_css = (ROOT_DIR / "static" / "css" / "style.css").read_text(encoding="utf-8")
    profile_css = (ROOT_DIR / "static" / "css" / "profile.css").read_text(encoding="utf-8")

    # Generic [data-reveal].is-visible clears transform and avoids clip-path; only mask reveals use clip-path
    assert "html.js-motion [data-reveal].is-visible {\n    opacity: 1;\n    transform: none;" in style_css
    assert 'html.js-motion [data-reveal="mask"].is-visible {\n    clip-path: inset(0 0 0 0 round 18px);' in style_css

    # Profile surfaces elevate when a dropdown is open and dropup/scroll rules apply across viewports
    assert ".period-toolbar.has-dropdown-open" in profile_css
    assert ".profile-card.has-dropdown-open" in profile_css
    assert ".sort-dropdown.is-open {\n    z-index: 180;\n}" in profile_css
    assert ".sort-dropdown.is-dropup .sort-menu {" in profile_css
    assert "min(360px," not in profile_css
    # Tablet range (601px-768px) retains interactive sliding pill; tap-only disablement is strictly <= 600px
    assert "@media (max-width: 600px)" in profile_css
    controls_js = (ROOT_DIR / "static" / "js" / "liquid_controls.js").read_text(encoding="utf-8")
    assert 'const MOBILE_TAP_ONLY_QUERY = "(max-width: 600px)";' in controls_js


def test_category_filter_no_fetch_loop_and_scroll_repositioning_in_node():
    """Category filtering never loops /api/profile/overview and open dropdowns adapt on scroll & viewport edges."""
    node_bin = shutil.which("node") or "/opt/homebrew/bin/node"
    if not Path(node_bin).exists():
        pytest.skip("Node.js binary not available")

    js_path = (ROOT_DIR / "static" / "js" / "expenses_manager.js").as_posix()
    script = f"""
const fs = require("fs");
const vm = require("vm");
const assert = require("assert");

const docListeners = {{}};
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
        _innerHTML: opts.innerHTML || "",
        get innerHTML() {{ return el._innerHTML; }},
        set innerHTML(v) {{ el._innerHTML = String(v); if (!v) el.children = []; }},
        classList: makeClassList(opts.classes || []),
        style: {{
            props: {{}},
            setProperty(k, v) {{ this.props[k] = String(v); }},
            getPropertyValue(k) {{ return this.props[k] || ""; }},
            removeProperty(k) {{ delete this.props[k]; }},
        }},
        children: [],
        parentNode: null,
        setAttribute(k, v) {{ attrs[k] = String(v); }},
        getAttribute(k) {{ return k in attrs ? attrs[k] : null; }},
        hasAttribute(k) {{ return k in attrs; }},
        appendChild(c) {{ c.parentNode = el; el.children.push(c); return c; }},
        contains(target) {{
            let cur = target;
            while (cur) {{
                if (cur === el) return true;
                cur = cur.parentNode;
            }}
            return false;
        }},
        closest(sel) {{
            let cur = el;
            while (cur) {{
                if (sel === ".period-toolbar" && cur.classList.contains("period-toolbar")) return cur;
                if (sel === ".profile-card" && cur.classList.contains("profile-card")) return cur;
                if (sel === ".sort-option[data-period]" && cur.classList.contains("sort-option") && cur.hasAttribute("data-period")) return cur;
                if (sel === ".sort-option[data-filter-category]" && cur.classList.contains("sort-option") && cur.hasAttribute("data-filter-category")) return cur;
                cur = cur.parentNode;
            }}
            return null;
        }},
        querySelector(sel) {{ return el.querySelectorAll(sel)[0] || null; }},
        querySelectorAll(sel) {{
            const matches = [];
            const walk = (node) => {{
                (node.children || []).forEach((child) => {{
                    let ok = false;
                    if (sel === ".period-pill[data-period]") ok = child.classList.contains("period-pill") && child.hasAttribute("data-period");
                    else if (sel === ".sort-option[data-period]") ok = child.classList.contains("sort-option") && child.hasAttribute("data-period");
                    else if (sel === ".sort-option[data-filter-category]") ok = child.classList.contains("sort-option") && child.hasAttribute("data-filter-category");
                    else if (sel === ".tx-filter-chip[data-filter-category]") ok = child.classList.contains("tx-filter-chip") && child.hasAttribute("data-filter-category");
                    else if (sel === ".liquid-slider-pill") ok = child.classList.contains("liquid-slider-pill");
                    else if (sel === ".tx-row") ok = child.classList.contains("tx-row");
                    if (ok) matches.push(child);
                    walk(child);
                }});
            }};
            walk(el);
            return matches;
        }},
        getBoundingClientRect() {{
            if (opts.getRect) return opts.getRect();
            return {{ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }};
        }},
        addEventListener(type, fn) {{
            if (!listeners[type]) listeners[type] = [];
            listeners[type].push(fn);
        }},
        dispatchEvent(ev) {{
            let stopped = false;
            ev.target = ev.target || el;
            ev.preventDefault = ev.preventDefault || (() => {{}});
            ev.stopPropagation = () => {{ stopped = true; }};
            let cur = el;
            while (cur) {{
                const map = cur._listeners || {{}};
                (map[ev.type] || []).forEach((fn) => fn(ev));
                if (stopped) break;
                cur = cur.parentNode;
            }}
            if (!stopped && docListeners[ev.type]) {{
                docListeners[ev.type].forEach((fn) => fn(ev));
            }}
        }},
        click() {{ el.dispatchEvent({{ type: "click" }}); }},
        focus() {{ el.focused = true; }},
        _listeners: listeners,
    }};
    return el;
}}

const expensesPage = makeEl("expensesPage", {{
    classes: ["financial-page"],
    attrs: {{ "data-financial-app": "1", "data-default-limit": "50", "data-active-period": "all" }},
}});
const periodToolbar = makeEl("", {{ classes: ["period-toolbar"] }});
const mobilePeriodDropdown = makeEl("mobilePeriodDropdown", {{
    classes: ["sort-dropdown", "mobile-filter-dropdown"],
    getRect: () => ({{ left: 16, top: triggerRect.top, right: 156, bottom: triggerRect.bottom, width: 140, height: triggerRect.bottom - triggerRect.top }}),
}});
let triggerRect = {{ left: 16, top: 100, right: 156, bottom: 144, width: 140, height: 44 }};
let menuRectLeft = 16;
const mobilePeriodTrigger = makeEl("mobilePeriodTrigger", {{
    tagName: "BUTTON",
    attrs: {{ "aria-expanded": "false" }},
    getRect: () => triggerRect,
}});
const mobilePeriodLabel = makeEl("mobilePeriodLabel");
const mobilePeriodMenu = makeEl("mobilePeriodMenu", {{
    classes: ["sort-menu"],
    getRect: () => ({{ left: menuRectLeft, top: triggerRect.bottom + 8, right: menuRectLeft + 240, bottom: triggerRect.bottom + 368, width: 240, height: 360 }}),
}});
mobilePeriodMenu.offsetHeight = 360;
const optAll = makeEl("", {{ tagName: "BUTTON", classes: ["sort-option", "is-selected"], attrs: {{ "data-period": "all" }} }});
const optToday = makeEl("", {{ tagName: "BUTTON", classes: ["sort-option"], attrs: {{ "data-period": "today" }} }});
mobilePeriodMenu.appendChild(optAll);
mobilePeriodMenu.appendChild(optToday);
mobilePeriodDropdown.appendChild(mobilePeriodTrigger);
mobilePeriodDropdown.appendChild(mobilePeriodMenu);
periodToolbar.appendChild(mobilePeriodDropdown);
expensesPage.appendChild(periodToolbar);

let underlyingClicks = 0;
expensesPage.addEventListener("click", () => {{ underlyingClicks += 1; }});

const statExpenseCountBento = makeEl("statExpenseCountBento", {{ textContent: "6 expenses · All time" }});
const recentCard = makeEl("recentTransactionsSection", {{ classes: ["profile-card"] }});
const txTableWrap = makeEl("txTableWrap");
const tbody = makeEl("txTableBody");
const txFilterBar = makeEl("txFilterBar");
const sliderPill = makeEl("", {{ classes: ["liquid-slider-pill"] }});
txFilterBar.appendChild(sliderPill);

const cats = [
    ["all", "All Categories"],
    ["food", "Food & Dining"],
    ["transport", "Transportation"],
    ["entertainment", "Entertainment"],
    ["shopping", "Shopping"],
    ["bills", "Bills & Utilities"],
    ["health", "Healthcare"],
];
const chipEls = cats.map(([k, label], idx) => {{
    const chip = makeEl("", {{
        tagName: "BUTTON",
        classes: idx === 0 ? ["tx-filter-chip", "liquid-slider-option", "is-active"] : ["tx-filter-chip", "liquid-slider-option"],
        textContent: label,
        attrs: {{ "data-filter-category": k, "aria-pressed": idx === 0 ? "true" : "false" }},
    }});
    txFilterBar.appendChild(chip);
    return chip;
}});
cats.slice(1).forEach(([k, label], idx) => {{
    const row = makeEl("", {{
        classes: ["tx-row"],
        attrs: {{
            "data-index": String(idx),
            "data-id": String(idx + 1),
            "data-category-key": k,
            "data-category": label,
            "data-title": label,
            "data-amount": "₹100.00",
            "data-raw-amount": "100",
            "data-date": "Dec 24, 2026",
            "data-iso-date": "2026-12-24",
        }},
    }});
    tbody.appendChild(row);
}});
const txVisibleCount = makeEl("txVisibleCount");
recentCard.appendChild(txFilterBar);
recentCard.appendChild(txTableWrap);
recentCard.appendChild(tbody);
expensesPage.appendChild(recentCard);

const idMap = new Map([
    ["expensesPage", expensesPage],
    ["mobilePeriodDropdown", mobilePeriodDropdown],
    ["mobilePeriodTrigger", mobilePeriodTrigger],
    ["mobilePeriodLabel", mobilePeriodLabel],
    ["mobilePeriodMenu", mobilePeriodMenu],
    ["txFilterBar", txFilterBar],
    ["txTableWrap", txTableWrap],
    ["txTableBody", tbody],
    ["txVisibleCount", txVisibleCount],
    ["statExpenseCountBento", statExpenseCountBento],
    ["recentTransactionsSection", recentCard],
]);

let fetchCount = 0;
const sandbox = {{
    console,
    Math,
    Number,
    String,
    Array,
    Boolean,
    Set,
    Map,
    URLSearchParams,
    AbortController: function () {{ this.abort = () => {{}}; this.signal = {{}}; }},
    performance: {{ now: () => 1000 }},
    window: {{
        innerWidth: 360,
        innerHeight: 800,
        location: {{ search: "", pathname: "/expenses", hash: "" }},
        matchMedia: (q) => ({{ matches: q.includes("600px") }}),
        requestAnimationFrame: (fn) => {{ fn(); return 1; }},
        setTimeout: (fn) => {{ fn(); return 1; }},
        clearTimeout: () => {{}},
        addEventListener: (type, fn) => {{
            if (!winListeners[type]) winListeners[type] = [];
            winListeners[type].push(fn);
        }},
    }},
    document: {{
        readyState: "complete",
        body: makeEl("BODY"),
        createElement: (t) => makeEl("", {{ tagName: t }}),
        getElementById: (id) => idMap.get(id) || null,
        querySelector: (sel) => sel === "[data-financial-app]" ? expensesPage : null,
        querySelectorAll: (sel) => expensesPage.querySelectorAll(sel),
        addEventListener: (type, fn) => {{
            if (!docListeners[type]) docListeners[type] = [];
            docListeners[type].push(fn);
        }},
    }},
    fetch: () => {{
        fetchCount += 1;
        return Promise.resolve({{ ok: true, redirected: false, json: () => Promise.resolve({{}}) }});
    }},
}};
sandbox.window.document = sandbox.document;
vm.runInNewContext(fs.readFileSync({js_path!r}, "utf8"), sandbox);

// 1. Category chip click filters 6 in-memory rows cleanly with ZERO /api/profile/overview loop
chipEls[3].click();
assert.strictEqual(fetchCount, 0, "Client-side category filter should not trigger extra fetch when all period rows are present");
assert.strictEqual(txVisibleCount.textContent, "1 shown");
assert(txFilterBar.querySelectorAll(".tx-filter-chip[data-filter-category]").length === 7, "All 7 chips remain visible");

// 2. Open period dropdown, verify scroll repositioning + left clamping + no click bleed-through + Escape close
menuRectLeft = -40; // simulates overflowing left edge
mobilePeriodTrigger.click();
assert(mobilePeriodDropdown.classList.contains("is-open"));
assert(periodToolbar.classList.contains("has-dropdown-open"));
assert.strictEqual(mobilePeriodMenu.style.getPropertyValue("right"), "auto");
assert.strictEqual(mobilePeriodMenu.style.getPropertyValue("left"), "-4px");

// Scroll page so trigger moves near viewport bottom -> menu flips upward dynamically
triggerRect = {{ left: 16, top: 660, right: 156, bottom: 704, width: 140, height: 44 }};
(winListeners.scroll || []).forEach((fn) => fn({{ type: "scroll" }}));
assert(mobilePeriodDropdown.classList.contains("is-dropup"), "Scrolling trigger near bottom should flip menu to dropup");
assert.strictEqual(mobilePeriodMenu.style.getPropertyValue("max-height"), "588px");

// Click padding inside open menu -> must NOT trigger underlying container
const beforeMenuClicks = underlyingClicks;
mobilePeriodMenu.dispatchEvent({{ type: "click", target: mobilePeriodMenu }});
assert.strictEqual(underlyingClicks, beforeMenuClicks, "Menu click must not trigger underlying card/page handlers");

// Selecting an option also closes menu and must NOT bubble to underlying elements
optToday.click();
assert.strictEqual(underlyingClicks, beforeMenuClicks, "Selecting an option must not bubble click to underlying elements");
assert(!mobilePeriodDropdown.classList.contains("is-open"));
assert(fetchCount === 1, "Selecting Today duration must fetch updated overview once");

// Re-open, then Escape closes and clears temporary placement + parent stacking class
mobilePeriodTrigger.click();
assert(mobilePeriodDropdown.classList.contains("is-open"));
docListeners.keydown.forEach((fn) => fn({{ key: "Escape", preventDefault: () => {{}} }}));
assert(!mobilePeriodDropdown.classList.contains("is-open"));
assert(!periodToolbar.classList.contains("has-dropdown-open"));
assert.strictEqual(mobilePeriodMenu.style.getPropertyValue("left"), "");
"""
    res = subprocess.run([node_bin, "-e", script], capture_output=True, text=True, check=False)
    assert res.returncode == 0, f"Category/scroll regression JS check failed:\nSTDOUT: {res.stdout}\nSTDERR: {res.stderr}"
