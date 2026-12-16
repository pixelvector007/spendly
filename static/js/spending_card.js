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
        const card = document.getElementById("dynamicSpendingCard");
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
        /* Device Motion Shake Detection & Spring-Harmonic Card Physics       */
        /* ------------------------------------------------------------------ */

        const MOTION_PERM_STORAGE_KEY = "spendly_motion_permission";
        const parsedStageThreshold = parseFloat(stage.getAttribute("data-shake-threshold") || "");
        const shakeConfig = {
            threshold: Number.isFinite(parsedStageThreshold) && parsedStageThreshold > 0 ? parsedStageThreshold : 12.5,
            impulseThreshold: 19.5,
            requiredPeaks: 2,
            windowMs: 420,
            cooldownMs: 950,
            gravityAlpha: 0.82,
            maxDurationMs: 1150
        };

        let shakeRafId = null;
        let lastShakeAt = 0;
        let motionBound = false;
        let hasMotionStream = false;
        let destroyed = false;
        let permissionInFlight = false;
        let permissionDecided = false;
        let gravity = null;
        let prevAccel = null;
        let warmSamples = 0;
        let peakTimestamps = [];
        let domObserver = null;

        const spring = {
            active: false,
            startedAt: 0,
            lastTs: 0,
            x: 0,
            y: 0,
            rot: 0,
            tiltX: 0,
            tiltY: 0,
            vx: 0,
            vy: 0,
            vRot: 0,
            vTiltX: 0,
            vTiltY: 0
        };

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
                /* Ignore storage quota/privacy mode failures */
            }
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
            spring.tiltX = 0;
            spring.tiltY = 0;
            spring.vx = 0;
            spring.vy = 0;
            spring.vRot = 0;
            spring.vTiltX = 0;
            spring.vTiltY = 0;

            card.classList.remove("is-shaking");
            stage.classList.remove("is-shaking");
            card.style.removeProperty("--card-shake-x");
            card.style.removeProperty("--card-shake-y");
            card.style.removeProperty("--card-shake-rot");
            card.style.removeProperty("--card-shake-tilt-x");
            card.style.removeProperty("--card-shake-tilt-y");
            card.style.removeProperty("--card-shake-energy");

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

            const elapsed = now - spring.startedAt;
            const rawDt = spring.lastTs ? (now - spring.lastTs) / 1000 : 1 / 60;
            spring.lastTs = now;
            const frameDt = clamp(rawDt, 0.004, 0.032);
            const subSteps = 2;
            const dt = frameDt / subSteps;

            /* Slightly underdamped physical card springs at subtly staggered frequencies */
            const kX = 240;
            const cX = 13.4;
            const kY = 305;
            const cY = 15.2;
            const kRot = 265;
            const cRot = 13.8;
            const kTilt = 230;
            const cTilt = 13.2;

            for (let s = 0; s < subSteps; s += 1) {
                const ax = -kX * spring.x - cX * spring.vx;
                const ay = -kY * spring.y - cY * spring.vy;
                const aRot = -kRot * spring.rot - cRot * spring.vRot;
                const aTiltX = -kTilt * spring.tiltX - cTilt * spring.vTiltX;
                const aTiltY = -kTilt * spring.tiltY - cTilt * spring.vTiltY;

                spring.vx += ax * dt;
                spring.vy += ay * dt;
                spring.vRot += aRot * dt;
                spring.vTiltX += aTiltX * dt;
                spring.vTiltY += aTiltY * dt;

                spring.x += spring.vx * dt;
                spring.y += spring.vy * dt;
                spring.rot += spring.vRot * dt;
                spring.tiltX += spring.vTiltX * dt;
                spring.tiltY += spring.vTiltY * dt;
            }

            const energy = clamp(
                Math.hypot(spring.x / 5.5, spring.rot / 1.65, spring.tiltY / 3.8),
                0,
                1
            );

            card.style.setProperty("--card-shake-x", spring.x.toFixed(2) + "px");
            card.style.setProperty("--card-shake-y", spring.y.toFixed(2) + "px");
            card.style.setProperty("--card-shake-rot", spring.rot.toFixed(2) + "deg");
            card.style.setProperty("--card-shake-tilt-x", spring.tiltX.toFixed(2) + "deg");
            card.style.setProperty("--card-shake-tilt-y", spring.tiltY.toFixed(2) + "deg");
            card.style.setProperty("--card-shake-energy", energy.toFixed(3));

            if (!card.classList.contains("is-tilting")) {
                const shiftX = clamp(-spring.tiltY * 1.15 - spring.x * 0.25, -10, 10);
                const shiftY = clamp(spring.tiltX * 0.95 - spring.y * 0.25, -8, 8);
                const lightX = clamp(26 + spring.tiltY * 4.8 + spring.x * 1.4, 8, 92);
                const lightY = clamp(20 - spring.tiltX * 4.2 + spring.y * 1.5, 8, 88);
                card.style.setProperty("--card-shift-x", shiftX.toFixed(2) + "px");
                card.style.setProperty("--card-shift-y", shiftY.toFixed(2) + "px");
                card.style.setProperty("--card-light-x", lightX.toFixed(1) + "%");
                card.style.setProperty("--card-light-y", lightY.toFixed(1) + "%");
            }

            const settled =
                elapsed >= 180 &&
                Math.abs(spring.x) < 0.045 &&
                Math.abs(spring.vx) < 0.28 &&
                Math.abs(spring.y) < 0.045 &&
                Math.abs(spring.vy) < 0.28 &&
                Math.abs(spring.rot) < 0.025 &&
                Math.abs(spring.vRot) < 0.16 &&
                Math.abs(spring.tiltY) < 0.05 &&
                Math.abs(spring.vTiltY) < 0.25;

            if (settled || elapsed >= shakeConfig.maxDurationMs) {
                resetShakeVisuals();
                return;
            }

            shakeRafId = window.requestAnimationFrame(stepShakeSpring);
        }

        function triggerShake(options) {
            if (destroyed || !card.isConnected || isReducedMotion() || document.visibilityState === "hidden") {
                return false;
            }

            const opts = options || {};
            const now = typeof performance !== "undefined" && typeof performance.now === "function"
                ? performance.now()
                : Date.now();

            /* Enforce cooldown and prevent overlapping shake stacks */
            if (!opts.ignoreCooldown && (spring.active || now - lastShakeAt < shakeConfig.cooldownMs)) {
                return false;
            }

            lastShakeAt = now;
            const rawIntensity = Number.isFinite(opts.intensity) ? opts.intensity : shakeConfig.threshold + 4;
            const strength = clamp(0.68 + (rawIntensity - shakeConfig.threshold) / 18, 0.62, 1.25);
            const dirX = opts.x && Math.abs(opts.x) > 0.4 ? (opts.x >= 0 ? 1 : -1) : 1;
            const dirY = opts.y && Math.abs(opts.y) > 0.4 ? (opts.y >= 0 ? 1 : -1) : -1;

            spring.active = true;
            spring.startedAt = now;
            spring.lastTs = now;
            spring.x = 0;
            spring.y = 0;
            spring.rot = 0;
            spring.tiltX = 0;
            spring.tiltY = 0;
            spring.vx = dirX * 92 * strength;
            spring.vy = dirY * 38 * strength;
            spring.vRot = dirX * 29 * strength;
            spring.vTiltX = -dirY * 42 * strength;
            spring.vTiltY = dirX * 64 * strength;

            card.classList.add("is-shaking");
            stage.classList.add("is-shaking");

            if (!shakeRafId) {
                shakeRafId = window.requestAnimationFrame(stepShakeSpring);
            }
            return true;
        }

        function onDeviceMotion(event) {
            if (destroyed || !card.isConnected || isReducedMotion() || document.visibilityState === "hidden") {
                return;
            }

            let ax = null;
            let ay = null;
            let az = null;

            const acc = event.acceleration;
            if (
                acc &&
                Number.isFinite(acc.x) &&
                Number.isFinite(acc.y) &&
                Number.isFinite(acc.z)
            ) {
                ax = acc.x;
                ay = acc.y;
                az = acc.z;
            } else {
                const accG = event.accelerationIncludingGravity;
                if (
                    accG &&
                    Number.isFinite(accG.x) &&
                    Number.isFinite(accG.y) &&
                    Number.isFinite(accG.z)
                ) {
                    if (!gravity) {
                        gravity = { x: accG.x, y: accG.y, z: accG.z };
                        prevAccel = { x: 0, y: 0, z: 0 };
                        warmSamples = 1;
                        return;
                    }
                    const alpha = shakeConfig.gravityAlpha;
                    gravity.x = alpha * gravity.x + (1 - alpha) * accG.x;
                    gravity.y = alpha * gravity.y + (1 - alpha) * accG.y;
                    gravity.z = alpha * gravity.z + (1 - alpha) * accG.z;
                    ax = accG.x - gravity.x;
                    ay = accG.y - gravity.y;
                    az = accG.z - gravity.z;
                }
            }

            if (ax === null || ay === null || az === null) return;
            if (!hasMotionStream) {
                hasMotionStream = true;
                unbindCardPermissionPrompt();
            }

            /* Discard initial sensor settle frame so mounting/calibration does not trigger a spike */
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

            const effectiveMag = Math.max(linearMag, linearMag * 0.55 + jerkMag * 0.45);
            if (effectiveMag < shakeConfig.threshold) {
                return;
            }

            const now = typeof performance !== "undefined" && typeof performance.now === "function"
                ? performance.now()
                : Date.now();

            peakTimestamps = peakTimestamps.filter(function (ts) {
                return now - ts <= shakeConfig.windowMs;
            });

            /* Avoid counting consecutive sub-frames of the same half-cycle as multiple peaks */
            const lastPeakTs = peakTimestamps.length ? peakTimestamps[peakTimestamps.length - 1] : 0;
            if (!lastPeakTs || now - lastPeakTs >= 55) {
                peakTimestamps.push(now);
            }

            if (peakTimestamps.length >= shakeConfig.requiredPeaks || effectiveMag >= shakeConfig.impulseThreshold) {
                peakTimestamps = [];
                triggerShake({
                    x: ax,
                    y: ay,
                    intensity: effectiveMag
                });
            }
        }

        function bindMotionListener() {
            if (motionBound || destroyed || isReducedMotion() || typeof window.DeviceMotionEvent === "undefined") {
                return false;
            }
            window.addEventListener("devicemotion", onDeviceMotion, { passive: true });
            motionBound = true;
            return true;
        }

        function unbindCardPermissionPrompt() {
            card.removeEventListener("click", onCardInteractionRequestPermission);
        }

        function requestMotionPermission() {
            if (destroyed || typeof window.DeviceMotionEvent === "undefined") {
                return Promise.resolve("unsupported");
            }
            if (typeof window.DeviceMotionEvent.requestPermission !== "function") {
                bindMotionListener();
                return Promise.resolve("granted");
            }

            const cached = readStoredMotionPermission();
            if (cached === "denied" || permissionDecided) {
                return Promise.resolve(cached || "denied");
            }
            if (permissionInFlight) {
                return Promise.resolve("pending");
            }

            permissionInFlight = true;
            return Promise.resolve()
                .then(function () {
                    return window.DeviceMotionEvent.requestPermission();
                })
                .then(function (result) {
                    const state = result === "granted" ? "granted" : "denied";
                    permissionInFlight = false;
                    permissionDecided = true;
                    writeStoredMotionPermission(state);
                    unbindCardPermissionPrompt();
                    if (state === "granted") {
                        bindMotionListener();
                    } else if (motionBound) {
                        window.removeEventListener("devicemotion", onDeviceMotion);
                        motionBound = false;
                    }
                    return state;
                })
                .catch(function () {
                    permissionInFlight = false;
                    return "error";
                });
        }

        function onCardInteractionRequestPermission() {
            requestMotionPermission();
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
            unbindCardPermissionPrompt();
            if (motionBound) {
                window.removeEventListener("devicemotion", onDeviceMotion);
                motionBound = false;
            }
            document.removeEventListener("visibilitychange", onVisibilityChange);
            window.removeEventListener("pagehide", destroyMotion);
            if (domObserver) {
                domObserver.disconnect();
                domObserver = null;
            }
        }

        if (!reducedMotion && typeof window.DeviceMotionEvent !== "undefined") {
            const requiresExplicitPermission = typeof window.DeviceMotionEvent.requestPermission === "function";
            const cachedPerm = readStoredMotionPermission();

            if (cachedPerm !== "denied") {
                bindMotionListener();
                if (requiresExplicitPermission && cachedPerm !== "granted") {
                    card.addEventListener("click", onCardInteractionRequestPermission, { passive: true });
                }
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
            triggerShake: triggerShake,
            requestMotionPermission: requestMotionPermission,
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
