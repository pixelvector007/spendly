const fs = require("fs");
const vm = require("vm");
const assert = require("assert");

const jsPath = process.argv[2];

function makeClassList(initial = []) {
    const set = new Set(initial);
    return {
        add: (...cls) => cls.forEach((c) => set.add(c)),
        remove: (...cls) => cls.forEach((c) => set.delete(c)),
        toggle: (c, force) => {
            if (force === undefined) {
                if (set.has(c)) { set.delete(c); return false; }
                set.add(c); return true;
            }
            if (force) set.add(c); else set.delete(c);
            return Boolean(force);
        },
        contains: (c) => set.has(c),
    };
}

function makeStyle() {
    const props = {};
    return {
        setProperty: (k, v) => { props[k] = String(v); },
        getPropertyValue: (k) => props[k] || "",
        removeProperty: (k) => { delete props[k]; },
    };
}

const docListeners = {};
const winListeners = {};
const mqHandlers = [];

function makeEl(id, opts = {}) {
    const listeners = {};
    const attrs = Object.assign({}, opts.attrs || {});
    const el = {
        id: id || "",
        tagName: (opts.tagName || "DIV").toUpperCase(),
        hidden: Boolean(opts.hidden),
        disabled: false,
        value: opts.value || "",
        textContent: opts.textContent || "",
        _innerHTML: "",
        classList: makeClassList(opts.classes || []),
        style: makeStyle(),
        children: [],
        parentNode: null,
        focused: false,
        setAttribute: (k, v) => { attrs[k] = String(v); },
        getAttribute: (k) => (k in attrs ? attrs[k] : null),
        hasAttribute: (k) => k in attrs,
        appendChild: (c) => { c.parentNode = el; el.children.push(c); return c; },
        contains: (target) => {
            if (!target) return false;
            let cur = target;
            while (cur) {
                if (cur === el) return true;
                cur = cur.parentNode;
            }
            return false;
        },
        querySelectorAll: (sel) => {
            const out = [];
            function matches(c) {
                if (sel === ".period-pill[data-period]") return c.classList.contains("period-pill") && c.hasAttribute("data-period");
                if (sel === ".sort-option[data-period]") return c.classList.contains("sort-option") && c.hasAttribute("data-period");
                if (sel === ".sort-option[data-filter-category]") return c.classList.contains("sort-option") && c.hasAttribute("data-filter-category");
                if (sel === ".card-period-option[data-period]") return c.classList.contains("card-period-option") && c.hasAttribute("data-period");
                return false;
            }
            function walk(node) {
                for (const c of node.children) {
                    if (matches(c)) out.push(c);
                    walk(c);
                }
            }
            walk(el);
            return out;
        },
        querySelector: (sel) => {
            if (sel === ".period-pill.is-active") {
                return el.querySelectorAll(".period-pill[data-period]").find((c) => c.classList.contains("is-active")) || null;
            }
            if (sel === '.period-pill[data-period="all"]') {
                return el.querySelectorAll(".period-pill[data-period]").find((c) => c.getAttribute("data-period") === "all") || null;
            }
            return null;
        },
        addEventListener: (ev, fn) => { listeners[ev] = listeners[ev] || []; listeners[ev].push(fn); },
        dispatchEvent: (ev) => {
            const eventObj = Object.assign({
                target: el,
                currentTarget: el,
                _stopped: false,
                _defaultPrevented: false,
                stopPropagation() { this._stopped = true; },
                preventDefault() { this._defaultPrevented = true; },
            }, ev);
            let cur = el;
            while (cur) {
                const list = (cur._listeners && cur._listeners[eventObj.type]) || [];
                list.slice().forEach((fn) => fn(eventObj));
                if (eventObj._stopped) break;
                cur = cur.parentNode;
            }
            if (!eventObj._stopped && docListeners[eventObj.type]) {
                docListeners[eventObj.type].slice().forEach((fn) => fn(eventObj));
            }
            return eventObj;
        },
        focus: () => { el.focused = true; },
        click: () => el.dispatchEvent({ type: "click", detail: 1 }),
        getBoundingClientRect: () => Object.assign(
            { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 },
            typeof opts.getRect === "function" ? opts.getRect() : (opts.rect || {})
        ),
        get offsetHeight() {
            return typeof opts.getHeight === "function" ? opts.getHeight() : (opts.height || 0);
        },
        _listeners: listeners,
    };
    Object.defineProperty(el, "innerHTML", {
        get: () => el._innerHTML,
        set: (v) => { el._innerHTML = String(v); el.children = []; },
    });
    return el;
}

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

const page = makeEl("expensesPage", {
    tagName: "SECTION",
    attrs: { "data-financial-app": "expenses", "data-active-period": "all", "data-default-limit": "50" },
});
const periodSelector = makeEl("periodSelector");
const periodActivePill = makeEl("periodActivePill");
const desktopPills = periods.map(([k, lbl], idx) => {
    const btn = makeEl("", {
        tagName: "BUTTON",
        classes: idx === 0 ? ["period-pill", "is-active"] : ["period-pill"],
        textContent: lbl,
        attrs: { "data-period": k, "aria-pressed": idx === 0 ? "true" : "false" },
    });
    periodSelector.appendChild(btn);
    return btn;
});

const customPeriodForm = makeEl("customPeriodForm", { hidden: true });
const periodStartInput = makeEl("periodStartInput", { tagName: "INPUT" });
const periodEndInput = makeEl("periodEndInput", { tagName: "INPUT" });
const applyCustomPeriodBtn = makeEl("applyCustomPeriodBtn", { tagName: "BUTTON" });

const pagePeriodDropdown = makeEl("mobilePeriodDropdown", { classes: ["sort-dropdown", "mobile-filter-dropdown", "mobile-period-dropdown"] });
const pagePeriodTrigger = makeEl("mobilePeriodTrigger", {
    tagName: "BUTTON",
    classes: ["sort-trigger"],
    attrs: { "aria-expanded": "false" },
    rect: { top: 80, bottom: 124, height: 44, left: 16, right: 176, width: 160 },
});
const pagePeriodLabel = makeEl("mobilePeriodLabel", { tagName: "SPAN", textContent: "All Time" });
const pagePeriodMenu = makeEl("mobilePeriodMenu", { classes: ["sort-menu"], height: 420, rect: { height: 420 } });
const pageOptions = periods.map(([k, lbl], idx) => {
    const opt = makeEl("", {
        tagName: "BUTTON",
        classes: idx === 0 ? ["sort-option", "is-selected"] : ["sort-option"],
        textContent: lbl,
        attrs: { "data-period": k, "aria-selected": idx === 0 ? "true" : "false" },
    });
    pagePeriodMenu.appendChild(opt);
    return opt;
});
pagePeriodTrigger.appendChild(pagePeriodLabel);
pagePeriodDropdown.appendChild(pagePeriodTrigger);
pagePeriodDropdown.appendChild(pagePeriodMenu);

const txCategoryDropdown = makeEl("txCategoryDropdown", { classes: ["sort-dropdown", "mobile-filter-dropdown", "mobile-category-dropdown"] });
const txCategoryTrigger = makeEl("txCategoryTrigger", {
    tagName: "BUTTON",
    classes: ["sort-trigger"],
    attrs: { "aria-expanded": "false" },
    rect: { top: 660, bottom: 704, height: 44, left: 180, right: 340, width: 160 },
});
const txCategoryLabel = makeEl("txCategoryLabel", { tagName: "SPAN", textContent: "All Categories" });
const txCategoryMenu = makeEl("txCategoryMenu", { classes: ["sort-menu"], height: 260, rect: { height: 260 } });
const categoryOptions = [["all", "All Categories"], ["food", "Food & Dining"], ["transport", "Transportation"]].map(([k, lbl], idx) => {
    const opt = makeEl("", {
        tagName: "BUTTON",
        classes: idx === 0 ? ["sort-option", "is-selected"] : ["sort-option"],
        textContent: lbl,
        attrs: { "data-filter-category": k, "aria-selected": idx === 0 ? "true" : "false" },
    });
    txCategoryMenu.appendChild(opt);
    return opt;
});
txCategoryTrigger.appendChild(txCategoryLabel);
txCategoryDropdown.appendChild(txCategoryTrigger);
txCategoryDropdown.appendChild(txCategoryMenu);

const txSortDropdown = makeEl("txSortDropdown", { classes: ["sort-dropdown"] });
const txSortTrigger = makeEl("txSortTrigger", {
    tagName: "BUTTON",
    classes: ["sort-trigger"],
    attrs: { "aria-expanded": "false" },
    rect: { top: 660, bottom: 704, height: 44, left: 16, right: 176, width: 160 },
});
const txSortLabel = makeEl("txSortLabel", { tagName: "SPAN", textContent: "Sort: Newest" });
const txSortMenu = makeEl("txSortMenu", { classes: ["sort-menu"], height: 160, rect: { height: 160 } });
const sortOptions = [["newest", "Newest first"], ["amount-desc", "Highest amount"], ["amount-asc", "Lowest amount"]].map(([k, lbl], idx) => {
    const opt = makeEl("", {
        tagName: "BUTTON",
        classes: idx === 0 ? ["sort-option", "is-selected"] : ["sort-option"],
        textContent: lbl,
        attrs: { "data-sort": k, "aria-selected": idx === 0 ? "true" : "false" },
    });
    txSortMenu.appendChild(opt);
    return opt;
});
txSortTrigger.appendChild(txSortLabel);
txSortDropdown.appendChild(txSortTrigger);
txSortDropdown.appendChild(txSortMenu);

const outsideArea = makeEl("outsideArea");

const idMap = new Map([
    ["expensesPage", page],
    ["periodSelector", periodSelector],
    ["periodActivePill", periodActivePill],
    ["customPeriodForm", customPeriodForm],
    ["periodStartInput", periodStartInput],
    ["periodEndInput", periodEndInput],
    ["applyCustomPeriodBtn", applyCustomPeriodBtn],
    ["mobilePeriodDropdown", pagePeriodDropdown],
    ["mobilePeriodTrigger", pagePeriodTrigger],
    ["mobilePeriodLabel", pagePeriodLabel],
    ["mobilePeriodMenu", pagePeriodMenu],
    ["txCategoryDropdown", txCategoryDropdown],
    ["txCategoryTrigger", txCategoryTrigger],
    ["txCategoryLabel", txCategoryLabel],
    ["txCategoryMenu", txCategoryMenu],
    ["txSortDropdown", txSortDropdown],
    ["txSortTrigger", txSortTrigger],
    ["txSortLabel", txSortLabel],
    ["txSortMenu", txSortMenu],
]);

const fetchCalls = [];

function buildMockOverview(url) {
    const u = new URL("https://spendly.local" + url);
    const p = u.searchParams.get("period") || "all";
    return {
        period: p,
        period_label: "All time",
        start_date: u.searchParams.get("start_date") || "",
        end_date: u.searchParams.get("end_date") || "",
        dominant_category_name: "Food & Dining",
        dominant_category_key: "food",
        dominant_category_share: 100,
        summary: {
            expense_count: 2,
            total_spent: 100,
            formatted_total_spent: "₹100.00",
            avg_expense: 50,
            formatted_avg_expense: "₹50.00",
            top_category_name: "Food & Dining",
        },
        categories: [{ key: "food", category: "Food & Dining", pct: 100, count: 2, formatted_total: "₹100.00" }],
        timeline: [],
        weekly_timeline: [],
        monthly_timeline: [],
        insights: [],
        transactions: [],
        spending_card: {
            period: p,
            period_label: "All time",
            dominant_category_key: "food",
            formatted_total_spent: "₹100.00",
            categories: [{ key: "food", category: "Food & Dining", pct: 100 }],
            slots: [],
        },
    };
}

const sandbox = {
    Math, Number, Array, Object, Boolean, String, Set, Map, RegExp, Date, Promise, URLSearchParams, URL,
    setTimeout: (fn) => { fn(); return 1; },
    clearTimeout: () => {},
    fetch: (url) => {
        fetchCalls.push(url);
        return Promise.resolve({
            ok: true,
            redirected: false,
            json: () => Promise.resolve(buildMockOverview(url)),
        });
    },
    document: {
        readyState: "complete",
        body: makeEl("body"),
        activeElement: null,
        getElementById: (id) => idMap.get(id) || null,
        querySelector: (sel) => (sel === "[data-financial-app]" ? page : null),
        querySelectorAll: () => [],
        createElement: (t) => makeEl("", { tagName: t }),
        addEventListener: (ev, fn) => { docListeners[ev] = docListeners[ev] || []; docListeners[ev].push(fn); },
    },
    window: {
        location: { search: "", pathname: "/expenses", hash: "" },
        innerHeight: 800,
        innerWidth: 390,
        SpendlyMotion: { prefersReducedMotion: () => true },
        SpendlySpendingCard: {
            update: () => {},
            syncActiveFilter: () => {},
            setFilterHandler: () => {},
            setHoverHandler: () => {},
        },
        matchMedia: (q) => ({
            matches: q.includes("max-width: 600px"),
            addEventListener: (_ev, fn) => { mqHandlers.push({ q, fn }); },
        }),
        requestAnimationFrame: (cb) => { cb(0); return 1; },
        setTimeout: (fn) => { fn(); return 1; },
        clearTimeout: () => {},
        addEventListener: (ev, fn) => { winListeners[ev] = winListeners[ev] || []; winListeners[ev].push(fn); },
    },
};
sandbox.window.window = sandbox.window;
sandbox.window.document = sandbox.document;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(jsPath, "utf-8"), sandbox);

(async () => {
    // Initial category sync
    assert.strictEqual(txCategoryLabel.textContent, "All Categories");
    assert.strictEqual(pagePeriodLabel.textContent, "All Time");
    assert.strictEqual(txCategoryTrigger.getAttribute("aria-label"), "Filter category: All Categories");

    // Category dropdown near the bottom flips upward clear of the bottom dock
    txCategoryTrigger.dispatchEvent({ type: "click", detail: 1 });
    assert(txCategoryDropdown.classList.contains("is-open"));
    assert(txCategoryDropdown.classList.contains("is-dropup"));
    assert.strictEqual(txCategoryMenu.style.getPropertyValue("max-height"), "588px");
    categoryOptions[1].dispatchEvent({ type: "click", detail: 1 });
    assert(!txCategoryDropdown.classList.contains("is-open"));
    assert(!txCategoryDropdown.classList.contains("is-dropup"));
    assert.strictEqual(txCategoryMenu.style.getPropertyValue("max-height"), "");
    assert.strictEqual(txCategoryLabel.textContent, "Food & Dining");
    assert.strictEqual(txCategoryTrigger.getAttribute("aria-label"), "Filter category: Food & Dining");
    assert(categoryOptions[1].classList.contains("is-selected"));
    assert.strictEqual(categoryOptions[1].getAttribute("aria-selected"), "true");
    assert(!categoryOptions[0].classList.contains("is-selected"));

    // Open page period dropdown near the top; it stays downward
    pagePeriodTrigger.dispatchEvent({ type: "click", detail: 1 });
    assert(pagePeriodDropdown.classList.contains("is-open"));
    assert(!pagePeriodDropdown.classList.contains("is-dropup"));
    assert.strictEqual(pagePeriodMenu.style.getPropertyValue("max-height"), "");
    assert.strictEqual(pagePeriodTrigger.getAttribute("aria-expanded"), "true");
    assert(pageOptions[0].focused);

    // Selecting Yesterday closes, updates labels, fetches, syncs desktop pills
    pageOptions[2].dispatchEvent({ type: "click", detail: 1 });
    await new Promise((r) => setTimeout(r, 0));
    assert(!pagePeriodDropdown.classList.contains("is-open"));
    assert.strictEqual(pagePeriodLabel.textContent, "Yesterday");
    assert.strictEqual(pageOptions[2].getAttribute("aria-selected"), "true");
    assert(desktopPills[2].classList.contains("is-active"));
    assert(fetchCalls.some((u) => u.includes("period=yesterday")));

    // Selecting Last Week likewise filters and selects the matching desktop pill
    pagePeriodTrigger.dispatchEvent({ type: "click", detail: 1 });
    pageOptions[4].dispatchEvent({ type: "click", detail: 1 });
    await new Promise((r) => setTimeout(r, 0));
    assert(!pagePeriodDropdown.classList.contains("is-open"));
    assert.strictEqual(pagePeriodLabel.textContent, "Last Week");
    assert.strictEqual(pageOptions[4].getAttribute("aria-selected"), "true");
    assert(desktopPills[4].classList.contains("is-active"));
    assert(fetchCalls.some((u) => u.includes("period=last-week")));

    // Selecting This Month closes, updates labels, fetches, syncs desktop pills
    pagePeriodTrigger.dispatchEvent({ type: "click", detail: 1 });
    pageOptions[5].dispatchEvent({ type: "click", detail: 1 });
    await new Promise((r) => setTimeout(r, 0));
    assert(!pagePeriodDropdown.classList.contains("is-open"));
    assert.strictEqual(pagePeriodLabel.textContent, "This Month");
    assert.strictEqual(pageOptions[5].getAttribute("aria-selected"), "true");
    assert(desktopPills[5].classList.contains("is-active"));
    assert(fetchCalls.some((u) => u.includes("period=this-month")));

    // Custom range shows form, applies dates
    pagePeriodTrigger.dispatchEvent({ type: "click", detail: 1 });
    pageOptions[8].dispatchEvent({ type: "click", detail: 1 });
    assert(!pagePeriodDropdown.classList.contains("is-open"));
    assert.strictEqual(pagePeriodLabel.textContent, "Custom Range");
    assert.strictEqual(customPeriodForm.hidden, false);
    assert(customPeriodForm.classList.contains("is-open"));
    periodStartInput.value = "2026-01-01";
    periodEndInput.value = "2026-01-31";
    applyCustomPeriodBtn.dispatchEvent({ type: "click", detail: 1 });
    await new Promise((r) => setTimeout(r, 0));
    assert(fetchCalls.some((u) => u.includes("period=custom") && u.includes("start_date=2026-01-01") && u.includes("end_date=2026-01-31")));

    // Opening sort closes category; sort also flips upward near the dock; outside click closes it
    txCategoryTrigger.dispatchEvent({ type: "click", detail: 1 });
    assert(txCategoryDropdown.classList.contains("is-open"));
    txSortTrigger.dispatchEvent({ type: "click", detail: 1 });
    assert(!txCategoryDropdown.classList.contains("is-open"));
    assert(txSortDropdown.classList.contains("is-open"));
    assert(txSortDropdown.classList.contains("is-dropup"));
    outsideArea.dispatchEvent({ type: "click" });
    assert(!txSortDropdown.classList.contains("is-open"));
    assert(!txSortDropdown.classList.contains("is-dropup"));

    // Keyboard open/navigate/escape on period dropdown
    pagePeriodTrigger.dispatchEvent({ type: "keydown", key: "ArrowDown" });
    assert(pagePeriodDropdown.classList.contains("is-open"));
    pageOptions[0].dispatchEvent({ type: "keydown", key: "ArrowDown" });
    assert(pageOptions[1].focused);
    pageOptions[1].dispatchEvent({ type: "keydown", key: "Escape" });
    assert(!pagePeriodDropdown.classList.contains("is-open"));
    assert(pagePeriodTrigger.focused);

    // Desktop crossing closes
    pagePeriodTrigger.dispatchEvent({ type: "click", detail: 1 });
    assert(pagePeriodDropdown.classList.contains("is-open"));
    mqHandlers.filter((h) => h.q === "(min-width: 601px)").forEach((h) => h.fn({ matches: true }));
    assert(!pagePeriodDropdown.classList.contains("is-open"));

    console.log("ALL OK");
})().catch((err) => {
    console.error(err);
    process.exit(1);
});
