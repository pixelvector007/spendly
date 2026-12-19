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

    function parseCssColor(value) {
        if (!value) return null;
        const match = /^rgba?\(\s*([+-]?\d*\.?\d+)\s*[,\s]\s*([+-]?\d*\.?\d+)\s*[,\s]\s*([+-]?\d*\.?\d+)(?:\s*[,/]\s*([+-]?\d*\.?\d+))?\s*\)$/i.exec(String(value).trim());
        if (!match) return null;
        return {
            r: Number(match[1]),
            g: Number(match[2]),
            b: Number(match[3]),
            a: match[4] !== undefined ? Number(match[4]) : 1
        };
    }

    function rgbToHsl(r, g, b) {
        const rn = clamp(r, 0, 255) / 255;
        const gn = clamp(g, 0, 255) / 255;
        const bn = clamp(b, 0, 255) / 255;
        const max = Math.max(rn, gn, bn);
        const min = Math.min(rn, gn, bn);
        const l = (max + min) / 2;
        let h = 0;
        let s = 0;
        if (max !== min) {
            const d = max - min;
            s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
            if (max === rn) {
                h = (gn - bn) / d + (gn < bn ? 6 : 0);
            } else if (max === gn) {
                h = (bn - rn) / d + 2;
            } else {
                h = (rn - gn) / d + 4;
            }
            h /= 6;
        }
        return { h: h, s: s, l: l };
    }

    function hslToRgb(h, s, l) {
        if (s <= 0.0001) {
            const gray = Math.round(clamp(l, 0, 1) * 255);
            return { r: gray, g: gray, b: gray };
        }
        const hue = ((h % 1) + 1) % 1;
        const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
        const p = 2 * l - q;
        function channel(t) {
            let tt = t;
            if (tt < 0) tt += 1;
            if (tt > 1) tt -= 1;
            if (tt < 1 / 6) return p + (q - p) * 6 * tt;
            if (tt < 1 / 2) return q;
            if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
            return p;
        }
        return {
            r: Math.round(clamp(channel(hue + 1 / 3), 0, 1) * 255),
            g: Math.round(clamp(channel(hue), 0, 1) * 255),
            b: Math.round(clamp(channel(hue - 1 / 3), 0, 1) * 255)
        };
    }

    // Sample the six radial card slots at a normalized card point (u, v).
    // The mesh is inset -12%, so visible card coordinates map into (0.12 .. 0.88) of the mesh.
    function sampleRadialSlots(slots, u, v) {
        const mx = (u + 0.12) / 1.24;
        const my = (v + 0.12) / 1.24;
        let premR = 0;
        let premG = 0;
        let premB = 0;
        let accA = 0;

        for (let i = slots.length - 1; i >= 0; i -= 1) {
            const slot = slots[i];
            if (!slot || !(slot.a > 0.004) || !(slot.rx > 0) || !(slot.ry > 0)) continue;
            const nx = (mx - slot.x / 100) / (slot.rx / 100);
            const ny = (my - slot.y / 100) / (slot.ry / 100);
            const d = Math.sqrt(nx * nx + ny * ny);
            if (d >= 1) continue;
            let a;
            if (d <= 0.44) {
                a = slot.a * (1 - 0.56 * (d / 0.44));
            } else {
                a = slot.a * 0.44 * (1 - (d - 0.44) / 0.56);
            }
            if (!(a > 0)) continue;
            premR = premR * (1 - a) + slot.r * a;
            premG = premG * (1 - a) + slot.g * a;
            premB = premB * (1 - a) + slot.b * a;
            accA = a + accA * (1 - a);
        }

        if (accA <= 0) return { r: 0, g: 0, b: 0, a: 0 };
        return {
            r: premR / accA,
            g: premG / accA,
            b: premB / accA,
            a: accA
        };
    }

    function sampleBaseGradientColor(baseStart, baseEnd, u, v) {
        const start = baseStart || { r: 248, g: 249, b: 252, a: 1 };
        const end = baseEnd || { r: 235, g: 239, b: 246, a: 1 };
        // Approximate the 135deg linear base over the card's ~2:1 aspect ratio.
        const t = clamp((u * 2 + v) / 3, 0, 1);
        return {
            r: start.r + (end.r - start.r) * t,
            g: start.g + (end.g - start.g) * t,
            b: start.b + (end.b - start.b) * t
        };
    }

    // Build four independent edge colour sequences by sampling the actual card gradient
    // along each edge. Shared inset corner samples keep adjacent edges colour-matched.
    function buildEdgeGlowMapping(options) {
        const opts = options || {};
        const slots = Array.isArray(opts.slots) ? opts.slots : [];
        const dark = Boolean(opts.dark);
        const isEmpty = Boolean(opts.isEmpty);
        const strength = isEmpty ? (dark ? 0.44 : 0.40) : (dark ? 0.80 : 0.72);
        const inset = 0.06;
        const stopCount = 5;
        const edgeDefs = [
            { name: "top", point: function (t) { return [inset + t * (1 - 2 * inset), inset]; } },
            { name: "right", point: function (t) { return [1 - inset, inset + t * (1 - 2 * inset)]; } },
            { name: "bottom", point: function (t) { return [inset + t * (1 - 2 * inset), 1 - inset]; } },
            { name: "left", point: function (t) { return [inset, inset + t * (1 - 2 * inset)]; } }
        ];
        const mapping = {};

        edgeDefs.forEach(function (edge) {
            const stops = [];
            for (let i = 0; i < stopCount; i += 1) {
                const t = stopCount > 1 ? i / (stopCount - 1) : 0;
                const point = edge.point(t);
                const local = sampleRadialSlots(slots, point[0], point[1]);
                let rgb;
                if (local.a > 0.012) {
                    rgb = [local.r, local.g, local.b];
                } else if (isEmpty) {
                    rgb = [148, 163, 184];
                } else {
                    const base = sampleBaseGradientColor(opts.baseStart, opts.baseEnd, point[0], point[1]);
                    rgb = [base.r, base.g, base.b];
                }

                const hsl = rgbToHsl(rgb[0], rgb[1], rgb[2]);
                const sat = isEmpty
                    ? clamp(hsl.s * 0.75 + 0.03, 0.03, 0.14)
                    : clamp(hsl.s * 1.28 + 0.12, 0.28, 0.86);
                const light = isEmpty
                    ? clamp(hsl.l + (0.62 - hsl.l) * 0.3, 0.50, 0.72)
                    : clamp(hsl.l + (0.60 - hsl.l) * 0.5, 0.52, 0.70);
                const finalRgb = hslToRgb(hsl.h, sat, light);
                const presence = isEmpty ? 0.30 : Math.max(local.a, 0.12);
                const alpha = clamp((0.26 + presence * 0.96) * strength, 0.10, 0.80);
                stops.push(rgba([finalRgb.r, finalRgb.g, finalRgb.b], alpha));
            }
            mapping[edge.name] = stops;
        });

        return mapping;
    }

    function initSpendingCard() {
        const stage = document.getElementById("spendingCardStage");
        const gyroWrap = document.getElementById("spendingCardGyro");
        const shakeWrap = document.getElementById("spendingCardShake");
        const card = document.getElementById("dynamicSpendingCard");
        const showcase = document.getElementById("spendingCardSection");
        const glowEl = document.getElementById("spendingCardGlow");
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
            const slots = Array.isArray(cardData.slots) ? cardData.slots : [];
            const resolvedSlots = [];
            const baseGradient = { start: null, end: null };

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

                const darkStartCss = rgba(darkStart, 0.98);
                const darkEndCss = rgba(darkEnd, 0.96);
                baseGradient.start = darkStartCss;
                baseGradient.end = darkEndCss;

                stage.style.setProperty("--card-base-start", darkStartCss);
                stage.style.setProperty("--card-base-end", darkEndCss);
                stage.style.setProperty(
                    "--card-glow-color",
                    cardData.is_empty ? "rgba(142, 142, 147, 0.14)" : rgba(domPal.primary, clamp(0.18 + topShare * 0.16, 0.18, 0.34))
                );
                stage.style.setProperty(
                    "--card-dominant-dot",
                    cardData.is_empty ? "rgba(142, 142, 147, 0.85)" : rgba(domPal.primary, 0.98)
                );

                for (let i = 0; i < 6; i += 1) {
                    const rawSlot = slots[i] || makeSlot(i, [255, 255, 255], 0, 0, "default");
                    let slot = rawSlot;
                    let resolvedSlot;
                    if (rawSlot.alpha > 0) {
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
                        resolvedSlot = {
                            r: slotRgb[0],
                            g: slotRgb[1],
                            b: slotRgb[2],
                            a: darkAlpha,
                            rx: Number.isFinite(rawSlot.rx) ? rawSlot.rx : 0,
                            ry: Number.isFinite(rawSlot.ry) ? rawSlot.ry : 0,
                            x: Number.isFinite(rawSlot.x) ? rawSlot.x : 50,
                            y: Number.isFinite(rawSlot.y) ? rawSlot.y : 50
                        };
                    } else {
                        const parsedSlot = parseCssColor(rawSlot.color);
                        resolvedSlot = {
                            r: parsedSlot ? parsedSlot.r : 255,
                            g: parsedSlot ? parsedSlot.g : 255,
                            b: parsedSlot ? parsedSlot.b : 255,
                            a: 0,
                            rx: Number.isFinite(rawSlot.rx) ? rawSlot.rx : 0,
                            ry: Number.isFinite(rawSlot.ry) ? rawSlot.ry : 0,
                            x: Number.isFinite(rawSlot.x) ? rawSlot.x : 50,
                            y: Number.isFinite(rawSlot.y) ? rawSlot.y : 50
                        };
                    }
                    resolvedSlots.push(resolvedSlot);
                    const n = i + 1;
                    stage.style.setProperty("--card-g" + n + "-color", slot.color);
                    stage.style.setProperty("--card-g" + n + "-mid", slot.mid);
                    stage.style.setProperty("--card-g" + n + "-rx", slot.rx + "%");
                    stage.style.setProperty("--card-g" + n + "-ry", slot.ry + "%");
                    stage.style.setProperty("--card-g" + n + "-x", slot.x + "%");
                    stage.style.setProperty("--card-g" + n + "-y", slot.y + "%");
                }
            } else {
                const domKey = cardData.dominant_category_key || "default";
                const domPal = PALETTE[domKey] || PALETTE.other;
                const groups = Array.isArray(cardData.categories) ? cardData.categories : [];
                const topShare = groups.length ? Number(groups[0].share || 0) : 0;
                const secondaryRgb = groups.length > 1
                    ? (PALETTE[groups[1].key] || PALETTE.other).primary
                    : domPal.tint;
                const lightStart = cardData.is_empty
                    ? [248, 249, 252]
                    : mixOverPearl(domPal.primary, 0.08 + topShare * 0.06, [250, 251, 254]);
                const lightEnd = cardData.is_empty
                    ? [235, 239, 246]
                    : mixOverPearl(secondaryRgb, 0.07, [238, 241, 247]);

                // Light mode consumes the same dynamic base, glow, and radial slot data
                // as dark mode so spending composition drives the card in both themes.
                const lightStartCss = cardData.base_start || rgba(lightStart, 0.98);
                const lightEndCss = cardData.base_end || rgba(lightEnd, 0.96);
                baseGradient.start = lightStartCss;
                baseGradient.end = lightEndCss;
                stage.style.setProperty("--card-base-start", lightStartCss);
                stage.style.setProperty("--card-base-end", lightEndCss);
                stage.style.setProperty(
                    "--card-glow-color",
                    cardData.glow_color || (cardData.is_empty
                        ? "rgba(148, 163, 184, 0.24)"
                        : rgba(domPal.primary, clamp(0.18 + topShare * 0.22, 0.20, 0.38)))
                );
                stage.style.setProperty("--card-dominant-dot", cardData.dominant_dot || "rgba(100, 116, 139, 0.85)");

                for (let i = 0; i < 6; i += 1) {
                    const rawSlot = slots[i] || makeSlot(i, [255, 255, 255], 0, 0, "default");
                    const slotKey = rawSlot.key || domKey || "default";
                    const slotPal = PALETTE[slotKey] || PALETTE.other;
                    const fallbackRgb = i === 1 || i === 3 ? slotPal.tint : slotPal.primary;
                    const slotAlpha = Number(rawSlot.alpha || 0);
                    const slotColor = rawSlot.color || rgba(fallbackRgb, slotAlpha);
                    const slotMid = rawSlot.mid || rgba(fallbackRgb, slotAlpha * 0.44);
                    const slotRx = Number.isFinite(rawSlot.rx) ? rawSlot.rx : 0;
                    const slotRy = Number.isFinite(rawSlot.ry) ? rawSlot.ry : 0;
                    const slotX = Number.isFinite(rawSlot.x) ? rawSlot.x : 50;
                    const slotY = Number.isFinite(rawSlot.y) ? rawSlot.y : 50;
                    const parsedSlot = parseCssColor(slotColor);
                    const slotRgb = parsedSlot ? [parsedSlot.r, parsedSlot.g, parsedSlot.b] : fallbackRgb;
                    resolvedSlots.push({
                        r: slotRgb[0],
                        g: slotRgb[1],
                        b: slotRgb[2],
                        a: parsedSlot ? parsedSlot.a : slotAlpha,
                        rx: slotRx,
                        ry: slotRy,
                        x: slotX,
                        y: slotY
                    });

                    const n = i + 1;
                    stage.style.setProperty("--card-g" + n + "-color", slotColor);
                    stage.style.setProperty("--card-g" + n + "-mid", slotMid);
                    stage.style.setProperty("--card-g" + n + "-rx", slotRx + "%");
                    stage.style.setProperty("--card-g" + n + "-ry", slotRy + "%");
                    stage.style.setProperty("--card-g" + n + "-x", slotX + "%");
                    stage.style.setProperty("--card-g" + n + "-y", slotY + "%");
                }
            }

            if (glowEl) {
                const edgeMapping = buildEdgeGlowMapping({
                    slots: resolvedSlots,
                    baseStart: parseCssColor(baseGradient.start),
                    baseEnd: parseCssColor(baseGradient.end),
                    isEmpty: Boolean(cardData.is_empty),
                    dark: dark
                });
                ["top", "right", "bottom", "left"].forEach(function (edge) {
                    const edgeColors = edgeMapping[edge] || [];
                    for (let i = 0; i < edgeColors.length; i += 1) {
                        glowEl.style.setProperty("--card-edge-" + edge + "-" + (i + 1), edgeColors[i]);
                    }
                });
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

        let cleanupPointerTilt = null;
        let pointerGlowX = 0;
        let pointerGlowY = 0;
        let pointerEnergy = 0;

        if (!reducedMotion) {
            const POINTER_TILT_Y_DEG = 6.2;
            const POINTER_TILT_X_DEG = 5.0;
            const POINTER_SMOOTH_RATE = 12.5;
            const POINTER_SHIFT_X_PX = 10;
            const POINTER_SHIFT_Y_PX = 6;
            const POINTER_MESH_SCALE = 1.03;
            const REST_STATE = {
                tiltX: 0,
                tiltY: 0,
                shiftX: 0,
                shiftY: 0,
                lightPx: 0,
                lightPy: 0,
                meshScale: 1,
                energy: 0,
                glowX: 0,
                glowY: 0
            };
            let rafId = null;
            let lastTs = 0;
            let isPointerInside = false;
            const pointerBox = { w: 0, h: 0 };
            const curState = Object.assign({}, REST_STATE);
            const nextState = Object.assign({}, REST_STATE);

            function applyPointerState() {
                card.style.setProperty("--card-tilt-x", curState.tiltX.toFixed(2) + "deg");
                card.style.setProperty("--card-tilt-y", curState.tiltY.toFixed(2) + "deg");
                card.style.setProperty("--card-shift-x", curState.shiftX.toFixed(2) + "px");
                card.style.setProperty("--card-shift-y", curState.shiftY.toFixed(2) + "px");
                card.style.setProperty("--card-light-px", curState.lightPx.toFixed(1) + "px");
                card.style.setProperty("--card-light-py", curState.lightPy.toFixed(1) + "px");
                card.style.setProperty("--card-mesh-scale", curState.meshScale.toFixed(4));
                stage.style.setProperty("--card-pointer-energy", curState.energy.toFixed(3));
                pointerGlowX = curState.glowX;
                pointerGlowY = curState.glowY;
                pointerEnergy = curState.energy;
                syncDirectionalGlow();
            }

            function clearPointerVars() {
                card.style.removeProperty("--card-tilt-x");
                card.style.removeProperty("--card-tilt-y");
                card.style.removeProperty("--card-shift-x");
                card.style.removeProperty("--card-shift-y");
                card.style.removeProperty("--card-light-px");
                card.style.removeProperty("--card-light-py");
                card.style.removeProperty("--card-mesh-scale");
                stage.style.removeProperty("--card-pointer-energy");
            }

            function clearPointerDirectional() {
                pointerGlowX = 0;
                pointerGlowY = 0;
                pointerEnergy = 0;
                syncDirectionalGlow();
            }

            function isPointerSettled() {
                return (
                    Math.abs(curState.tiltX - nextState.tiltX) < 0.012 &&
                    Math.abs(curState.tiltY - nextState.tiltY) < 0.012 &&
                    Math.abs(curState.shiftX - nextState.shiftX) < 0.02 &&
                    Math.abs(curState.shiftY - nextState.shiftY) < 0.02 &&
                    Math.abs(curState.lightPx - nextState.lightPx) < 0.12 &&
                    Math.abs(curState.lightPy - nextState.lightPy) < 0.12 &&
                    Math.abs(curState.energy - nextState.energy) < 0.003 &&
                    Math.abs(curState.glowX - nextState.glowX) < 0.003 &&
                    Math.abs(curState.glowY - nextState.glowY) < 0.003 &&
                    Math.abs(curState.meshScale - nextState.meshScale) < 0.0006
                );
            }

            function stopPointerLoop() {
                rafId = null;
                lastTs = 0;
            }

            function settlePointerVisuals() {
                card.classList.remove("is-tilting");
                stage.classList.remove("is-tilting");
                if (!isPointerInside) {
                    stage.classList.remove("is-pointer-hover");
                    clearPointerVars();
                    clearPointerDirectional();
                }
                stopPointerLoop();
            }

            function stepPointerFrame(ts) {
                if (destroyed) {
                    stopPointerLoop();
                    return;
                }
                if (isReducedMotion()) {
                    isPointerInside = false;
                    Object.assign(curState, REST_STATE);
                    Object.assign(nextState, REST_STATE);
                    stage.classList.remove("is-pointer-hover");
                    clearPointerVars();
                    clearPointerDirectional();
                    settlePointerVisuals();
                    return;
                }

                const dt = lastTs ? Math.min(0.04, Math.max(0.001, (ts - lastTs) / 1000)) : 0.016;
                lastTs = ts;
                const alpha = 1 - Math.exp(-POINTER_SMOOTH_RATE * dt);

                curState.tiltX += (nextState.tiltX - curState.tiltX) * alpha;
                curState.tiltY += (nextState.tiltY - curState.tiltY) * alpha;
                curState.shiftX += (nextState.shiftX - curState.shiftX) * alpha;
                curState.shiftY += (nextState.shiftY - curState.shiftY) * alpha;
                curState.lightPx += (nextState.lightPx - curState.lightPx) * alpha;
                curState.lightPy += (nextState.lightPy - curState.lightPy) * alpha;
                curState.meshScale += (nextState.meshScale - curState.meshScale) * alpha;
                curState.energy += (nextState.energy - curState.energy) * alpha;
                curState.glowX += (nextState.glowX - curState.glowX) * alpha;
                curState.glowY += (nextState.glowY - curState.glowY) * alpha;

                if (isPointerSettled()) {
                    Object.assign(curState, nextState);
                    if (isPointerInside) {
                        applyPointerState();
                    }
                    settlePointerVisuals();
                    return;
                }

                applyPointerState();
                rafId = window.requestAnimationFrame(stepPointerFrame);
            }

            function schedulePointerFrame() {
                if (!rafId) {
                    rafId = window.requestAnimationFrame(stepPointerFrame);
                }
            }

            function updateTargetFromPointer(event) {
                if (!event) return;
                // Measure the un-rotated stationary stage so 3D card tilt never shrinks the hitbox or skews nx/ny.
                const rect = stage.getBoundingClientRect();
                if (!rect.width || !rect.height) return;
                pointerBox.w = rect.width;
                pointerBox.h = rect.height;
                const nx = clamp((event.clientX - rect.left) / rect.width, 0, 1);
                const ny = clamp((event.clientY - rect.top) / rect.height, 0, 1);
                const cx = nx - 0.5;
                const cy = ny - 0.5;

                nextState.tiltY = cx * 2 * POINTER_TILT_Y_DEG;
                nextState.tiltX = -cy * 2 * POINTER_TILT_X_DEG;
                nextState.shiftX = -cx * POINTER_SHIFT_X_PX;
                nextState.shiftY = -cy * POINTER_SHIFT_Y_PX;
                nextState.lightPx = nx * rect.width;
                nextState.lightPy = ny * rect.height;
                nextState.meshScale = POINTER_MESH_SCALE;
                nextState.energy = 1;
                nextState.glowX = clamp(cx * 2, -1, 1);
                nextState.glowY = clamp(cy * 2, -1, 1);
                schedulePointerFrame();
            }

            function beginPointerHover(event) {
                if (event && event.pointerType === "touch") return;
                if (isReducedMotion()) return;
                isPointerInside = true;
                stage.classList.add("is-pointer-hover");
                stage.classList.add("is-tilting");
                card.classList.add("is-tilting");
                updateTargetFromPointer(event);
            }

            function onStagePointerEnter(event) {
                beginPointerHover(event);
            }

            function onStagePointerMove(event) {
                beginPointerHover(event);
            }

            function resetPointer() {
                const wasActive = isPointerInside || card.classList.contains("is-tilting") || stage.classList.contains("is-tilting");
                isPointerInside = false;
                stage.classList.remove("is-pointer-hover");
                Object.assign(nextState, REST_STATE);
                if (pointerBox.w && pointerBox.h) {
                    nextState.lightPx = pointerBox.w * 0.26;
                    nextState.lightPy = pointerBox.h * 0.2;
                }
                if (wasActive) {
                    card.classList.add("is-tilting");
                    stage.classList.add("is-tilting");
                    schedulePointerFrame();
                }
            }

            function onPointerVisibilityChange() {
                if (document.visibilityState === "hidden") {
                    resetPointer();
                }
            }

            stage.addEventListener("pointerenter", onStagePointerEnter);
            stage.addEventListener("pointermove", onStagePointerMove);
            stage.addEventListener("pointerleave", resetPointer);
            stage.addEventListener("pointercancel", resetPointer);
            card.addEventListener("blur", resetPointer);
            window.addEventListener("blur", resetPointer);
            document.addEventListener("visibilitychange", onPointerVisibilityChange);

            cleanupPointerTilt = function () {
                isPointerInside = false;
                stage.classList.remove("is-pointer-hover");
                stage.classList.remove("is-tilting");
                card.classList.remove("is-tilting");
                if (rafId) {
                    window.cancelAnimationFrame(rafId);
                    rafId = null;
                }
                lastTs = 0;
                Object.assign(curState, REST_STATE);
                Object.assign(nextState, REST_STATE);
                clearPointerVars();
                clearPointerDirectional();
                stage.removeEventListener("pointerenter", onStagePointerEnter);
                stage.removeEventListener("pointermove", onStagePointerMove);
                stage.removeEventListener("pointerleave", resetPointer);
                stage.removeEventListener("pointercancel", resetPointer);
                card.removeEventListener("blur", resetPointer);
                window.removeEventListener("blur", resetPointer);
                document.removeEventListener("visibilitychange", onPointerVisibilityChange);
            };
        }

        /* ------------------------------------------------------------------ */
        /* Dual Sensor Fusion: Gyroscope Tilt + Accelerometer Shake Physics   */
        /* ------------------------------------------------------------------ */

        const MOTION_PERM_STORAGE_KEY = "spendly_motion_permission";
        const parsedStageThreshold = parseFloat(stage.getAttribute("data-shake-threshold") || "");
        const gyroTarget = gyroWrap || stage;
        const shakeTarget = shakeWrap || card;
        const shakeConfig = {
            threshold: Number.isFinite(parsedStageThreshold) && parsedStageThreshold > 0 ? parsedStageThreshold : 5.8,
            impulseThreshold: 8.6,
            requiredPeaks: 2,
            windowMs: 520,
            cooldownMs: 360,
            gravityTimeConstSec: 0.55,
            maxDurationMs: 420
        };
        const gyroConfig = {
            enabled: true,
            sensitivity: 0.94,
            maxTiltXDeg: 5.8,
            maxTiltYDeg: 6.6,
            maxRotZDeg: 2.1,
            maxShiftPx: 5.0,
            maxLiftPx: 12.0,
            smoothingRate: 6.8,
            translationSmoothingRate: 5.6,
            deadzoneDeg: 1.4,
            motionDeltaDegFloor: 0.42,
            stillSettleDelayMs: 170,
            baselineSettleRate: 4.0,
            rotRateBlend: 0.0075,
            rotRateNoiseFloor: 6.5,
            warmupSamples: 4,
            staleMs: 600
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
        const hasDeviceOrientationApi = typeof window !== "undefined" && "DeviceOrientationEvent" in window;
        const requiresMotionPermission = Boolean(
            hasDeviceMotionApi &&
            window.DeviceMotionEvent &&
            typeof window.DeviceMotionEvent.requestPermission === "function"
        );
        const requiresOrientationPermission = Boolean(
            hasDeviceOrientationApi &&
            window.DeviceOrientationEvent &&
            typeof window.DeviceOrientationEvent.requestPermission === "function"
        );
        const requiresExplicitPermission = requiresMotionPermission || requiresOrientationPermission;

        let shakeRafId = null;
        let gyroRafId = null;
        let lastShakeAt = 0;
        let motionBound = false;
        let orientationBound = false;
        let hasMotionStream = false;
        let hasOrientationStream = false;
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
            orientationSupported: hasDeviceOrientationApi,
            isSecureContext: Boolean(window.isSecureContext),
            requiresPermissionApi: requiresExplicitPermission,
            permissionStatus: "initializing",
            orientationPermissionStatus: hasDeviceOrientationApi ? "initializing" : "unsupported",
            listenerActive: false,
            orientationListenerActive: false,
            eventCount: 0,
            orientationEventCount: 0,
            sourceType: "none",
            accelX: 0,
            accelY: 0,
            accelZ: 0,
            rotRateAlpha: 0,
            rotRateBeta: 0,
            rotRateGamma: 0,
            alpha: 0,
            beta: 0,
            gamma: 0,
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
            tiltY: 0,
            energy: 0
        };

        const gyro = {
            calibrated: false,
            hasPrevRaw: false,
            warmupCount: 0,
            isResting: true,
            lastRawAlpha: 0,
            lastRawBeta: 0,
            lastRawGamma: 0,
            windowBeta: 0,
            windowGamma: 0,
            windowTs: 0,
            windowMotion: 0,
            neutralAlpha: 0,
            neutralBeta: 0,
            neutralGamma: 0,
            lastOrientTs: 0,
            lastActiveMotionAt: 0,
            lastEventAt: 0,
            lastFrameAt: 0,
            rateAlpha: 0,
            rateBeta: 0,
            rateGamma: 0,
            targetX: 0,
            targetY: 0,
            targetTiltX: 0,
            targetTiltY: 0,
            targetRot: 0,
            x: 0,
            y: 0,
            tiltX: 0,
            tiltY: 0,
            rot: 0,
            lift: 0,
            energy: 0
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

        function syncDirectionalGlow() {
            if (!glowEl) return;
            const maxTiltX = gyroConfig.maxTiltXDeg || 1;
            const maxTiltY = gyroConfig.maxTiltYDeg || 1;
            const gyroX = clamp(gyro.tiltY / maxTiltY, -1, 1);
            const gyroY = clamp(gyro.tiltX / maxTiltX, -1, 1);
            const dirX = clamp(pointerGlowX * 0.96 + gyroX * 0.82, -1, 1);
            const dirY = clamp(pointerGlowY * 0.84 + gyroY * 0.62, -1, 1);
            const boostEnergy = clamp(Math.max(pointerEnergy, gyro.energy * 0.9), 0, 1);
            const leftBoost = clamp(-dirX, 0, 1);
            const rightBoost = clamp(dirX, 0, 1);
            const topBoost = clamp(-dirY, 0, 1);
            const bottomBoost = clamp(dirY, 0, 1);
            const isActive =
                boostEnergy > 0.001 ||
                leftBoost > 0.001 ||
                rightBoost > 0.001 ||
                topBoost > 0.001 ||
                bottomBoost > 0.001;

            if (isActive) {
                glowEl.style.setProperty("--card-glow-hover", boostEnergy.toFixed(3));
                glowEl.style.setProperty("--card-glow-left", leftBoost.toFixed(3));
                glowEl.style.setProperty("--card-glow-right", rightBoost.toFixed(3));
                glowEl.style.setProperty("--card-glow-top", topBoost.toFixed(3));
                glowEl.style.setProperty("--card-glow-bottom", bottomBoost.toFixed(3));
            } else {
                glowEl.style.removeProperty("--card-glow-hover");
                glowEl.style.removeProperty("--card-glow-left");
                glowEl.style.removeProperty("--card-glow-right");
                glowEl.style.removeProperty("--card-glow-top");
                glowEl.style.removeProperty("--card-glow-bottom");
            }
        }

        function syncCombinedOpticalState() {
            const shakeEnergy = spring.active ? spring.energy : 0;
            const gyroEnergy = gyro.energy;
            const combinedEnergy = clamp(Math.max(shakeEnergy, gyroEnergy * 0.48), 0, 1);

            stage.style.setProperty("--card-combined-energy", combinedEnergy.toFixed(3));
            stage.style.setProperty("--card-shake-energy", shakeEnergy.toFixed(3));
            card.style.setProperty("--card-shake-energy", shakeEnergy.toFixed(3));
            card.style.setProperty("--card-gyro-energy", gyroEnergy.toFixed(3));
            syncDirectionalGlow();

            if (!card.classList.contains("is-tilting")) {
                const shiftX = clamp(-gyro.tiltY * 0.85 - spring.tiltY * 1.4 - spring.x * 0.35, -24, 24);
                const shiftY = clamp(gyro.tiltX * 0.85 + spring.tiltX * 1.2 - spring.y * 0.35, -18, 18);
                const lightX = clamp(28 + gyro.tiltY * 3.1 + spring.tiltY * 4.2 + spring.x * 1.1, 4, 96);
                const lightY = clamp(22 - gyro.tiltX * 3.0 - spring.tiltX * 4.0 + spring.y * 1.2, 4, 92);
                card.style.setProperty("--card-shift-x", shiftX.toFixed(2) + "px");
                card.style.setProperty("--card-shift-y", shiftY.toFixed(2) + "px");
                card.style.setProperty("--card-light-x", lightX.toFixed(1) + "%");
                card.style.setProperty("--card-light-y", lightY.toFixed(1) + "%");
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
            spring.scale = 1;
            spring.tiltX = 0;
            spring.tiltY = 0;
            spring.energy = 0;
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
            card.style.removeProperty("--card-shake-shadow-x");
            card.style.removeProperty("--card-shake-shadow-y");
            syncCombinedOpticalState();
        }

        function resetGyroVisuals() {
            if (gyroRafId) {
                window.cancelAnimationFrame(gyroRafId);
                gyroRafId = null;
            }
            gyro.lastFrameAt = 0;
            gyro.targetX = 0;
            gyro.targetY = 0;
            gyro.targetTiltX = 0;
            gyro.targetTiltY = 0;
            gyro.targetRot = 0;
            gyro.x = 0;
            gyro.y = 0;
            gyro.tiltX = 0;
            gyro.tiltY = 0;
            gyro.rot = 0;
            gyro.lift = 0;
            gyro.energy = 0;

            gyroTarget.classList.remove("has-gyro-active");
            card.classList.remove("has-gyro-active");
            stage.classList.remove("has-gyro-active");
            gyroTarget.style.removeProperty("--card-gyro-x");
            gyroTarget.style.removeProperty("--card-gyro-y");
            gyroTarget.style.removeProperty("--card-gyro-z");
            gyroTarget.style.removeProperty("--card-gyro-tilt-x");
            gyroTarget.style.removeProperty("--card-gyro-tilt-y");
            gyroTarget.style.removeProperty("--card-gyro-rot");
            card.style.removeProperty("--card-gyro-shadow-x");
            card.style.removeProperty("--card-gyro-shadow-y");
            syncCombinedOpticalState();
        }

        function wrapAngle180(deg) {
            return ((((Number(deg) || 0) + 180) % 360) + 360) % 360 - 180;
        }

        function applyDeadzone(val, zone) {
            const abs = Math.abs(val);
            if (abs <= zone) return 0;
            return (val > 0 ? 1 : -1) * (abs - zone);
        }

        function getScreenAngle() {
            if (window.screen && window.screen.orientation && Number.isFinite(window.screen.orientation.angle)) {
                return window.screen.orientation.angle;
            }
            return Number.isFinite(window.orientation) ? window.orientation : 0;
        }

        function calibrateGyro() {
            gyro.calibrated = false;
            gyro.hasPrevRaw = false;
            gyro.warmupCount = 0;
            gyro.isResting = true;
            gyro.windowTs = 0;
            gyro.windowMotion = 0;
            gyro.lastOrientTs = 0;
            gyro.lastActiveMotionAt = 0;
            gyro.targetX = 0;
            gyro.targetY = 0;
            gyro.targetTiltX = 0;
            gyro.targetTiltY = 0;
            gyro.targetRot = 0;
            ensureGyroLoop();
        }

        function stepGyroFrame(now) {
            if (destroyed || !card.isConnected || document.visibilityState === "hidden" || isReducedMotion() || !gyroConfig.enabled) {
                resetGyroVisuals();
                return;
            }

            const dt = gyro.lastFrameAt ? clamp((now - gyro.lastFrameAt) / 1000, 0.004, 0.05) : 1 / 60;
            gyro.lastFrameAt = now;

            const isStale = gyroConfig.staleMs > 0 && gyro.lastEventAt && (now - gyro.lastEventAt > gyroConfig.staleMs);
            const isStationary = gyro.isResting || (gyro.calibrated && (!gyro.lastActiveMotionAt || (now - gyro.lastActiveMotionAt > gyroConfig.stillSettleDelayMs)));
            if (isStale) {
                gyro.targetX = 0;
                gyro.targetY = 0;
                gyro.targetTiltX = 0;
                gyro.targetTiltY = 0;
                gyro.targetRot = 0;
            } else if (isStationary) {
                const decayK = 1 - Math.exp(-gyroConfig.baselineSettleRate * 1.4 * dt);
                gyro.targetX += (0 - gyro.targetX) * decayK;
                gyro.targetY += (0 - gyro.targetY) * decayK;
                gyro.targetTiltX += (0 - gyro.targetTiltX) * decayK;
                gyro.targetTiltY += (0 - gyro.targetTiltY) * decayK;
                gyro.targetRot += (0 - gyro.targetRot) * decayK;
                if (Math.abs(gyro.targetX) < 0.015) gyro.targetX = 0;
                if (Math.abs(gyro.targetY) < 0.015) gyro.targetY = 0;
                if (Math.abs(gyro.targetTiltX) < 0.015) gyro.targetTiltX = 0;
                if (Math.abs(gyro.targetTiltY) < 0.015) gyro.targetTiltY = 0;
                if (Math.abs(gyro.targetRot) < 0.015) gyro.targetRot = 0;
            }

            const kTilt = 1 - Math.exp(-gyroConfig.smoothingRate * dt);
            const kShift = 1 - Math.exp(-(gyroConfig.translationSmoothingRate || gyroConfig.smoothingRate) * dt);

            gyro.x += (gyro.targetX - gyro.x) * kShift;
            gyro.y += (gyro.targetY - gyro.y) * kShift;
            gyro.tiltX += (gyro.targetTiltX - gyro.tiltX) * kTilt;
            gyro.tiltY += (gyro.targetTiltY - gyro.tiltY) * kTilt;
            gyro.rot += (gyro.targetRot - gyro.rot) * kTilt;

            gyro.energy = clamp(
                Math.max(
                    Math.abs(gyro.tiltX) / gyroConfig.maxTiltXDeg,
                    Math.abs(gyro.tiltY) / gyroConfig.maxTiltYDeg,
                    Math.abs(gyro.rot) / gyroConfig.maxRotZDeg
                ),
                0,
                1
            );
            gyro.lift = gyro.energy * gyroConfig.maxLiftPx;

            const isNeutralRest =
                gyro.energy < 0.008 &&
                Math.abs(gyro.x) < 0.03 &&
                Math.abs(gyro.y) < 0.03 &&
                Math.abs(gyro.tiltX) < 0.03 &&
                Math.abs(gyro.tiltY) < 0.03 &&
                Math.abs(gyro.rot) < 0.03 &&
                Math.abs(gyro.targetTiltX) < 0.02 &&
                Math.abs(gyro.targetTiltY) < 0.02 &&
                Math.abs(gyro.targetRot) < 0.02;

            if (isNeutralRest) {
                resetGyroVisuals();
                return;
            }

            gyroTarget.classList.add("has-gyro-active");
            card.classList.add("has-gyro-active");
            stage.classList.add("has-gyro-active");

            gyroTarget.style.setProperty("--card-gyro-x", gyro.x.toFixed(2) + "px");
            gyroTarget.style.setProperty("--card-gyro-y", gyro.y.toFixed(2) + "px");
            gyroTarget.style.setProperty("--card-gyro-z", gyro.lift.toFixed(2) + "px");
            gyroTarget.style.setProperty("--card-gyro-tilt-x", gyro.tiltX.toFixed(2) + "deg");
            gyroTarget.style.setProperty("--card-gyro-tilt-y", gyro.tiltY.toFixed(2) + "deg");
            gyroTarget.style.setProperty("--card-gyro-rot", gyro.rot.toFixed(2) + "deg");
            card.style.setProperty("--card-gyro-shadow-x", clamp(-gyro.tiltY * 1.15, -16, 16).toFixed(1) + "px");
            card.style.setProperty("--card-gyro-shadow-y", clamp(14 - gyro.tiltX * 0.9, 6, 26).toFixed(1) + "px");

            syncCombinedOpticalState();
            gyroRafId = window.requestAnimationFrame(stepGyroFrame);
        }

        function ensureGyroLoop() {
            if (!gyroRafId && !destroyed && !isReducedMotion()) {
                gyroRafId = window.requestAnimationFrame(stepGyroFrame);
            }
        }

        function onDeviceOrientation(event) {
            if (destroyed || !card.isConnected || isReducedMotion() || document.visibilityState === "hidden" || !gyroConfig.enabled) {
                return;
            }
            if (!Number.isFinite(event.beta) || !Number.isFinite(event.gamma)) {
                return;
            }

            const now = getNowMs();
            const rawAlpha = Number.isFinite(event.alpha) ? event.alpha : 0;
            const rawBeta = event.beta;
            const rawGamma = event.gamma;

            diagnostics.orientationEventCount += 1;
            diagnostics.alpha = rawAlpha;
            diagnostics.beta = rawBeta;
            diagnostics.gamma = rawGamma;

            if (!hasOrientationStream) {
                hasOrientationStream = true;
                diagnostics.orientationPermissionStatus = "granted";
                removeMotionChip();
                unbindTapPermissionListeners();
            }

            if (!gyro.calibrated || !gyro.hasPrevRaw) {
                gyro.neutralAlpha = rawAlpha;
                gyro.neutralBeta = rawBeta;
                gyro.neutralGamma = rawGamma;
                gyro.lastRawAlpha = rawAlpha;
                gyro.lastRawBeta = rawBeta;
                gyro.lastRawGamma = rawGamma;
                gyro.windowBeta = rawBeta;
                gyro.windowGamma = rawGamma;
                gyro.windowTs = now;
                gyro.windowMotion = 0;
                gyro.lastOrientTs = now;
                gyro.lastEventAt = now;
                gyro.warmupCount = 1;
                gyro.isResting = true;
                gyro.calibrated = true;
                gyro.hasPrevRaw = true;
                return;
            }

            const sampleDt = gyro.lastOrientTs ? clamp((now - gyro.lastOrientTs) / 1000, 0.005, 0.25) : 0.016;
            gyro.lastOrientTs = now;

            const dSampleGamma = wrapAngle180(rawGamma - gyro.lastRawGamma);
            const dSampleBeta = wrapAngle180(rawBeta - gyro.lastRawBeta);
            gyro.lastRawAlpha = rawAlpha;
            gyro.lastRawBeta = rawBeta;
            gyro.lastRawGamma = rawGamma;

            const rotRateSpeed = Math.hypot(gyro.rateBeta || 0, gyro.rateGamma || 0);

            if (gyro.warmupCount < gyroConfig.warmupSamples) {
                gyro.warmupCount += 1;
                gyro.neutralAlpha = rawAlpha;
                gyro.neutralBeta = rawBeta;
                gyro.neutralGamma = rawGamma;
                gyro.windowBeta = rawBeta;
                gyro.windowGamma = rawGamma;
                gyro.windowTs = now;
                gyro.windowMotion = 0;
                gyro.lastEventAt = now;
                gyro.isResting = true;
                return;
            }

            if (!gyro.windowTs || (now - gyro.windowTs >= 90)) {
                gyro.windowMotion = Math.hypot(
                    wrapAngle180(rawBeta - gyro.windowBeta),
                    wrapAngle180(rawGamma - gyro.windowGamma)
                );
                gyro.windowBeta = rawBeta;
                gyro.windowGamma = rawGamma;
                gyro.windowTs = now;
            }

            const sampleMotion = Math.hypot(dSampleBeta, dSampleGamma);
            const isActivelyMoving =
                sampleMotion >= gyroConfig.motionDeltaDegFloor ||
                gyro.windowMotion >= gyroConfig.motionDeltaDegFloor * 1.35 ||
                rotRateSpeed >= gyroConfig.rotRateNoiseFloor;

            if (isActivelyMoving) {
                gyro.lastActiveMotionAt = now;
                gyro.isResting = false;
                const slowDriftK = 1 - Math.exp(-0.16 * sampleDt);
                gyro.neutralBeta = wrapAngle180(gyro.neutralBeta + wrapAngle180(rawBeta - gyro.neutralBeta) * slowDriftK);
                gyro.neutralGamma = wrapAngle180(gyro.neutralGamma + wrapAngle180(rawGamma - gyro.neutralGamma) * slowDriftK);
                gyro.neutralAlpha = wrapAngle180(gyro.neutralAlpha + wrapAngle180(rawAlpha - gyro.neutralAlpha) * slowDriftK);
            } else if (!gyro.lastActiveMotionAt || (now - gyro.lastActiveMotionAt > gyroConfig.stillSettleDelayMs)) {
                gyro.isResting = true;
                const settleK = 1 - Math.exp(-gyroConfig.baselineSettleRate * sampleDt);
                gyro.neutralBeta = wrapAngle180(gyro.neutralBeta + wrapAngle180(rawBeta - gyro.neutralBeta) * settleK);
                gyro.neutralGamma = wrapAngle180(gyro.neutralGamma + wrapAngle180(rawGamma - gyro.neutralGamma) * settleK);
                gyro.neutralAlpha = wrapAngle180(gyro.neutralAlpha + wrapAngle180(rawAlpha - gyro.neutralAlpha) * settleK);
            }

            gyro.lastEventAt = now;

            if (gyro.isResting) {
                if (
                    gyro.energy > 0.008 ||
                    Math.abs(gyro.tiltX) > 0.03 ||
                    Math.abs(gyro.tiltY) > 0.03 ||
                    Math.abs(gyro.rot) > 0.03
                ) {
                    ensureGyroLoop();
                }
                return;
            }

            let dGamma = wrapAngle180(rawGamma - gyro.neutralGamma);
            let dBeta = wrapAngle180(rawBeta - gyro.neutralBeta);
            const dAlpha = Number.isFinite(event.alpha) ? wrapAngle180(rawAlpha - gyro.neutralAlpha) : 0;

            /* Rotate local phone axes when held in landscape orientation */
            const screenAngle = getScreenAngle();
            if (screenAngle === 90) {
                const tmp = dGamma;
                dGamma = -dBeta;
                dBeta = tmp;
            } else if (screenAngle === -90 || screenAngle === 270) {
                const tmp = dGamma;
                dGamma = dBeta;
                dBeta = -tmp;
            }

            /* Mitigate gimbal-lock amplification when phone is near vertical upright */
            const pitchDampen = clamp(Math.cos((rawBeta * Math.PI) / 180), 0.45, 1.0);
            const effGamma = applyDeadzone(dGamma * pitchDampen, gyroConfig.deadzoneDeg);
            const effBeta = applyDeadzone(dBeta, gyroConfig.deadzoneDeg);
            const effAlpha = Number.isFinite(event.alpha)
                ? applyDeadzone(clamp(dAlpha * 0.24, -18, 18), gyroConfig.deadzoneDeg * 1.5)
                : 0;

            const sens = gyroConfig.sensitivity;
            const useRotLead = rotRateSpeed >= gyroConfig.rotRateNoiseFloor;
            const leadY = useRotLead ? clamp(gyro.rateGamma * gyroConfig.rotRateBlend, -1.3, 1.3) : 0;
            const leadX = useRotLead ? clamp(gyro.rateBeta * gyroConfig.rotRateBlend, -1.1, 1.1) : 0;

            /* Smooth tanh response: gentle around neutral, saturates softly before the tilt cap */
            const tiltNormY = Math.tanh((effGamma / 26) * sens + leadY / gyroConfig.maxTiltYDeg);
            const tiltNormX = Math.tanh((effBeta / 26) * sens + leadX / gyroConfig.maxTiltXDeg);
            const rotNorm = Math.tanh(((effGamma * 0.65 + effAlpha * 0.35) / 28) * sens);
            const shiftNormX = Math.tanh((effGamma / 30) * sens);
            const shiftNormY = Math.tanh((effBeta / 30) * sens);

            /* Tilt left -> card tilts/rotates left (-tiltY, -rotZ); tilt forward (dBeta < 0) -> top tilts forward (-tiltX) */
            gyro.targetTiltY = clamp(tiltNormY * gyroConfig.maxTiltYDeg, -gyroConfig.maxTiltYDeg, gyroConfig.maxTiltYDeg);
            gyro.targetTiltX = clamp(tiltNormX * gyroConfig.maxTiltXDeg, -gyroConfig.maxTiltXDeg, gyroConfig.maxTiltXDeg);
            gyro.targetRot = clamp(rotNorm * gyroConfig.maxRotZDeg, -gyroConfig.maxRotZDeg, gyroConfig.maxRotZDeg);
            gyro.targetX = clamp(shiftNormX * gyroConfig.maxShiftPx, -gyroConfig.maxShiftPx, gyroConfig.maxShiftPx);
            gyro.targetY = clamp(shiftNormY * (gyroConfig.maxShiftPx * 0.72), -gyroConfig.maxShiftPx * 0.72, gyroConfig.maxShiftPx * 0.72);

            const hasTargetDisplacement =
                Math.abs(gyro.targetTiltX) > 0.04 ||
                Math.abs(gyro.targetTiltY) > 0.04 ||
                Math.abs(gyro.targetRot) > 0.04 ||
                Math.abs(gyro.targetX) > 0.04 ||
                Math.abs(gyro.targetY) > 0.04 ||
                gyro.energy > 0.008;

            if (hasTargetDisplacement) {
                ensureGyroLoop();
            }
        }

        function stepShakeSpring(now) {
            if (!spring.active || destroyed || !card.isConnected || document.visibilityState === "hidden" || isReducedMotion()) {
                resetShakeVisuals();
                return;
            }

            const elapsed = Math.max(0, now - spring.startedAt);
            const durationMs = spring.durationMs || 410;
            const u = clamp(elapsed / durationMs, 0, 1);

            if (u >= 1) {
                resetShakeVisuals();
                return;
            }

            /* Gentle spring-damped wobble: subtle lateral swing, vertical settle & natural decay */
            const attack = 1 - Math.exp(-u / 0.045);
            const envelope = attack * Math.pow(Math.cos(u * Math.PI * 0.5), 1.45);
            const oscMain = Math.sin(u * Math.PI * 3.5);
            const oscTiltY = Math.sin(u * Math.PI * 3.5 + 0.14);
            const oscTiltX = Math.sin(u * Math.PI * 3.0 + 0.30);

            const amp = spring.amp;
            const scaleBias = Math.min(amp, 1.0);
            const scaleWave = 0.008 * oscMain * envelope * scaleBias;

            /* Blend smoothly from any prior displacement over the first 80ms without jumps */
            const carryFade = elapsed < 80 ? (1 - elapsed / 80) * (1 - elapsed / 80) : 0;

            const rawX = (spring.dirX * 11.2 * amp * oscMain * envelope) + (spring.carryX * carryFade);
            const rawY = (-4.6 * amp * oscMain * envelope) + (spring.carryY * carryFade);
            const rawRot = (spring.dirX * 5.8 * amp * oscMain * envelope) + (spring.carryRot * carryFade);
            const rawScale = 1 + scaleWave + (spring.carryScaleOffset * carryFade);
            const rawTiltY = (spring.dirX * 4.2 * amp * oscTiltY * envelope) + (spring.carryTiltY * carryFade);
            const rawTiltX = (spring.dirY * 3.6 * amp * oscTiltX * envelope) + (spring.carryTiltX * carryFade);

            spring.x = clamp(rawX, -12, 12);
            spring.y = clamp(rawY, -5, 5);
            spring.rot = clamp(rawRot, -6, 6);
            spring.scale = clamp(rawScale, 0.992, 1.008);
            spring.tiltY = clamp(rawTiltY, -4.5, 4.5);
            spring.tiltX = clamp(rawTiltX, -4, 4);

            const energy = clamp(
                Math.max(Math.abs(spring.rot) / 5.2, Math.abs(spring.x) / 10.5, Math.abs(spring.tiltY) / 4.0),
                0,
                1
            );

            spring.energy = energy;
            shakeTarget.style.setProperty("--card-shake-x", spring.x.toFixed(2) + "px");
            shakeTarget.style.setProperty("--card-shake-y", spring.y.toFixed(2) + "px");
            shakeTarget.style.setProperty("--card-shake-rot", spring.rot.toFixed(2) + "deg");
            shakeTarget.style.setProperty("--card-shake-scale", spring.scale.toFixed(4));
            shakeTarget.style.setProperty("--card-shake-tilt-x", spring.tiltX.toFixed(2) + "deg");
            shakeTarget.style.setProperty("--card-shake-tilt-y", spring.tiltY.toFixed(2) + "deg");
            card.style.setProperty("--card-shake-shadow-x", clamp(-spring.x * 0.35, -5, 5).toFixed(1) + "px");
            card.style.setProperty("--card-shake-shadow-y", clamp(16 - spring.y * 0.5 + energy * 6, 10, 24).toFixed(1) + "px");

            syncCombinedOpticalState();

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
            const rawIntensity = Number.isFinite(opts.intensity) ? opts.intensity : shakeConfig.threshold + 6.5;

            /* Restraint scaling: gentle (~0.70) -> moderate (~0.98) -> hard (1.12) */
            const computedAmp = opts.subtleAck
                ? 0.45
                : clamp(0.68 + (rawIntensity - shakeConfig.threshold) * 0.036, 0.68, 1.12);

            const dirX = opts.x && Math.abs(opts.x) > 0.35 ? (opts.x >= 0 ? 1 : -1) : (spring.dirX === 1 ? -1 : 1);
            const dirY = opts.y && Math.abs(opts.y) > 0.35 ? (opts.y >= 0 ? 1 : -1) : -1;

            if (spring.active) {
                spring.carryX = spring.x;
                spring.carryY = spring.y;
                spring.carryRot = spring.rot;
                spring.carryScaleOffset = spring.scale - 1;
                spring.carryTiltX = spring.tiltX;
                spring.carryTiltY = spring.tiltY;
                spring.amp = clamp(Math.max(spring.amp * 0.92, computedAmp), 0.68, 1.12);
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
            spring.durationMs = clamp(360 + spring.amp * 80, 350, shakeConfig.maxDurationMs);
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

            const rotRate = extractValidVector(event.rotationRate);
            if (rotRate) {
                gyro.rateAlpha = rotRate.alpha !== undefined ? rotRate.alpha : (rotRate.z || 0);
                gyro.rateBeta = rotRate.beta !== undefined ? rotRate.beta : (rotRate.x || 0);
                gyro.rateGamma = rotRate.gamma !== undefined ? rotRate.gamma : (rotRate.y || 0);
                diagnostics.rotRateAlpha = gyro.rateAlpha;
                diagnostics.rotRateBeta = gyro.rateBeta;
                diagnostics.rotRateGamma = gyro.rateGamma;
            }

            const linearMag = Math.hypot(ax, ay, az);
            const jerkMag = prevAccel
                ? Math.hypot(ax - prevAccel.x, ay - prevAccel.y, az - prevAccel.z)
                : 0;
            prevAccel = { x: ax, y: ay, z: az };

            const rotRateMag = rotRate ? Math.hypot(diagnostics.rotRateAlpha, diagnostics.rotRateBeta, diagnostics.rotRateGamma) : 0;
            const rotFactor = rotRateMag > 165 ? clamp((rotRateMag - 165) / 140, 0, 2.2) : 0;
            const effectiveMag = Math.max(linearMag, linearMag * 0.62 + jerkMag * 0.34 + rotFactor);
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
            const hasAlpha = Number.isFinite(vec.alpha) || Number.isFinite(vec.beta) || Number.isFinite(vec.gamma);
            if (hasAlpha) {
                const fa = Number.isFinite(vec.alpha);
                const fb = Number.isFinite(vec.beta);
                const fg = Number.isFinite(vec.gamma);
                if ((fa ? 1 : 0) + (fb ? 1 : 0) + (fg ? 1 : 0) < 2) return null;
                return {
                    alpha: fa ? vec.alpha : 0,
                    beta: fb ? vec.beta : 0,
                    gamma: fg ? vec.gamma : 0,
                    x: fb ? vec.beta : 0,
                    y: fg ? vec.gamma : 0,
                    z: fa ? vec.alpha : 0
                };
            }
            const fx = Number.isFinite(vec.x);
            const fy = Number.isFinite(vec.y);
            const fz = Number.isFinite(vec.z);
            if ((fx ? 1 : 0) + (fy ? 1 : 0) + (fz ? 1 : 0) < 2) return null;
            return { x: fx ? vec.x : 0, y: fy ? vec.y : 0, z: fz ? vec.z : 0 };
        }

        function bindMotionListener() {
            if (destroyed || isReducedMotion()) {
                return false;
            }
            if (!motionBound && hasDeviceMotionApi) {
                window.addEventListener("devicemotion", onDeviceMotion, { passive: true });
                motionBound = true;
                diagnostics.listenerActive = true;
            }
            if (!orientationBound && hasDeviceOrientationApi) {
                window.addEventListener("deviceorientation", onDeviceOrientation, { passive: true });
                orientationBound = true;
                diagnostics.orientationListenerActive = true;
            }
            return motionBound || orientationBound;
        }

        function unbindMotionListener() {
            if (motionBound) {
                window.removeEventListener("devicemotion", onDeviceMotion);
                motionBound = false;
                diagnostics.listenerActive = false;
            }
            if (orientationBound) {
                window.removeEventListener("deviceorientation", onDeviceOrientation);
                orientationBound = false;
                diagnostics.orientationListenerActive = false;
            }
        }

        function unbindTapPermissionListeners() {
            card.removeEventListener("click", onUserActivationClick);
        }

        function handlePermissionGranted(withAckShaker, motionOk, orientationOk) {
            const allowMotion = motionOk !== false;
            const allowOrientation = orientationOk !== false;
            permissionDecidedThisPage = true;
            diagnostics.permissionStatus = allowMotion ? "granted" : "denied";
            diagnostics.orientationPermissionStatus = allowOrientation ? "granted" : "denied";
            diagnostics.lastError = "";
            if (allowMotion || allowOrientation) {
                writeStoredMotionPermission("granted");
                unbindTapPermissionListeners();
                removeMotionChip();
                if (allowMotion && !motionBound && hasDeviceMotionApi) {
                    window.addEventListener("devicemotion", onDeviceMotion, { passive: true });
                    motionBound = true;
                    diagnostics.listenerActive = true;
                }
                if (allowOrientation && !orientationBound && hasDeviceOrientationApi) {
                    window.addEventListener("deviceorientation", onDeviceOrientation, { passive: true });
                    orientationBound = true;
                    diagnostics.orientationListenerActive = true;
                }
                if (withAckShaker && allowMotion) {
                    triggerShake({ intensity: shakeConfig.threshold + 2, subtleAck: true });
                }
            }
        }

        function handlePermissionDenied(errMsg) {
            permissionDecidedThisPage = true;
            diagnostics.permissionStatus = errMsg ? "error" : "denied";
            diagnostics.orientationPermissionStatus = errMsg ? "error" : "denied";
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

        /* MUST invoke BOTH motion and orientation requestPermission() synchronously inside click stack */
        function requestMotionPermissionSync(withAckShaker) {
            if (destroyed || (!hasDeviceMotionApi && !hasDeviceOrientationApi)) {
                diagnostics.permissionStatus = "unsupported";
                diagnostics.orientationPermissionStatus = "unsupported";
                return Promise.resolve("unsupported");
            }
            if (!window.isSecureContext) {
                diagnostics.permissionStatus = "insecure-context";
                diagnostics.orientationPermissionStatus = "insecure-context";
                diagnostics.lastError = "Requires HTTPS or localhost";
                return Promise.resolve("insecure-context");
            }
            if (!requiresExplicitPermission) {
                handlePermissionGranted(false, hasDeviceMotionApi, hasDeviceOrientationApi);
                return Promise.resolve("granted");
            }
            if (readStoredMotionPermission() === "denied" || (permissionDecidedThisPage && diagnostics.permissionStatus === "denied")) {
                return Promise.resolve("denied");
            }
            if (permissionInFlight) {
                return Promise.resolve("pending");
            }

            permissionInFlight = true;
            let motionPromise = Promise.resolve(hasDeviceMotionApi ? "granted" : "unsupported");
            let orientationPromise = Promise.resolve(hasDeviceOrientationApi ? "granted" : "unsupported");
            try {
                if (requiresMotionPermission) {
                    motionPromise = Promise.resolve(window.DeviceMotionEvent.requestPermission());
                }
                if (requiresOrientationPermission) {
                    orientationPromise = Promise.resolve(window.DeviceOrientationEvent.requestPermission());
                }
            } catch (syncErr) {
                permissionInFlight = false;
                const msg = syncErr && syncErr.message ? syncErr.message : String(syncErr || "Blocked");
                handlePermissionDenied(msg);
                return Promise.resolve("error");
            }

            return Promise.all([
                motionPromise.catch(function () { return "denied"; }),
                orientationPromise.catch(function () { return "denied"; })
            ])
                .then(function (results) {
                    permissionInFlight = false;
                    const motionGranted = results[0] === "granted";
                    const orientationGranted = results[1] === "granted";
                    if (motionGranted || orientationGranted) {
                        handlePermissionGranted(Boolean(withAckShaker), motionGranted, orientationGranted);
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

        /* ------------------------------------------------------------------ */
        /* Falling Currency Notes Lifecycle & Visibility Pausing              */
        /* ------------------------------------------------------------------ */

        const CURRENCY_NOTE_COUNT = 5;
        const CURRENCY_STAGGER_MS = 1500;
        const CURRENCY_CYCLE_MS = CURRENCY_NOTE_COUNT * CURRENCY_STAGGER_MS;
        const currencyLayer = document.getElementById("spendingCardCurrencyLayer");
        const currencyNotes = currencyLayer ? Array.from(currencyLayer.querySelectorAll(".spending-note")) : [];
        const LANE_OFFSETS_CQW = [0, 2.2, -2.4, 1.4, -1.8, 2.8, -1.2];
        const notePassCounts = currencyNotes.map(function () { return 0; });
        let currencyObserver = null;
        let isCurrencyOffscreen = false;

        function syncCurrencyPlayState() {
            const shouldPause = destroyed || isCurrencyOffscreen || document.visibilityState === "hidden" || isReducedMotion();
            stage.classList.toggle("is-currency-paused", shouldPause);
        }

        function onNoteFallIteration(event) {
            if (!event || !event.target || !event.target.classList || !event.target.classList.contains("spending-note")) {
                return;
            }
            const noteEl = event.target;
            const idx = Number(noteEl.getAttribute("data-note-index") || 0);
            const pass = (notePassCounts[idx] || 0) + 1;
            notePassCounts[idx] = pass;
            const offset = LANE_OFFSETS_CQW[(pass + idx * 2) % LANE_OFFSETS_CQW.length] || 0;
            noteEl.style.setProperty("--note-lane-offset", offset.toFixed(2) + "cqw");
        }

        if (currencyNotes.length > 0) {
            currencyNotes.forEach(function (noteEl) {
                noteEl.addEventListener("animationiteration", onNoteFallIteration);
            });
            if (typeof IntersectionObserver !== "undefined") {
                currencyObserver = new IntersectionObserver(function (entries) {
                    if (!entries || !entries.length) return;
                    isCurrencyOffscreen = !entries[0].isIntersecting;
                    syncCurrencyPlayState();
                }, { threshold: 0.02 });
                currencyObserver.observe(stage);
            }
            syncCurrencyPlayState();
        }

        function onVisibilityChange() {
            syncCurrencyPlayState();
            if (document.visibilityState === "hidden") {
                resetShakeVisuals();
                resetGyroVisuals();
            }
        }

        function destroyMotion() {
            if (destroyed) return;
            destroyed = true;
            if (typeof cleanupPointerTilt === "function") {
                cleanupPointerTilt();
            }
            resetShakeVisuals();
            resetGyroVisuals();
            unbindTapPermissionListeners();
            removeMotionChip();
            unbindMotionListener();
            document.removeEventListener("visibilitychange", onVisibilityChange);
            window.removeEventListener("pagehide", destroyMotion);
            if (domObserver) {
                domObserver.disconnect();
                domObserver = null;
            }
            if (currencyObserver) {
                currencyObserver.disconnect();
                currencyObserver = null;
            }
            currencyNotes.forEach(function (noteEl) {
                noteEl.removeEventListener("animationiteration", onNoteFallIteration);
            });
            syncCurrencyPlayState();
        }

        document.addEventListener("visibilitychange", onVisibilityChange);
        window.addEventListener("pagehide", destroyMotion);

        if (reducedMotion) {
            diagnostics.permissionStatus = "reduced-motion";
            diagnostics.orientationPermissionStatus = "reduced-motion";
        } else if (!hasDeviceMotionApi && !hasDeviceOrientationApi) {
            diagnostics.permissionStatus = window.isSecureContext ? "unsupported" : "insecure-context";
            diagnostics.orientationPermissionStatus = diagnostics.permissionStatus;
            diagnostics.lastError = window.isSecureContext ? "" : "HTTPS required for motion and orientation APIs";
        } else {
            const cachedPerm = readStoredMotionPermission();

            if (!requiresExplicitPermission) {
                diagnostics.permissionStatus = hasDeviceMotionApi ? "granted" : "unsupported";
                diagnostics.orientationPermissionStatus = hasDeviceOrientationApi ? "granted" : "unsupported";
                bindMotionListener();
            } else if (cachedPerm === "denied") {
                diagnostics.permissionStatus = "denied";
                diagnostics.orientationPermissionStatus = "denied";
            } else if (!isAppleTouchDevice && navigator.permissions && typeof navigator.permissions.query === "function") {
                /* On Android/Chromium where requestPermission exists cleanly, silently check if already granted */
                diagnostics.permissionStatus = "checking";
                navigator.permissions.query({ name: "accelerometer" }).then(function (permObj) {
                    if (destroyed) return;
                    if (permObj && permObj.state === "granted") {
                        handlePermissionGranted(false, hasDeviceMotionApi, hasDeviceOrientationApi);
                    } else if (permObj && permObj.state === "denied") {
                        handlePermissionDenied("");
                    } else {
                        diagnostics.permissionStatus = "prompt-required";
                        diagnostics.orientationPermissionStatus = "prompt-required";
                        ensureMotionChip();
                        card.addEventListener("click", onUserActivationClick, { passive: true });
                    }
                }).catch(function () {
                    if (destroyed) return;
                    diagnostics.permissionStatus = "prompt-required";
                    diagnostics.orientationPermissionStatus = "prompt-required";
                    ensureMotionChip();
                    card.addEventListener("click", onUserActivationClick, { passive: true });
                });
            } else {
                /* On iOS Safari: DO NOT auto-request or attach listener until user gesture grants permission */
                diagnostics.permissionStatus = "prompt-required";
                diagnostics.orientationPermissionStatus = "prompt-required";
                ensureMotionChip();
                card.addEventListener("click", onUserActivationClick, { passive: true });
            }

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
            getCurrencyState: function () {
                return {
                    noteCount: currencyNotes.length,
                    expectedNoteCount: CURRENCY_NOTE_COUNT,
                    staggerMs: CURRENCY_STAGGER_MS,
                    cycleMs: CURRENCY_CYCLE_MS,
                    paused: stage.classList.contains("is-currency-paused"),
                    offscreen: isCurrencyOffscreen,
                    reducedMotion: isReducedMotion(),
                    passCounts: notePassCounts.slice()
                };
            },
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
            configureGyro: function (opts) {
                if (!opts || typeof opts !== "object") return Object.assign({}, gyroConfig);
                if (typeof opts.enabled === "boolean") {
                    gyroConfig.enabled = opts.enabled;
                    if (!opts.enabled) resetGyroVisuals();
                }
                if (Number.isFinite(opts.sensitivity) && opts.sensitivity > 0) {
                    gyroConfig.sensitivity = opts.sensitivity;
                }
                if (Number.isFinite(opts.maxTiltXDeg) && opts.maxTiltXDeg > 0) {
                    gyroConfig.maxTiltXDeg = opts.maxTiltXDeg;
                }
                if (Number.isFinite(opts.maxTiltYDeg) && opts.maxTiltYDeg > 0) {
                    gyroConfig.maxTiltYDeg = opts.maxTiltYDeg;
                }
                if (Number.isFinite(opts.maxRotZDeg) && opts.maxRotZDeg > 0) {
                    gyroConfig.maxRotZDeg = opts.maxRotZDeg;
                }
                if (Number.isFinite(opts.smoothingRate) && opts.smoothingRate > 0) {
                    gyroConfig.smoothingRate = opts.smoothingRate;
                }
                if (Number.isFinite(opts.translationSmoothingRate) && opts.translationSmoothingRate > 0) {
                    gyroConfig.translationSmoothingRate = opts.translationSmoothingRate;
                }
                if (Number.isFinite(opts.deadzoneDeg) && opts.deadzoneDeg >= 0) {
                    gyroConfig.deadzoneDeg = opts.deadzoneDeg;
                }
                if (Number.isFinite(opts.maxShiftPx) && opts.maxShiftPx > 0) {
                    gyroConfig.maxShiftPx = opts.maxShiftPx;
                }
                if (Number.isFinite(opts.maxLiftPx) && opts.maxLiftPx >= 0) {
                    gyroConfig.maxLiftPx = opts.maxLiftPx;
                }
                return Object.assign({}, gyroConfig);
            },
            getGyroConfig: function () {
                return Object.assign({}, gyroConfig);
            },
            calibrateGyro: calibrateGyro,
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
