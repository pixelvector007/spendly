(function () {
    "use strict";

    const PALETTE = {
        entertainment: { primary: [175, 82, 222], tint: [210, 142, 248] },
        food: { primary: [255, 149, 0], tint: [255, 186, 74] },
        shopping: { primary: [255, 55, 118], tint: [255, 114, 158] },
        transport: { primary: [10, 132, 255], tint: [78, 168, 255] },
        travel: { primary: [94, 92, 230], tint: [138, 136, 248] },
        health: { primary: [48, 209, 88], tint: [94, 232, 132] },
        education: { primary: [50, 210, 235], tint: [112, 228, 248] },
        bills: { primary: [255, 214, 10], tint: [255, 232, 102] },
        groceries: { primary: [20, 184, 152], tint: [82, 214, 182] },
        "personal-care": { primary: [255, 107, 94], tint: [255, 148, 138] },
        other: { primary: [142, 142, 147], tint: [178, 178, 184] },
        default: { primary: [203, 213, 225], tint: [226, 232, 240] }
    };

    const DARK_PALETTE = {
        entertainment: { primary: [191, 90, 242], tint: [218, 143, 255] },
        food: { primary: [255, 159, 10], tint: [255, 186, 64] },
        shopping: { primary: [255, 55, 95], tint: [255, 100, 130] },
        transport: { primary: [10, 132, 255], tint: [64, 156, 255] },
        travel: { primary: [94, 92, 230], tint: [142, 140, 248] },
        health: { primary: [48, 209, 88], tint: [88, 224, 122] },
        education: { primary: [50, 215, 232], tint: [112, 228, 240] },
        bills: { primary: [255, 214, 10], tint: [255, 227, 77] },
        groceries: { primary: [40, 199, 180], tint: [94, 234, 212] },
        "personal-care": { primary: [255, 107, 94], tint: [255, 148, 138] },
        other: { primary: [142, 142, 147], tint: [174, 174, 178] },
        default: { primary: [142, 142, 147], tint: [174, 174, 178] }
    };

    const CATEGORY_KEY_MAP = {
        food: "food",
        "food & dining": "food",
        "food and dining": "food",
        dining: "food",
        transport: "transport",
        transportation: "transport",
        bills: "bills",
        "bills & utilities": "bills",
        "bills and utilities": "bills",
        utilities: "bills",
        health: "health",
        healthcare: "health",
        entertainment: "entertainment",
        shopping: "shopping",
        education: "education",
        groceries: "groceries",
        grocery: "groceries",
        travel: "travel",
        "personal care": "personal-care",
        "personal-care": "personal-care",
        personal: "personal-care",
        other: "other"
    };

    const ANCHORS = [
        [24, 28],
        [80, 24],
        [32, 82],
        [80, 78],
        [55, 52],
        [52, 16]
    ];

    function clamp(val, min, max) {
        return Math.max(min, Math.min(max, val));
    }

    function isDarkTheme() {
        return document.documentElement && document.documentElement.getAttribute("data-resolved-theme") === "dark";
    }

    function rgba(rgb, alpha) {
        return "rgba(" + Math.round(rgb[0]) + ", " + Math.round(rgb[1]) + ", " + Math.round(rgb[2]) + ", " + Number(alpha.toFixed(3)) + ")";
    }

    function mixOverPearl(rgb, weight, pearl) {
        const base = pearl || [248, 250, 253];
        return [
            Math.round(base[0] * (1 - weight) + rgb[0] * weight),
            Math.round(base[1] * (1 - weight) + rgb[1] * weight),
            Math.round(base[2] * (1 - weight) + rgb[2] * weight)
        ];
    }

    function formatInr(amount) {
        const num = Number(amount || 0);
        return "₹" + num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function escapeHtml(text) {
        const div = document.createElement("div");
        div.textContent = text == null ? "" : String(text);
        return div.innerHTML;
    }

    function normalizeCategoryKey(categoryName) {
        const cleaned = String(categoryName || "").trim().toLowerCase();
        if (!cleaned) return "default";
        return CATEGORY_KEY_MAP[cleaned] || "other";
    }

    function makeSlot(anchorIdx, rgb, alpha, rx, key) {
        const anchor = ANCHORS[anchorIdx] || [50, 50];
        const clampedRx = Math.round(clamp(rx, 0, 96));
        const clampedRy = Math.round(clamp(clampedRx * 1.16, 0, 110));
        return {
            slot: anchorIdx + 1,
            key: key || "default",
            x: anchor[0],
            y: anchor[1],
            rx: clampedRx,
            ry: clampedRy,
            color: rgba(rgb, alpha),
            mid: rgba(rgb, alpha * 0.44),
            alpha: Number(alpha.toFixed(3))
        };
    }

    function computeComposition(rawCategories, options) {
        const opts = options || {};
        const period = opts.period || "all";
        const periodLabel = opts.period_label || opts.periodLabel || "All time";
        const aggregated = {};

        (Array.isArray(rawCategories) ? rawCategories : []).forEach(function (item) {
            const rawCat = String(item.category || "").trim();
            const amount = Number(item.total || item.amount || 0);
            if (!(amount > 0)) return;

            const mapped = item.key || normalizeCategoryKey(rawCat);
            const key = PALETTE[mapped] ? mapped : "other";
            if (!aggregated[key]) {
                aggregated[key] = {
                    key: key,
                    category: rawCat || key.charAt(0).toUpperCase() + key.slice(1),
                    total: amount,
                    count: Number(item.count || 0),
                    topAmount: amount
                };
            } else {
                aggregated[key].total += amount;
                aggregated[key].count += Number(item.count || 0);
                if (amount > aggregated[key].topAmount) {
                    aggregated[key].category = rawCat || aggregated[key].category;
                    aggregated[key].topAmount = amount;
                }
            }
        });

        const totalAmount = Object.keys(aggregated).reduce(function (sum, k) {
            return sum + aggregated[k].total;
        }, 0);

        if (!(totalAmount > 0)) {
            return {
                is_empty: true,
                period: period,
                period_label: periodLabel,
                total_spent: 0,
                formatted_total_spent: opts.formatted_total_spent || formatInr(0),
                dominant_category_key: "default",
                dominant_category_name: null,
                dominant_category_share: 0,
                base_start: "rgba(248, 249, 252, 0.98)",
                base_end: "rgba(235, 239, 246, 0.96)",
                glow_color: "rgba(148, 163, 184, 0.24)",
                dominant_dot: "rgba(100, 116, 139, 0.85)",
                categories: [],
                slots: [
                    makeSlot(0, [203, 213, 225], 0.52, 76, "default"),
                    makeSlot(1, [226, 232, 240], 0.62, 72, "default"),
                    makeSlot(2, [186, 196, 212], 0.36, 62, "default"),
                    makeSlot(3, [241, 245, 249], 0.58, 64, "default"),
                    makeSlot(4, [255, 255, 255], 0.0, 0, "default"),
                    makeSlot(5, [255, 255, 255], 0.0, 0, "default")
                ]
            };
        }

        const ordered = Object.keys(aggregated)
            .map(function (k) {
                return aggregated[k];
            })
            .sort(function (a, b) {
                if (b.total !== a.total) return b.total - a.total;
                return a.category.localeCompare(b.category);
            });

        const groups = ordered.map(function (entry) {
            const share = entry.total / totalAmount;
            return {
                key: entry.key,
                category: entry.category,
                count: entry.count,
                total: Number(entry.total.toFixed(2)),
                share: Number(share.toFixed(4)),
                pct: Number((share * 100).toFixed(1)),
                formatted_total: formatInr(entry.total)
            };
        });

        const dominant = groups[0];
        const domKey = dominant.key;
        const domPalette = PALETTE[domKey] || PALETTE.other;
        const topShare = dominant.share;
        const slotsByAnchor = {};

        if (groups.length === 1) {
            slotsByAnchor[0] = makeSlot(0, domPalette.primary, 0.76, 88, domKey);
            slotsByAnchor[1] = makeSlot(1, domPalette.tint, 0.62, 76, domKey);
            slotsByAnchor[2] = makeSlot(2, domPalette.primary, 0.54, 72, domKey);
            slotsByAnchor[3] = makeSlot(3, domPalette.tint, 0.42, 62, domKey);
        } else {
            const domAlpha = clamp(0.42 + topShare * 0.42, 0.46, 0.8);
            const domRx = clamp(54 + topShare * 42, 56, 94);
            slotsByAnchor[0] = makeSlot(0, domPalette.primary, domAlpha, domRx, domKey);

            if (topShare >= 0.4) {
                const echoAlpha = clamp(0.26 + (topShare - 0.35) * 0.62, 0.28, 0.62);
                const echoRx = clamp(46 + topShare * 34, 48, 78);
                slotsByAnchor[2] = makeSlot(2, domPalette.tint, echoAlpha, echoRx, domKey);
            }

            if (topShare >= 0.68) {
                const secondEchoAlpha = clamp(0.28 + (topShare - 0.6) * 0.72, 0.3, 0.6);
                const echoAnchor = groups.length === 2 ? 1 : 4;
                const echoSize = groups.length === 2 ? 68 : 64;
                slotsByAnchor[echoAnchor] = makeSlot(echoAnchor, domPalette.tint, secondEchoAlpha, echoSize, domKey);
            }

            const preferred = [1, 3, 2, 4, 5];
            const remaining = preferred.filter(function (idx) {
                return !slotsByAnchor[idx];
            });
            groups.slice(1).forEach(function (cat, i) {
                if (i >= remaining.length) return;
                const anchorIdx = remaining[i];
                const catPalette = PALETTE[cat.key] || PALETTE.other;
                const alpha = clamp(0.16 + cat.share * 1.35, 0.18, 0.74);
                const rx = clamp(28 + cat.share * 102, 30, 86);
                slotsByAnchor[anchorIdx] = makeSlot(anchorIdx, catPalette.primary, alpha, rx, cat.key);
            });
        }

        const finalSlots = ANCHORS.map(function (_anchor, idx) {
            return slotsByAnchor[idx] || makeSlot(idx, [255, 255, 255], 0.0, 0, "default");
        });

        const secondaryRgb = groups.length > 1
            ? (PALETTE[groups[1].key] || PALETTE.other).primary
            : domPalette.tint;
        const baseStartRgb = mixOverPearl(domPalette.primary, 0.08 + topShare * 0.06, [250, 251, 254]);
        const baseEndRgb = mixOverPearl(secondaryRgb, 0.07, [238, 241, 247]);

        return {
            is_empty: false,
            period: period,
            period_label: periodLabel,
            total_spent: Number(totalAmount.toFixed(2)),
            formatted_total_spent: opts.formatted_total_spent || formatInr(totalAmount),
            dominant_category_key: domKey,
            dominant_category_name: dominant.category,
            dominant_category_share: dominant.pct,
            base_start: rgba(baseStartRgb, 0.98),
            base_end: rgba(baseEndRgb, 0.96),
            glow_color: rgba(domPalette.primary, clamp(0.18 + topShare * 0.22, 0.2, 0.38)),
            dominant_dot: rgba(domPalette.primary, 0.95),
            categories: groups,
            slots: finalSlots
        };
    }

    function initSpendingCard() {
        const stage = document.getElementById("spendingCardStage");
        const shakeWrap = document.getElementById("spendingCardShake");
        const card = document.getElementById("dynamicSpendingCard");
        const showcase = document.getElementById("spendingCardSection");
        const periodEl = document.getElementById("spendingCardPeriod");
        const totalEl = document.getElementById("spendingCardTotal");
        const dominantTextEl = document.getElementById("spendingCardDominantText");
        const legendEl = document.getElementById("spendingCardLegend");
        const initialScript = document.getElementById("spendingCardInitialData");

        if (!stage || !card) return;

        let activeFilterKey = "all";
        let onLegendClick = null;
        let lastCardData = null;

        function applyVariables(cardData) {
            if (!cardData) return;
            lastCardData = cardData;
            const dark = isDarkTheme();

            stage.setAttribute("data-dominant-category", cardData.dominant_category_key || "default");
            stage.setAttribute("data-empty", cardData.is_empty ? "true" : "false");

            if (dark) {
                const domKey = cardData.dominant_category_key || "default";
                const domPal = DARK_PALETTE[domKey] || DARK_PALETTE.other;
                const groups = Array.isArray(cardData.categories) ? cardData.categories : [];
                const topShare = groups.length ? Number(groups[0].share || 0) : 0;
                const secRgb = groups.length > 1
                    ? (DARK_PALETTE[groups[1].key] || DARK_PALETTE.other).primary
                    : domPal.tint;
                const darkStart = cardData.is_empty
                    ? [28, 28, 30]
                    : mixOverPearl(domPal.primary, 0.14 + topShare * 0.08, [26, 26, 30]);
                const darkEnd = cardData.is_empty
                    ? [22, 22, 24]
                    : mixOverPearl(secRgb, 0.10, [18, 18, 22]);

                stage.style.setProperty("--card-base-start", rgba(darkStart, 0.98));
                stage.style.setProperty("--card-base-end", rgba(darkEnd, 0.96));
                stage.style.setProperty(
                    "--card-glow-color",
                    cardData.is_empty ? "rgba(142, 142, 147, 0.14)" : rgba(domPal.primary, clamp(0.18 + topShare * 0.16, 0.18, 0.34))
                );
                stage.style.setProperty(
                    "--card-dominant-dot",
                    cardData.is_empty ? "rgba(142, 142, 147, 0.85)" : rgba(domPal.primary, 0.98)
                );
            } else {
                stage.style.setProperty("--card-base-start", cardData.base_start || "rgba(248, 249, 252, 0.98)");
                stage.style.setProperty("--card-base-end", cardData.base_end || "rgba(235, 239, 246, 0.96)");
                stage.style.setProperty("--card-glow-color", cardData.glow_color || "rgba(148, 163, 184, 0.24)");
                stage.style.setProperty("--card-dominant-dot", cardData.dominant_dot || "rgba(100, 116, 139, 0.85)");
            }

            const slots = Array.isArray(cardData.slots) ? cardData.slots : [];
            for (let i = 0; i < 6; i += 1) {
                const rawSlot = slots[i] || makeSlot(i, [255, 255, 255], 0, 0, "default");
                let slot = rawSlot;
                if (dark && rawSlot.alpha > 0) {
                    const slotPal = DARK_PALETTE[rawSlot.key] || DARK_PALETTE.other;
                    const slotRgb = i === 1 || i === 3 ? slotPal.tint : slotPal.primary;
                    const darkAlpha = clamp(rawSlot.alpha * 0.72, 0.16, 0.54);
                    slot = {
                        color: rgba(slotRgb, darkAlpha),
                        mid: rgba(slotRgb, darkAlpha * 0.44),
                        rx: rawSlot.rx,
                        ry: rawSlot.ry,
                        x: rawSlot.x,
                        y: rawSlot.y
                    };
                }
                const n = i + 1;
                stage.style.setProperty("--card-g" + n + "-color", slot.color);
                stage.style.setProperty("--card-g" + n + "-mid", slot.mid);
                stage.style.setProperty("--card-g" + n + "-rx", slot.rx + "%");
                stage.style.setProperty("--card-g" + n + "-ry", slot.ry + "%");
                stage.style.setProperty("--card-g" + n + "-x", slot.x + "%");
                stage.style.setProperty("--card-g" + n + "-y", slot.y + "%");
            }
        }

        document.addEventListener("spendly:theme-change", function () {
            if (lastCardData) {
                applyVariables(lastCardData);
            }
        });

        function renderLegend(categories) {
            if (!legendEl) return;
            const list = Array.isArray(categories) ? categories : [];
            if (list.length === 0) {
                legendEl.innerHTML = '<p class="spending-legend-empty">Your spending atmosphere adapts its colors naturally as you log expenses.</p>';
                return;
            }

            legendEl.innerHTML = list.map(function (item) {
                const key = escapeHtml(item.key || "other");
                const name = escapeHtml(item.category);
                const pct = Number(item.pct || 0);
                const isActive = activeFilterKey === item.key;
                return (
                    '<button type="button" class="spending-legend-pill' + (isActive ? " is-active" : "") + '"' +
                    ' data-stagger-item' +
                    ' data-category-filter="' + key + '"' +
                    ' aria-pressed="' + (isActive ? "true" : "false") + '"' +
                    ' title="Filter expenses by ' + name + '">' +
                        '<span class="spending-legend-dot category-dot-' + key + '" aria-hidden="true"></span>' +
                        '<span class="spending-legend-name">' + name + "</span>" +
                        '<span class="spending-legend-pct profile-tabular">' + pct + "%</span>" +
                    "</button>"
                );
            }).join("");

            bindLegendListeners();
            if (window.SpendlyMotion && typeof window.SpendlyMotion.refreshScroll === "function") {
                window.SpendlyMotion.refreshScroll();
            }
        }

        let onLegendHover = null;

        function bindLegendListeners() {
            if (!legendEl) return;
            legendEl.querySelectorAll(".spending-legend-pill[data-category-filter]").forEach(function (pill) {
                const key = pill.getAttribute("data-category-filter") || "all";
                pill.addEventListener("click", function () {
                    if (typeof onLegendClick === "function") {
                        onLegendClick(key);
                    }
                });
                pill.addEventListener("mouseenter", function () {
                    if (typeof onLegendHover === "function") {
                        onLegendHover(key);
                    }
                });
                pill.addEventListener("mouseleave", function () {
                    if (typeof onLegendHover === "function") {
                        onLegendHover(null);
                    }
                });
            });
        }

        function syncActiveFilter(categoryKey) {
            activeFilterKey = categoryKey || "all";
            if (!legendEl) return;
            legendEl.querySelectorAll(".spending-legend-pill[data-category-filter]").forEach(function (pill) {
                const isMatch = pill.getAttribute("data-category-filter") === activeFilterKey;
                pill.classList.toggle("is-active", isMatch);
                pill.setAttribute("aria-pressed", isMatch ? "true" : "false");
            });
        }

        function update(payload, animateTotal) {
            if (!payload) return;
            const cardData = payload.slots ? payload : computeComposition(payload.categories || [], payload);
            applyVariables(cardData);

            if (periodEl) {
                if (window.SpendlyMotion && typeof window.SpendlyMotion.swapText === "function") {
                    window.SpendlyMotion.swapText(periodEl, cardData.period_label || "All time");
                } else {
                    periodEl.textContent = cardData.period_label || "All time";
                }
            }

            const totalText = cardData.formatted_total_spent || formatInr(cardData.total_spent || 0);
            if (totalEl) {
                if (animateTotal && window.SpendlyMotion && typeof window.SpendlyMotion.animateTextValue === "function") {
                    window.SpendlyMotion.animateTextValue(totalEl, totalText);
                } else {
                    totalEl.textContent = totalText;
                }
            }

            if (dominantTextEl) {
                const domLabel = cardData.dominant_category_name
                    ? cardData.dominant_category_name + " · " + cardData.dominant_category_share + "%"
                    : "Neutral · Ready";
                if (window.SpendlyMotion && typeof window.SpendlyMotion.swapText === "function") {
                    window.SpendlyMotion.swapText(dominantTextEl, domLabel);
                } else {
                    dominantTextEl.textContent = domLabel;
                }
            }

            const label = cardData.dominant_category_name
                ? "Dynamic spending visual for " + (cardData.period_label || "All time") + ": total " + totalText + ", led by " + cardData.dominant_category_name + " at " + cardData.dominant_category_share + "%"
                : "Dynamic spending visual for " + (cardData.period_label || "All time") + ": total " + totalText + ", no expenses yet";
            card.setAttribute("aria-label", label);

            renderLegend(cardData.categories);
        }

        function updateFromCategories(categories, options) {
            const computed = computeComposition(categories, options);
            update(computed, true);
            return computed;
        }

        if (initialScript) {
            try {
                const initialData = JSON.parse(initialScript.textContent || "{}");
                applyVariables(initialData);
                bindLegendListeners();
            } catch (_err) {
                /* Keep CSS fallback intact */
            }
        } else {
            bindLegendListeners();
        }

        void stage.offsetWidth;
        window.requestAnimationFrame(function () {
            stage.classList.add("is-animated");
        });

        function isReducedMotion() {
            return Boolean(
                (window.SpendlyMotion &&
                    typeof window.SpendlyMotion.prefersReducedMotion === "function" &&
                    window.SpendlyMotion.prefersReducedMotion()) ||
                    (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches)
            );
        }

        const reducedMotion = isReducedMotion();
        const finePointer = window.matchMedia && window.matchMedia("(pointer: fine)").matches;

        if (finePointer && !reducedMotion) {
            let rafId = null;
            let nextState = {
                tiltX: 0,
                tiltY: 0,
                shiftX: 0,
                shiftY: 0,
                lightX: 26,
                lightY: 20
            };

            function commitPointerFrame() {
                card.style.setProperty("--card-tilt-x", nextState.tiltX.toFixed(2) + "deg");
                card.style.setProperty("--card-tilt-y", nextState.tiltY.toFixed(2) + "deg");
                card.style.setProperty("--card-shift-x", nextState.shiftX.toFixed(2) + "px");
                card.style.setProperty("--card-shift-y", nextState.shiftY.toFixed(2) + "px");
                card.style.setProperty("--card-light-x", nextState.lightX.toFixed(1) + "%");
                card.style.setProperty("--card-light-y", nextState.lightY.toFixed(1) + "%");
                rafId = null;
            }

            function schedulePointerFrame() {
                if (!rafId) {
                    rafId = window.requestAnimationFrame(commitPointerFrame);
                }
            }

            card.addEventListener("pointerenter", function () {
                card.classList.add("is-tilting");
            });

            card.addEventListener("pointermove", function (event) {
                const rect = card.getBoundingClientRect();
                if (!rect.width || !rect.height) return;
                const nx = clamp((event.clientX - rect.left) / rect.width, 0, 1);
                const ny = clamp((event.clientY - rect.top) / rect.height, 0, 1);
                const cx = nx - 0.5;
                const cy = ny - 0.5;

                nextState.tiltY = cx * 8.4;
                nextState.tiltX = -cy * 7.2;
                nextState.shiftX = -cx * 14;
                nextState.shiftY = -cy * 10;
                nextState.lightX = nx * 100;
                nextState.lightY = ny * 100;
                schedulePointerFrame();
            });

            function resetPointer() {
                card.classList.remove("is-tilting");
                nextState.tiltX = 0;
                nextState.tiltY = 0;
                nextState.shiftX = 0;
                nextState.shiftY = 0;
                nextState.lightX = 26;
                nextState.lightY = 20;
                schedulePointerFrame();
            }

            card.addEventListener("pointerleave", resetPointer);
            card.addEventListener("pointercancel", resetPointer);
            card.addEventListener("blur", resetPointer);
        }

        /* ------------------------------------------------------------------ */
        /* Device Motion Shake Detection, Permissions & Spring Physics        */
        /* ------------------------------------------------------------------ */

        const MOTION_PERM_STORAGE_KEY = "spendly_motion_permission";
        const parsedStageThreshold = parseFloat(stage.getAttribute("data-shake-threshold") || "");
        const shakeTarget = shakeWrap || card;
        const shakeConfig = {
            threshold: Number.isFinite(parsedStageThreshold) && parsedStageThreshold > 0 ? parsedStageThreshold : 3.6,
            impulseThreshold: 6.4,
            requiredPeaks: 2,
            windowMs: 560,
            cooldownMs: 240,
            gravityTimeConstSec: 0.55,
            maxDurationMs: 840
        };

        const ua = (typeof navigator !== "undefined" && navigator.userAgent) ? navigator.userAgent : "";
        const isAppleTouchDevice = /iPad|iPhone|iPod/.test(ua) ||
            (typeof navigator !== "undefined" && navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
        const isTouchOrMobile = Boolean(
            isAppleTouchDevice ||
            /Android|Mobile/i.test(ua) ||
            (window.matchMedia && window.matchMedia("(pointer: coarse)").matches) ||
            (typeof navigator !== "undefined" && navigator.maxTouchPoints > 0)
        );
        const hasDeviceMotionApi = typeof window !== "undefined" && "DeviceMotionEvent" in window;
        const requiresExplicitPermission = Boolean(
            hasDeviceMotionApi &&
            window.DeviceMotionEvent &&
            typeof window.DeviceMotionEvent.requestPermission === "function"
        );

        let shakeRafId = null;
        let lastShakeAt = 0;
        let motionBound = false;
        let hasMotionStream = false;
        let destroyed = false;
        let permissionInFlight = false;
        let permissionDecidedThisPage = false;
        let gravity = null;
        let lastGravityTs = 0;
        let prevAccel = null;
        let warmSamples = 0;
        let peaks = [];
        let domObserver = null;
        let motionChipEl = null;
        let deniedChipTimer = null;

        const diagnostics = {
            apiSupported: hasDeviceMotionApi,
            isSecureContext: Boolean(window.isSecureContext),
            requiresPermissionApi: requiresExplicitPermission,
            permissionStatus: "initializing",
            listenerActive: false,
            eventCount: 0,
            sourceType: "none",
            accelX: 0,
            accelY: 0,
            accelZ: 0,
            magnitude: 0,
            peakMagnitude: 0,
            threshold: shakeConfig.threshold,
            detectedShakes: 0,
            animationTriggers: 0,
            lastError: ""
        };

        const spring = {
            active: false,
            startedAt: 0,
            durationMs: 780,
            amp: 1.0,
            dirX: 1,
            dirY: -1,
            carryX: 0,
            carryY: 0,
            carryRot: 0,
            carryScaleOffset: 0,
            carryTiltX: 0,
            carryTiltY: 0,
            x: 0,
            y: 0,
            rot: 0,
            scale: 1,
            tiltX: 0,
            tiltY: 0
        };

        function getNowMs() {
            return typeof performance !== "undefined" && typeof performance.now === "function"
                ? performance.now()
                : Date.now();
        }

        function readStoredMotionPermission() {
            try {
                return window.sessionStorage ? window.sessionStorage.getItem(MOTION_PERM_STORAGE_KEY) : null;
            } catch (_err) {
                return null;
            }
        }

        function writeStoredMotionPermission(state) {
            try {
                if (window.sessionStorage) {
                    window.sessionStorage.setItem(MOTION_PERM_STORAGE_KEY, state);
                }
            } catch (_err) {
                /* Ignore storage errors in private browsing */
            }
        }

        function getDiagnosisSummary() {
            if (!diagnostics.apiSupported) {
                return diagnostics.isSecureContext ? "2. Browser unsupported" : "2. HTTPS required (insecure context)";
            }
            if (isReducedMotion()) {
                return "Disabled (prefers-reduced-motion)";
            }
            if (diagnostics.permissionStatus === "denied" || diagnostics.permissionStatus === "error") {
                return "1. Permission denied/blocked";
            }
            if (!diagnostics.listenerActive) {
                return "1. Awaiting user permission tap";
            }
            if (diagnostics.eventCount === 0) {
                return "3. Listener active — waiting for motion events";
            }
            if (diagnostics.detectedShakes === 0) {
                return diagnostics.peakMagnitude < shakeConfig.threshold * 0.5
                    ? "Receiving calm data — shake harder/test peak"
                    : "5. Peaks near threshold (" + diagnostics.peakMagnitude.toFixed(1) + "/" + shakeConfig.threshold.toFixed(1) + ")";
            }
            return diagnostics.animationTriggers > 0 ? "Healthy (shake + animation active)" : "6. Card animation blocked";
        }

        function ensureMotionChip() {
            if (motionChipEl || !showcase || !isTouchOrMobile) return;
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "spending-motion-chip";
            btn.id = "spendingMotionChip";
            btn.textContent = "Tap to enable card motion";
            btn.addEventListener("click", onUserActivationClick);
            const anchor = document.getElementById("spendingCardLegend");
            if (anchor && anchor.parentNode === showcase) {
                showcase.insertBefore(btn, anchor);
            } else {
                showcase.appendChild(btn);
            }
            motionChipEl = btn;
        }

        function removeMotionChip() {
            if (deniedChipTimer) {
                window.clearTimeout(deniedChipTimer);
                deniedChipTimer = null;
            }
            if (!motionChipEl) return;
            motionChipEl.removeEventListener("click", onUserActivationClick);
            if (motionChipEl.parentNode) {
                motionChipEl.parentNode.removeChild(motionChipEl);
            }
            motionChipEl = null;
        }

        function resetShakeVisuals() {
            if (shakeRafId) {
                window.cancelAnimationFrame(shakeRafId);
                shakeRafId = null;
            }
            spring.active = false;
            spring.x = 0;
            spring.y = 0;
            spring.rot = 0;
            spring.scale = 1;
            spring.tiltX = 0;
            spring.tiltY = 0;
            spring.carryX = 0;
            spring.carryY = 0;
            spring.carryRot = 0;
            spring.carryScaleOffset = 0;
            spring.carryTiltX = 0;
            spring.carryTiltY = 0;

            shakeTarget.classList.remove("is-shaking");
            card.classList.remove("is-shaking");
            stage.classList.remove("is-shaking");
            if (showcase) showcase.classList.remove("is-shaking");
            shakeTarget.style.removeProperty("--card-shake-x");
            shakeTarget.style.removeProperty("--card-shake-y");
            shakeTarget.style.removeProperty("--card-shake-rot");
            shakeTarget.style.removeProperty("--card-shake-scale");
            shakeTarget.style.removeProperty("--card-shake-tilt-x");
            shakeTarget.style.removeProperty("--card-shake-tilt-y");
            card.style.removeProperty("--card-shake-energy");
            card.style.removeProperty("--card-shake-shadow-x");
            card.style.removeProperty("--card-shake-shadow-y");
            stage.style.removeProperty("--card-shake-energy");

            if (!card.classList.contains("is-tilting")) {
                card.style.setProperty("--card-shift-x", "0px");
                card.style.setProperty("--card-shift-y", "0px");
                card.style.setProperty("--card-light-x", "26%");
                card.style.setProperty("--card-light-y", "20%");
            }
        }

        function stepShakeSpring(now) {
            if (!spring.active || destroyed || !card.isConnected || document.visibilityState === "hidden" || isReducedMotion()) {
                resetShakeVisuals();
                return;
            }

            const elapsed = Math.max(0, now - spring.startedAt);
            const durationMs = spring.durationMs || 780;
            const u = clamp(elapsed / durationMs, 0, 1);

            if (u >= 1) {
                resetShakeVisuals();
                return;
            }

            /* Fast attack snap into immediate jump + sharp tilt, followed by decaying counter-swings */
            const attack = 1 - Math.exp(-u / 0.024);
            const envelope = attack * Math.pow(Math.cos(u * Math.PI * 0.5), 1.28);
            const oscMain = Math.sin(u * Math.PI * 4.5);
            const oscTiltY = Math.sin(u * Math.PI * 4.5 + 0.16);
            const oscTiltX = Math.sin(u * Math.PI * 3.8 + 0.35);

            const amp = spring.amp;
            const scaleBias = Math.min(amp, 1.06);
            const scaleWave = oscMain >= 0
                ? (0.041 * oscMain * envelope * scaleBias)
                : (0.068 * oscMain * envelope * scaleBias);

            /* Blend smoothly from any prior interruption displacement over the first 95ms */
            const carryFade = elapsed < 95 ? (1 - elapsed / 95) * (1 - elapsed / 95) : 0;

            const rawX = (spring.dirX * 44.5 * amp * oscMain * envelope) + (spring.carryX * carryFade);
            const rawY = (-19.5 * amp * oscMain * envelope) + (spring.carryY * carryFade);
            const rawRot = (spring.dirX * 24.8 * amp * oscMain * envelope) + (spring.carryRot * carryFade);
            const rawScale = 1 + scaleWave + (spring.carryScaleOffset * carryFade);
            const rawTiltY = (spring.dirX * 12.8 * amp * oscTiltY * envelope) + (spring.carryTiltY * carryFade);
            const rawTiltX = (spring.dirY * 12.4 * amp * oscTiltX * envelope) + (spring.carryTiltX * carryFade);

            spring.x = clamp(rawX, -45, 45);
            spring.y = clamp(rawY, -20, 20);
            spring.rot = clamp(rawRot, -25, 25);
            spring.scale = clamp(rawScale, 0.94, 1.04);
            spring.tiltY = clamp(rawTiltY, -12, 12);
            spring.tiltX = clamp(rawTiltX, -12, 12);

            const energy = clamp(
                Math.max(Math.abs(spring.rot) / 18, Math.abs(spring.x) / 34, Math.abs(spring.tiltY) / 10),
                0,
                1
            );

            shakeTarget.style.setProperty("--card-shake-x", spring.x.toFixed(2) + "px");
            shakeTarget.style.setProperty("--card-shake-y", spring.y.toFixed(2) + "px");
            shakeTarget.style.setProperty("--card-shake-rot", spring.rot.toFixed(2) + "deg");
            shakeTarget.style.setProperty("--card-shake-scale", spring.scale.toFixed(4));
            shakeTarget.style.setProperty("--card-shake-tilt-x", spring.tiltX.toFixed(2) + "deg");
            shakeTarget.style.setProperty("--card-shake-tilt-y", spring.tiltY.toFixed(2) + "deg");
            card.style.setProperty("--card-shake-energy", energy.toFixed(3));
            card.style.setProperty("--card-shake-shadow-x", clamp(-spring.x * 0.38, -18, 18).toFixed(1) + "px");
            card.style.setProperty("--card-shake-shadow-y", clamp(24 - spring.y * 0.45 + energy * 16, 12, 48).toFixed(1) + "px");
            stage.style.setProperty("--card-shake-energy", energy.toFixed(3));

            if (!card.classList.contains("is-tilting")) {
                const shiftX = clamp(-spring.tiltY * 1.4 - spring.x * 0.35, -22, 22);
                const shiftY = clamp(spring.tiltX * 1.2 - spring.y * 0.35, -16, 16);
                const lightX = clamp(28 + spring.tiltY * 4.2 + spring.x * 1.1, 4, 96);
                const lightY = clamp(22 - spring.tiltX * 4.0 + spring.y * 1.2, 4, 92);
                card.style.setProperty("--card-shift-x", shiftX.toFixed(2) + "px");
                card.style.setProperty("--card-shift-y", shiftY.toFixed(2) + "px");
                card.style.setProperty("--card-light-x", lightX.toFixed(1) + "%");
                card.style.setProperty("--card-light-y", lightY.toFixed(1) + "%");
            }

            shakeRafId = window.requestAnimationFrame(stepShakeSpring);
        }

        function triggerShake(options) {
            if (destroyed || !card.isConnected || isReducedMotion() || document.visibilityState === "hidden") {
                return false;
            }

            const opts = options || {};
            const now = getNowMs();

            if (!opts.ignoreCooldown && now - lastShakeAt < shakeConfig.cooldownMs) {
                return false;
            }

            lastShakeAt = now;
            const rawIntensity = Number.isFinite(opts.intensity) ? opts.intensity : shakeConfig.threshold + 10.5;

            /* Direct intensity response: gentle (~0.62) -> moderate (~1.00) -> hard (1.14) */
            const computedAmp = opts.subtleAck
                ? 0.45
                : clamp(0.58 + (rawIntensity - shakeConfig.threshold) * 0.048, 0.58, 1.14);

            const dirX = opts.x && Math.abs(opts.x) > 0.35 ? (opts.x >= 0 ? 1 : -1) : (spring.dirX === 1 ? -1 : 1);
            const dirY = opts.y && Math.abs(opts.y) > 0.35 ? (opts.y >= 0 ? 1 : -1) : -1;

            if (spring.active) {
                spring.carryX = spring.x;
                spring.carryY = spring.y;
                spring.carryRot = spring.rot;
                spring.carryScaleOffset = spring.scale - 1;
                spring.carryTiltX = spring.tiltX;
                spring.carryTiltY = spring.tiltY;
                spring.amp = clamp(Math.max(spring.amp * 0.94, computedAmp), 0.58, 1.14);
            } else {
                spring.carryX = 0;
                spring.carryY = 0;
                spring.carryRot = 0;
                spring.carryScaleOffset = 0;
                spring.carryTiltX = 0;
                spring.carryTiltY = 0;
                spring.amp = computedAmp;
            }

            spring.active = true;
            spring.startedAt = now;
            spring.durationMs = clamp(680 + spring.amp * 105, 680, shakeConfig.maxDurationMs);
            spring.dirX = dirX;
            spring.dirY = dirY;

            if (showcase) showcase.classList.add("is-shaking");
            shakeTarget.classList.add("is-shaking");
            card.classList.add("is-shaking");
            stage.classList.add("is-shaking");

            diagnostics.animationTriggers += 1;

            if (!shakeRafId) {
                shakeRafId = window.requestAnimationFrame(stepShakeSpring);
            }
            return true;
        }

        function onDeviceMotion(event) {
            if (destroyed || !card.isConnected || isReducedMotion() || document.visibilityState === "hidden") {
                return;
            }

            const now = getNowMs();
            let ax = null;
            let ay = null;
            let az = null;

            const pureAcc = extractValidVector(event.acceleration);
            const gravAcc = extractValidVector(event.accelerationIncludingGravity);
            const pureNonZero = pureAcc && (Math.abs(pureAcc.x) > 0.04 || Math.abs(pureAcc.y) > 0.04 || Math.abs(pureAcc.z) > 0.04);

            if (pureNonZero || (pureAcc && !gravAcc)) {
                diagnostics.sourceType = "acceleration";
                ax = pureAcc.x;
                ay = pureAcc.y;
                az = pureAcc.z;
            } else if (gravAcc) {
                diagnostics.sourceType = "accelerationIncludingGravity";
                if (!gravity) {
                    gravity = { x: gravAcc.x, y: gravAcc.y, z: gravAcc.z };
                    lastGravityTs = now;
                    prevAccel = { x: 0, y: 0, z: 0 };
                    warmSamples = 1;
                    diagnostics.eventCount += 1;
                    return;
                }
                const dtSec = clamp((now - (lastGravityTs || now)) / 1000, 0.005, 0.25);
                lastGravityTs = now;
                const alpha = Math.exp(-dtSec / shakeConfig.gravityTimeConstSec);
                gravity.x = alpha * gravity.x + (1 - alpha) * gravAcc.x;
                gravity.y = alpha * gravity.y + (1 - alpha) * gravAcc.y;
                gravity.z = alpha * gravity.z + (1 - alpha) * gravAcc.z;
                ax = gravAcc.x - gravity.x;
                ay = gravAcc.y - gravity.y;
                az = gravAcc.z - gravity.z;
            }

            if (ax === null || ay === null || az === null) return;

            diagnostics.eventCount += 1;
            if (!hasMotionStream) {
                hasMotionStream = true;
                diagnostics.permissionStatus = "granted";
                removeMotionChip();
                unbindTapPermissionListeners();
            }

            if (warmSamples < 1) {
                prevAccel = { x: ax, y: ay, z: az };
                warmSamples += 1;
                return;
            }

            const linearMag = Math.hypot(ax, ay, az);
            const jerkMag = prevAccel
                ? Math.hypot(ax - prevAccel.x, ay - prevAccel.y, az - prevAccel.z)
                : 0;
            prevAccel = { x: ax, y: ay, z: az };

            const effectiveMag = Math.max(linearMag, linearMag * 0.6 + jerkMag * 0.4);
            diagnostics.accelX = ax;
            diagnostics.accelY = ay;
            diagnostics.accelZ = az;
            diagnostics.magnitude = effectiveMag;
            if (effectiveMag > diagnostics.peakMagnitude) {
                diagnostics.peakMagnitude = effectiveMag;
            }

            if (effectiveMag < shakeConfig.threshold) {
                return;
            }

            peaks = peaks.filter(function (p) {
                return now - p.ts <= shakeConfig.windowMs;
            });

            const lastPeak = peaks.length ? peaks[peaks.length - 1] : null;
            const reversedStroke = Boolean(
                lastPeak &&
                ((ax * lastPeak.x < -6) || (ay * lastPeak.y < -6) || (az * lastPeak.z < -6))
            );
            if (!lastPeak || now - lastPeak.ts >= 45 || reversedStroke) {
                peaks.push({ ts: now, x: ax, y: ay, z: az });
            }

            if (peaks.length >= shakeConfig.requiredPeaks || effectiveMag >= shakeConfig.impulseThreshold) {
                peaks = [];
                diagnostics.detectedShakes += 1;
                triggerShake({
                    x: ax,
                    y: ay,
                    intensity: effectiveMag
                });
            }
        }

        function extractValidVector(vec) {
            if (!vec) return null;
            const fx = Number.isFinite(vec.x);
            const fy = Number.isFinite(vec.y);
            const fz = Number.isFinite(vec.z);
            if ((fx ? 1 : 0) + (fy ? 1 : 0) + (fz ? 1 : 0) < 2) return null;
            return { x: fx ? vec.x : 0, y: fy ? vec.y : 0, z: fz ? vec.z : 0 };
        }

        function bindMotionListener() {
            if (motionBound || destroyed || isReducedMotion() || !hasDeviceMotionApi) {
                return false;
            }
            window.addEventListener("devicemotion", onDeviceMotion, { passive: true });
            motionBound = true;
            diagnostics.listenerActive = true;
            return true;
        }

        function unbindMotionListener() {
            if (!motionBound) return;
            window.removeEventListener("devicemotion", onDeviceMotion);
            motionBound = false;
            diagnostics.listenerActive = false;
        }

        function unbindTapPermissionListeners() {
            card.removeEventListener("click", onUserActivationClick);
        }

        function handlePermissionGranted(withAckShaker) {
            permissionDecidedThisPage = true;
            diagnostics.permissionStatus = "granted";
            diagnostics.lastError = "";
            writeStoredMotionPermission("granted");
            unbindTapPermissionListeners();
            removeMotionChip();
            bindMotionListener();
            if (withAckShaker) {
                triggerShake({ intensity: shakeConfig.threshold + 2, subtleAck: true });
            }
        }

        function handlePermissionDenied(errMsg) {
            permissionDecidedThisPage = true;
            diagnostics.permissionStatus = errMsg ? "error" : "denied";
            diagnostics.lastError = errMsg || "";
            writeStoredMotionPermission("denied");
            unbindTapPermissionListeners();
            unbindMotionListener();
            if (motionChipEl) {
                motionChipEl.textContent = "Motion permission denied";
                motionChipEl.classList.add("is-denied");
                motionChipEl.disabled = true;
                deniedChipTimer = window.setTimeout(removeMotionChip, 2600);
            }
        }

        /* MUST be invoked synchronously inside a click call stack for iOS Safari WebKit gesture validation */
        function requestMotionPermissionSync(withAckShaker) {
            if (destroyed || !hasDeviceMotionApi) {
                diagnostics.permissionStatus = "unsupported";
                return Promise.resolve("unsupported");
            }
            if (!window.isSecureContext) {
                diagnostics.permissionStatus = "insecure-context";
                diagnostics.lastError = "Requires HTTPS or localhost";
                return Promise.resolve("insecure-context");
            }
            if (!requiresExplicitPermission) {
                handlePermissionGranted(false);
                return Promise.resolve("granted");
            }
            if (readStoredMotionPermission() === "denied" || (permissionDecidedThisPage && diagnostics.permissionStatus === "denied")) {
                return Promise.resolve("denied");
            }
            if (permissionInFlight) {
                return Promise.resolve("pending");
            }

            permissionInFlight = true;
            let reqPromise;
            try {
                reqPromise = window.DeviceMotionEvent.requestPermission();
            } catch (syncErr) {
                permissionInFlight = false;
                const msg = syncErr && syncErr.message ? syncErr.message : String(syncErr || "Blocked");
                handlePermissionDenied(msg);
                return Promise.resolve("error");
            }

            return Promise.resolve(reqPromise)
                .then(function (result) {
                    permissionInFlight = false;
                    if (result === "granted") {
                        handlePermissionGranted(Boolean(withAckShaker));
                        return "granted";
                    }
                    handlePermissionDenied("");
                    return "denied";
                })
                .catch(function (asyncErr) {
                    permissionInFlight = false;
                    const msg = asyncErr && asyncErr.message ? asyncErr.message : String(asyncErr || "Rejected");
                    handlePermissionDenied(msg);
                    return "error";
                });
        }

        function onUserActivationClick() {
            requestMotionPermissionSync(true);
        }

        function onVisibilityChange() {
            if (document.visibilityState === "hidden") {
                resetShakeVisuals();
            }
        }

        function destroyMotion() {
            if (destroyed) return;
            destroyed = true;
            resetShakeVisuals();
            unbindTapPermissionListeners();
            removeMotionChip();
            unbindMotionListener();
            document.removeEventListener("visibilitychange", onVisibilityChange);
            window.removeEventListener("pagehide", destroyMotion);
            if (domObserver) {
                domObserver.disconnect();
                domObserver = null;
            }
        }

        if (reducedMotion) {
            diagnostics.permissionStatus = "reduced-motion";
        } else if (!hasDeviceMotionApi) {
            diagnostics.permissionStatus = window.isSecureContext ? "unsupported" : "insecure-context";
            diagnostics.lastError = window.isSecureContext ? "" : "HTTPS required for DeviceMotionEvent";
        } else {
            const cachedPerm = readStoredMotionPermission();

            if (!requiresExplicitPermission) {
                diagnostics.permissionStatus = "granted";
                bindMotionListener();
            } else if (cachedPerm === "denied") {
                diagnostics.permissionStatus = "denied";
            } else if (!isAppleTouchDevice && navigator.permissions && typeof navigator.permissions.query === "function") {
                /* On Android/Chromium where requestPermission exists cleanly, silently check if already granted */
                diagnostics.permissionStatus = "checking";
                navigator.permissions.query({ name: "accelerometer" }).then(function (permObj) {
                    if (destroyed) return;
                    if (permObj && permObj.state === "granted") {
                        handlePermissionGranted(false);
                    } else if (permObj && permObj.state === "denied") {
                        handlePermissionDenied("");
                    } else {
                        diagnostics.permissionStatus = "prompt-required";
                        ensureMotionChip();
                        card.addEventListener("click", onUserActivationClick, { passive: true });
                    }
                }).catch(function () {
                    if (destroyed) return;
                    diagnostics.permissionStatus = "prompt-required";
                    ensureMotionChip();
                    card.addEventListener("click", onUserActivationClick, { passive: true });
                });
            } else {
                /* On iOS Safari: DO NOT auto-request or attach listener until user gesture grants permission */
                diagnostics.permissionStatus = "prompt-required";
                ensureMotionChip();
                card.addEventListener("click", onUserActivationClick, { passive: true });
            }

            document.addEventListener("visibilitychange", onVisibilityChange);
            window.addEventListener("pagehide", destroyMotion);

            if (stage.parentNode && typeof MutationObserver !== "undefined") {
                domObserver = new MutationObserver(function () {
                    if (!card.isConnected) {
                        destroyMotion();
                    }
                });
                domObserver.observe(stage.parentNode, { childList: true });
            }
        }

        window.SpendlySpendingCard = {
            update: update,
            updateFromCategories: updateFromCategories,
            computeComposition: computeComposition,
            syncActiveFilter: syncActiveFilter,
            configureShake: function (opts) {
                if (!opts || typeof opts !== "object") return Object.assign({}, shakeConfig);
                if (Number.isFinite(opts.threshold) && opts.threshold > 0) {
                    shakeConfig.threshold = opts.threshold;
                    diagnostics.threshold = opts.threshold;
                }
                if (Number.isFinite(opts.impulseThreshold) && opts.impulseThreshold > 0) {
                    shakeConfig.impulseThreshold = opts.impulseThreshold;
                }
                if (Number.isFinite(opts.requiredPeaks) && opts.requiredPeaks >= 1) {
                    shakeConfig.requiredPeaks = Math.round(opts.requiredPeaks);
                }
                if (Number.isFinite(opts.windowMs) && opts.windowMs > 0) {
                    shakeConfig.windowMs = opts.windowMs;
                }
                if (Number.isFinite(opts.cooldownMs) && opts.cooldownMs >= 0) {
                    shakeConfig.cooldownMs = opts.cooldownMs;
                }
                return Object.assign({}, shakeConfig);
            },
            getShakeConfig: function () {
                return Object.assign({}, shakeConfig);
            },
            getMotionDiagnostics: function () {
                return Object.assign({ summary: getDiagnosisSummary() }, diagnostics);
            },
            triggerShake: triggerShake,
            requestMotionPermission: requestMotionPermissionSync,
            destroyMotion: destroyMotion,
            setFilterHandler: function (fn) {
                onLegendClick = fn;
            },
            setHoverHandler: function (fn) {
                onLegendHover = fn;
            }
        };
    }

    if (document.getElementById("spendingCardStage")) {
        initSpendingCard();
    } else if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initSpendingCard);
    } else {
        initSpendingCard();
    }
})();
