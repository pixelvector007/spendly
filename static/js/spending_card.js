(function () {
    "use strict";

    const PALETTE = {
        entertainment: { primary: [244, 63, 148], tint: [232, 121, 200] },
        food: { primary: [251, 126, 36], tint: [253, 174, 88] },
        shopping: { primary: [245, 178, 26], tint: [253, 214, 78] },
        transport: { primary: [56, 134, 246], tint: [112, 178, 252] },
        travel: { primary: [20, 184, 152], tint: [82, 214, 172] },
        health: { primary: [239, 68, 68], tint: [251, 124, 118] },
        education: { primary: [91, 82, 238], tint: [138, 132, 248] },
        bills: { primary: [139, 92, 246], tint: [180, 142, 252] },
        groceries: { primary: [22, 163, 74], tint: [74, 222, 128] },
        "personal-care": { primary: [14, 165, 233], tint: [103, 232, 249] },
        other: { primary: [122, 130, 146], tint: [168, 176, 190] },
        default: { primary: [203, 213, 225], tint: [226, 232, 240] }
    };

    const DARK_PALETTE = {
        entertainment: { primary: [217, 140, 140], tint: [228, 166, 166] },
        food: { primary: [233, 185, 110], tint: [240, 198, 134] },
        shopping: { primary: [167, 180, 194], tint: [196, 205, 214] },
        transport: { primary: [91, 185, 155], tint: [120, 204, 169] },
        travel: { primary: [43, 181, 131], tint: [74, 224, 168] },
        health: { primary: [240, 128, 128], tint: [245, 160, 160] },
        education: { primary: [182, 194, 206], tint: [210, 219, 227] },
        bills: { primary: [138, 151, 165], tint: [167, 180, 194] },
        groceries: { primary: [52, 211, 153], tint: [74, 224, 168] },
        "personal-care": { primary: [201, 169, 134], tint: [219, 193, 164] },
        other: { primary: [104, 115, 125], tint: [161, 170, 178] },
        default: { primary: [167, 180, 194], tint: [196, 205, 214] }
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
            if (rawCat.toLowerCase() === "income") return;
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
                    ? [23, 28, 32]
                    : mixOverPearl(domPal.primary, 0.08 + topShare * 0.05, [23, 28, 32]);
                const darkEnd = cardData.is_empty
                    ? [17, 21, 25]
                    : mixOverPearl(secRgb, 0.06, [17, 21, 25]);

                stage.style.setProperty("--card-base-start", rgba(darkStart, 0.98));
                stage.style.setProperty("--card-base-end", rgba(darkEnd, 0.96));
                stage.style.setProperty(
                    "--card-glow-color",
                    cardData.is_empty ? "rgba(104, 115, 125, 0.16)" : rgba(domPal.primary, clamp(0.14 + topShare * 0.14, 0.14, 0.28))
                );
                stage.style.setProperty(
                    "--card-dominant-dot",
                    cardData.is_empty ? "rgba(161, 170, 178, 0.85)" : rgba(domPal.primary, 0.96)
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
                    const darkAlpha = clamp(rawSlot.alpha * 0.56, 0.08, 0.42);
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
                    ' title="Filter transactions by ' + name + '">' +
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

        const reducedMotion = window.SpendlyMotion && window.SpendlyMotion.prefersReducedMotion();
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

        window.SpendlySpendingCard = {
            update: update,
            updateFromCategories: updateFromCategories,
            computeComposition: computeComposition,
            syncActiveFilter: syncActiveFilter,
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
