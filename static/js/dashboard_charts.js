(function () {
    "use strict";

    const SVG_NS = "http://www.w3.org/2000/svg";
    const DONUT_RADIUS = 60;
    const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS;

    function prefersReducedMotion() {
        return Boolean(
            window.SpendlyMotion &&
            typeof window.SpendlyMotion.prefersReducedMotion === "function" &&
            window.SpendlyMotion.prefersReducedMotion()
        );
    }

    function formatInrCompact(value) {
        const num = Number(value || 0);
        if (num >= 100000) {
            return "₹" + (num / 100000).toFixed(1).replace(/\.0$/, "") + "L";
        }
        if (num >= 1000) {
            return "₹" + (num / 1000).toFixed(1).replace(/\.0$/, "") + "k";
        }
        return "₹" + Math.round(num);
    }

    function createSvgEl(tag, attrs) {
        const el = document.createElementNS(SVG_NS, tag);
        if (attrs) {
            Object.keys(attrs).forEach(function (k) {
                el.setAttribute(k, String(attrs[k]));
            });
        }
        return el;
    }

    function initDashboardCharts() {
        const chartWrap = document.getElementById("categoryChartWrap");
        const donutSvg = document.getElementById("categoryDonutSvg");
        const donutSlicesGroup = document.getElementById("categoryDonutSlices");
        const donutTotalEl = document.getElementById("donutCenterTotal");
        const donutLabelEl = document.getElementById("donutCenterLabel");
        const donutSubEl = document.getElementById("donutCenterSub");

        const trendSvg = document.getElementById("spendingTrendSvg");
        const trendMetaEl = document.getElementById("spendingTrendMeta");
        const weeklyTrendSvg = document.getElementById("weeklyTrendSvg");
        const weeklyTrendMetaEl = document.getElementById("weeklyTrendMeta");
        const monthlyTrendSvg = document.getElementById("monthlyTrendSvg");
        const monthlyTrendMetaEl = document.getElementById("monthlyTrendMeta");
        const chartBar = document.getElementById("categoryChartBar");
        const tooltipEl = document.getElementById("chartTooltip");
        const tooltipDot = document.getElementById("chartTooltipDot");
        const tooltipTitle = document.getElementById("chartTooltipTitle");
        const tooltipValue = document.getElementById("chartTooltipValue");
        const tooltipMeta = document.getElementById("chartTooltipMeta");
        const breakdownSection = document.getElementById("categoryBreakdownSection");

        if (!chartWrap) {
            return;
        }

        let state = {
            categories: [],
            timeline: [],
            weeklyTimeline: [],
            monthlyTimeline: [],
            totalFormatted: "₹0.00",
            activeCategory: "all",
            activeDay: null,
            hoveredCategory: null,
            hasRevealed: false,
            onCategorySelect: null,
            onDaySelect: null,
        };
        let lastPointerType = "mouse";

        chartWrap.addEventListener("pointerdown", function (event) {
            lastPointerType = event.pointerType || "mouse";
        }, true);

        function clearActiveBars(exceptSvg) {
            chartWrap.querySelectorAll(".trend-col.is-active").forEach(function (col) {
                if (!exceptSvg || !exceptSvg.contains(col) || col.closest("svg") !== exceptSvg) {
                    col.classList.remove("is-active");
                }
            });
        }

        /* -------------------------------------------------------------- */
        /* Interactive Glass Tooltip                                      */
        /* -------------------------------------------------------------- */

        function hideTooltip() {
            if (!tooltipEl) return;
            tooltipEl.classList.remove("is-visible");
            tooltipEl.setAttribute("aria-hidden", "true");
        }

        function showTooltipForTarget(targetEl, info) {
            if (!tooltipEl || !targetEl || !chartWrap) return;

            const wrapRect = chartWrap.getBoundingClientRect();
            const targetRect = targetEl.getBoundingClientRect();
            if (!wrapRect.width || !targetRect.width) return;

            if (tooltipDot) {
                tooltipDot.className = "chart-tooltip-dot " + (info.dotClass || "category-dot-default");
            }
            if (tooltipTitle) tooltipTitle.textContent = info.title || "";
            if (tooltipValue) tooltipValue.textContent = info.value || "";
            if (tooltipMeta) tooltipMeta.textContent = info.meta || "";

            tooltipEl.classList.add("is-visible");
            tooltipEl.setAttribute("aria-hidden", "false");

            const tipRect = tooltipEl.getBoundingClientRect();
            const rawLeft = (targetRect.left - wrapRect.left) + (targetRect.width / 2) - (tipRect.width / 2);
            const maxLeft = Math.max(8, wrapRect.width - tipRect.width - 8);
            const left = Math.max(8, Math.min(maxLeft, rawLeft));

            let top = (targetRect.top - wrapRect.top) - tipRect.height - 10;
            if (top < 6) {
                top = (targetRect.bottom - wrapRect.top) + 10;
            }

            tooltipEl.style.transform = "translate3d(" + left.toFixed(1) + "px, " + top.toFixed(1) + "px, 0)";
        }

        /* -------------------------------------------------------------- */
        /* Donut Center Readout & Coordinated Category Highlighting       */
        /* -------------------------------------------------------------- */

        function updateDonutCenter(hoveredKey) {
            if (!donutTotalEl || !donutLabelEl || !donutSubEl) return;

            const match = hoveredKey
                ? state.categories.find(function (c) { return c.key === hoveredKey; })
                : null;

            if (match) {
                donutLabelEl.textContent = match.category;
                donutTotalEl.textContent = match.formatted_total;
                const countText = match.count === 1 ? "1 item" : match.count + " items";
                donutSubEl.textContent = match.pct + "% · " + countText;
                return;
            }

            donutLabelEl.textContent = "Total spent";
            donutTotalEl.textContent = state.totalFormatted || "₹0.00";
            const catCount = state.categories.length;
            donutSubEl.textContent = catCount === 1 ? "1 category" : catCount + " categories";
        }

        function applyCategoryHighlight(focusKey) {
            state.hoveredCategory = focusKey || null;
            const effectiveKey = state.hoveredCategory || (state.activeCategory !== "all" ? state.activeCategory : null);

            if (donutSvg && donutSlicesGroup) {
                donutSvg.classList.toggle("has-focus", Boolean(effectiveKey));
                donutSlicesGroup.querySelectorAll(".donut-slice").forEach(function (slice) {
                    const sliceKey = slice.getAttribute("data-category-key");
                    slice.classList.toggle("is-highlighted", Boolean(effectiveKey && sliceKey === effectiveKey));
                });
            }

            if (chartBar) {
                chartBar.classList.toggle("has-focus", Boolean(effectiveKey));
                chartBar.querySelectorAll(".category-chart-segment").forEach(function (seg) {
                    const segKey = seg.getAttribute("data-category-filter");
                    seg.classList.toggle("is-highlighted", Boolean(effectiveKey && segKey === effectiveKey));
                });
            }

            document.querySelectorAll(".category-item[data-category-filter]").forEach(function (row) {
                const rowKey = row.getAttribute("data-category-filter");
                row.classList.toggle("is-hover-linked", Boolean(state.hoveredCategory && rowKey === state.hoveredCategory));
            });

            updateDonutCenter(effectiveKey);
        }

        /* -------------------------------------------------------------- */
        /* Render Interactive SVG Donut Chart                             */
        /* -------------------------------------------------------------- */

        function renderDonut(categories, animate) {
            if (!donutSvg || !donutSlicesGroup) return;
            donutSlicesGroup.innerHTML = "";
            const list = Array.isArray(categories) ? categories : [];
            if (!list.length) {
                updateDonutCenter(null);
                return;
            }

            const gapLen = list.length > 1 ? 3.2 : 0;
            let cumulativeLen = 0;
            const sliceNodes = [];

            list.forEach(function (cat, idx) {
                const pct = Math.max(0, Number(cat.pct || 0));
                const rawLen = (pct / 100) * DONUT_CIRCUMFERENCE;
                const drawLen = Math.max(list.length > 1 ? 3 : rawLen, rawLen - gapLen);
                const offset = -cumulativeLen;
                cumulativeLen += rawLen;

                const key = cat.key || "other";
                const countLabel = cat.count === 1 ? "1 item" : cat.count + " items";

                const circle = createSvgEl("circle", {
                    cx: "90",
                    cy: "90",
                    r: String(DONUT_RADIUS),
                    fill: "none",
                    "stroke-width": "18",
                    "stroke-linecap": list.length > 1 ? "round" : "butt",
                    "stroke-dasharray": (animate && !prefersReducedMotion())
                        ? ("0 " + DONUT_CIRCUMFERENCE.toFixed(2))
                        : (drawLen.toFixed(2) + " " + DONUT_CIRCUMFERENCE.toFixed(2)),
                    "stroke-dashoffset": offset.toFixed(2),
                    transform: "rotate(-90 90 90)",
                    class: "donut-slice category-stroke-" + key,
                    tabindex: "0",
                    role: "button",
                    "aria-label": cat.category + ": " + cat.formatted_total + " (" + cat.pct + "%)",
                    "data-category-key": key,
                    "data-target-len": drawLen.toFixed(2),
                });

                function handleHover() {
                    applyCategoryHighlight(key);
                    showTooltipForTarget(circle, {
                        dotClass: "category-dot-" + key,
                        title: cat.category,
                        value: cat.formatted_total,
                        meta: cat.pct + "% · " + countLabel,
                    });
                }

                function handleLeave() {
                    applyCategoryHighlight(null);
                    hideTooltip();
                }

                circle.addEventListener("mouseenter", handleHover);
                circle.addEventListener("focus", handleHover);
                circle.addEventListener("mouseleave", handleLeave);
                circle.addEventListener("blur", handleLeave);
                circle.addEventListener("click", function () {
                    if (typeof state.onCategorySelect === "function") {
                        state.onCategorySelect(key);
                    }
                });
                circle.addEventListener("keydown", function (event) {
                    if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        if (typeof state.onCategorySelect === "function") {
                            state.onCategorySelect(key);
                        }
                    }
                });

                donutSlicesGroup.appendChild(circle);
                sliceNodes.push({ node: circle, drawLen: drawLen, idx: idx });
            });

            if (animate && !prefersReducedMotion()) {
                window.requestAnimationFrame(function () {
                    window.requestAnimationFrame(function () {
                        sliceNodes.forEach(function (entry) {
                            window.setTimeout(function () {
                                entry.node.setAttribute(
                                    "stroke-dasharray",
                                    entry.drawLen.toFixed(2) + " " + DONUT_CIRCUMFERENCE.toFixed(2)
                                );
                            }, entry.idx * 55);
                        });
                    });
                });
            }

            applyCategoryHighlight(null);
        }

        function renderAxisTicksWithSpacing(svgEl, items, opts) {
            if (!svgEl || !Array.isArray(items) || !items.length) return;
            const rect = svgEl.getBoundingClientRect ? svgEl.getBoundingClientRect() : null;
            const fallbackRenderedW = window.innerWidth && window.innerWidth < 480
                ? Math.max(220, window.innerWidth - 72)
                : opts.viewBoxW;
            const renderedW = (rect && rect.width > 40) ? rect.width : fallbackRenderedW;
            const pxPerUnit = Math.max(0.45, renderedW / opts.viewBoxW);
            const minGapSvg = 10 / pxPerUnit;

            function estimateHalfWidthSvg(text) {
                const len = String(text || "").length;
                return Math.max(18, (len * 6.4 + 4) / pxPerUnit) * 0.5;
            }

            function getSpanForItem(item, textEl) {
                let textW = estimateHalfWidthSvg(item.text) * 2;
                if (textEl && typeof textEl.getComputedTextLength === "function") {
                    const computed = textEl.getComputedTextLength();
                    if (Number.isFinite(computed) && computed > 0) {
                        textW = computed;
                    }
                }
                const half = textW * 0.5;
                let anchor = "middle";
                let left = item.x - half;
                let right = item.x + half;
                if (left < opts.padLeft - 4) {
                    anchor = "start";
                    left = item.x;
                    right = item.x + textW;
                } else if (right > opts.viewBoxW - opts.padRight + 4) {
                    anchor = "end";
                    left = item.x - textW;
                    right = item.x;
                }
                return { anchor: anchor, left: left, right: right };
            }

            const n = items.length;
            const maxChars = items.reduce(function (m, it) {
                return Math.max(m, String(it.text || "").length);
            }, 4);
            const estSlotNeededSvg = Math.max(46, maxChars * 6.4 + 14) / pxPerUnit;
            const slotW = n > 1 ? Math.max(1, (items[n - 1].x - items[0].x) / (n - 1)) : opts.viewBoxW;
            const stride = Math.max(1, Math.ceil(estSlotNeededSvg / slotW));

            const candidateIndices = [];
            for (let i = 0; i < n; i += stride) {
                candidateIndices.push(i);
            }
            if (n > 1 && candidateIndices[candidateIndices.length - 1] !== n - 1) {
                candidateIndices.push(n - 1);
            }

            const rendered = [];
            candidateIndices.forEach(function (idx, pos) {
                const item = items[idx];
                if (!item || !item.text) return;
                const textEl = createSvgEl("text", {
                    x: item.x.toFixed(1),
                    y: opts.y,
                    "text-anchor": "middle",
                    class: opts.labelClass,
                });
                textEl.textContent = item.text;
                svgEl.appendChild(textEl);

                const span = getSpanForItem(item, textEl);
                textEl.setAttribute("text-anchor", span.anchor);

                if (rendered.length > 0) {
                    const prev = rendered[rendered.length - 1];
                    if (prev.span.right + minGapSvg > span.left) {
                        if (pos === candidateIndices.length - 1 && rendered.length >= 2) {
                            const dropped = rendered.pop();
                            if (dropped.el.parentNode) dropped.el.parentNode.removeChild(dropped.el);
                            const newPrev = rendered[rendered.length - 1];
                            if (newPrev.span.right + minGapSvg > span.left) {
                                if (textEl.parentNode) textEl.parentNode.removeChild(textEl);
                                return;
                            }
                        } else {
                            if (textEl.parentNode) textEl.parentNode.removeChild(textEl);
                            return;
                        }
                    }
                }
                rendered.push({ el: textEl, span: span });
            });
        }

        /* -------------------------------------------------------------- */
        /* Render Interactive Spending Trend Bar Chart                    */
        /* -------------------------------------------------------------- */

        function renderTrend(timeline, animate) {
            if (!trendSvg) return;
            trendSvg.innerHTML = "";
            const points = Array.isArray(timeline) ? timeline : [];

            if (trendMetaEl) {
                if (!points.length) {
                    trendMetaEl.textContent = "No daily activity";
                } else if (points.length === 1) {
                    trendMetaEl.textContent = "1 active day";
                } else {
                    trendMetaEl.textContent = points.length + " active days";
                }
            }

            if (!points.length) {
                return;
            }

            const W = 360;
            const H = 160;
            const padLeft = 44;
            const padRight = 10;
            const padTop = 16;
            const padBottom = 26;
            const plotW = W - padLeft - padRight;
            const plotH = H - padTop - padBottom;
            const totalVolume = points.reduce(function (acc, pt) {
                return acc + Number(pt.total || 0);
            }, 0);
            const avgVal = points.length > 0 ? totalVolume / points.length : 0;
            const maxVal = Math.max.apply(null, points.map(function (p) { return Number(p.total || 0); }).concat([1]));

            /* Gridlines & Y-axis labels */
            const gridLevels = [0, 0.5, 1];
            gridLevels.forEach(function (ratio) {
                const y = padTop + plotH * (1 - ratio);
                trendSvg.appendChild(createSvgEl("line", {
                    x1: padLeft,
                    y1: y.toFixed(1),
                    x2: W - padRight,
                    y2: y.toFixed(1),
                    class: ratio === 0 ? "trend-axis-base" : "trend-grid-line",
                }));

                const labelVal = maxVal * ratio;
                const label = createSvgEl("text", {
                    x: padLeft - 6,
                    y: (y + 3).toFixed(1),
                    "text-anchor": "end",
                    class: "trend-axis-label",
                });
                label.textContent = ratio === 0 ? "₹0" : formatInrCompact(labelVal);
                trendSvg.appendChild(label);
            });

            /* Daily average benchmark reference line */
            if (points.length > 1 && avgVal > 0 && avgVal < maxVal) {
                const avgY = padTop + plotH * (1 - (avgVal / maxVal));
                trendSvg.appendChild(createSvgEl("line", {
                    x1: padLeft,
                    y1: avgY.toFixed(1),
                    x2: W - padRight,
                    y2: avgY.toFixed(1),
                    class: "trend-avg-line",
                }));
                const avgLabel = createSvgEl("text", {
                    x: W - padRight,
                    y: Math.max(padTop + 9, avgY - 4).toFixed(1),
                    "text-anchor": "end",
                    class: "trend-avg-label",
                });
                avgLabel.textContent = "Avg " + formatInrCompact(avgVal);
                trendSvg.appendChild(avgLabel);
            }

            const slotW = plotW / points.length;
            const barW = Math.max(8, Math.min(28, slotW * 0.56));
            const shouldAnimate = animate && !prefersReducedMotion();

            const barElements = [];
            const tickItems = [];

            points.forEach(function (pt, idx) {
                const amount = Number(pt.total || 0);
                const ratio = maxVal > 0 ? amount / maxVal : 0;
                const barH = Math.max(4, ratio * plotH);
                const centerX = padLeft + slotW * idx + slotW / 2;
                const barX = centerX - barW / 2;
                const barY = padTop + plotH - barH;
                const pointIsoDate = pt.date || pt.iso_date || "";
                const isSelectedDay = Boolean(state.activeDay && pointIsoDate === state.activeDay);

                const group = createSvgEl("g", {
                    class: "trend-col" + (isSelectedDay ? " is-selected-day" : ""),
                    tabindex: "0",
                    role: "button",
                    "aria-pressed": isSelectedDay ? "true" : "false",
                    "data-iso-date": pointIsoDate,
                    "aria-label": (pt.formatted_date || pt.label) + ": " + pt.formatted_total + " (" + pt.count + " items). Activate to filter this day.",
                });

                const guide = createSvgEl("line", {
                    x1: centerX.toFixed(1),
                    y1: padTop,
                    x2: centerX.toFixed(1),
                    y2: padTop + plotH,
                    class: "trend-hover-guide",
                });

                const bar = createSvgEl("rect", {
                    x: barX.toFixed(1),
                    y: barY.toFixed(1),
                    width: barW.toFixed(1),
                    height: barH.toFixed(1),
                    rx: Math.min(6, barW / 2).toFixed(1),
                    class: "trend-bar" + (shouldAnimate ? " is-entering" : ""),
                });

                if (shouldAnimate) {
                    bar.style.transformOrigin = centerX.toFixed(1) + "px " + (padTop + plotH).toFixed(1) + "px";
                    bar.style.transform = "scaleY(0)";
                }

                const hit = createSvgEl("rect", {
                    x: (padLeft + slotW * idx).toFixed(1),
                    y: padTop,
                    width: slotW.toFixed(1),
                    height: plotH,
                    fill: "transparent",
                    class: "trend-hit-area",
                });

                group.appendChild(guide);
                group.appendChild(bar);
                group.appendChild(hit);

                tickItems.push({
                    idx: idx,
                    x: centerX,
                    text: pt.label || pt.date || "",
                });

                const countText = pt.count === 1 ? "1 expense" : pt.count + " expenses";

                function showBarTip() {
                    clearActiveBars();
                    group.classList.add("is-active");
                    showTooltipForTarget(bar, {
                        dotClass: "trend-tooltip-dot",
                        title: pt.formatted_date || pt.label,
                        value: pt.formatted_total,
                        meta: countText + (typeof state.onDaySelect === "function" ? " · Tap to filter" : ""),
                    });
                }

                function hideBarTip() {
                    group.classList.remove("is-active");
                    hideTooltip();
                }

                function selectDay() {
                    if (lastPointerType === "touch") {
                        showBarTip();
                    }
                    if (typeof state.onDaySelect === "function" && pointIsoDate) {
                        state.onDaySelect(pointIsoDate, pt);
                    }
                }

                group.addEventListener("mouseenter", showBarTip);
                group.addEventListener("focus", showBarTip);
                group.addEventListener("mouseleave", hideBarTip);
                group.addEventListener("blur", hideBarTip);
                group.addEventListener("click", function (event) {
                    event.stopPropagation();
                    selectDay();
                });
                group.addEventListener("keydown", function (event) {
                    if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        selectDay();
                    }
                });

                trendSvg.appendChild(group);
                barElements.push({ bar: bar, idx: idx });
            });

            renderAxisTicksWithSpacing(trendSvg, tickItems, {
                viewBoxW: W,
                y: H - 6,
                padLeft: padLeft,
                padRight: padRight,
                labelClass: "trend-axis-label",
            });

            if (shouldAnimate) {
                window.requestAnimationFrame(function () {
                    window.requestAnimationFrame(function () {
                        barElements.forEach(function (item) {
                            window.setTimeout(function () {
                                item.bar.style.transform = "scaleY(1)";
                            }, Math.min(280, item.idx * 32));
                        });
                    });
                });
            }
        }

        function renderAggregateTrendBars(targetSvg, points, opts, animate) {
            if (!targetSvg) return;
            targetSvg.innerHTML = "";

            const pts = Array.isArray(points) ? points : [];
            if (opts.metaEl) {
                opts.metaEl.textContent = pts.length === 1
                    ? ("1 " + opts.singularUnit)
                    : (pts.length + " " + opts.pluralUnit);
            }

            const width = 360;
            const height = 160;
            const padLeft = 42;
            const padRight = 14;
            const padTop = 18;
            const padBottom = 30;
            const plotW = width - padLeft - padRight;
            const plotH = height - padTop - padBottom;
            const baseY = padTop + plotH;

            if (!pts.length) {
                const emptyText = createSvgEl("text", {
                    x: width / 2,
                    y: height / 2,
                    "text-anchor": "middle",
                    class: "trend-empty-text",
                });
                emptyText.textContent = opts.emptyText;
                targetSvg.appendChild(emptyText);
                return;
            }

            const maxVal = Math.max(
                pts.reduce(function (acc, p) {
                    return Math.max(acc, Number(p.expense_total || 0));
                }, 0),
                1
            );

            [0, 0.5, 1].forEach(function (ratio) {
                const y = (baseY - plotH * ratio).toFixed(1);
                targetSvg.appendChild(
                    createSvgEl("line", {
                        x1: padLeft,
                        y1: y,
                        x2: width - padRight,
                        y2: y,
                        class: ratio === 0 ? "trend-baseline" : "trend-grid-line",
                    })
                );
                const axisLabel = createSvgEl("text", {
                    x: padLeft - 6,
                    y: Number(y) + 3,
                    "text-anchor": "end",
                    class: "trend-axis-label",
                });
                axisLabel.textContent = ratio === 0 ? "₹0" : formatInrCompact(maxVal * ratio);
                targetSvg.appendChild(axisLabel);
            });

            const shouldAnimate = animate && !prefersReducedMotion();
            const count = pts.length;
            const slotW = plotW / count;
            const barW = Math.max(12, Math.min(34, slotW * 0.52));
            const barsToAnimate = [];
            const aggTickItems = [];

            pts.forEach(function (pt, idx) {
                const spent = Number(pt.expense_total || 0);
                const barH = spent > 0 ? Math.max(4, (spent / maxVal) * plotH) : 2;
                const centerX = padLeft + slotW * idx + slotW / 2;
                const x = centerX - barW / 2;
                const y = baseY - barH;
                const tipTitle = opts.getTitle(pt);
                const expCount = Number(pt.expense_count || 0);

                const group = createSvgEl("g", {
                    class: "trend-col",
                    tabindex: "0",
                    role: "img",
                    "aria-label": tipTitle + ": " + (pt.formatted_expense_total || "₹0.00"),
                });

                const bar = createSvgEl("rect", {
                    x: x.toFixed(1),
                    y: y.toFixed(1),
                    width: barW.toFixed(1),
                    height: barH.toFixed(1),
                    rx: Math.min(6, barW / 2).toFixed(1),
                    class: "trend-bar",
                });

                const hit = createSvgEl("rect", {
                    x: (padLeft + slotW * idx).toFixed(1),
                    y: padTop,
                    width: slotW.toFixed(1),
                    height: plotH,
                    fill: "transparent",
                    class: "trend-hit-area",
                });

                if (shouldAnimate) {
                    bar.style.transformOrigin = "center " + baseY + "px";
                    bar.style.transform = "scaleY(0.05)";
                }

                aggTickItems.push({
                    idx: idx,
                    x: centerX,
                    text: pt.label || opts.getFallbackLabel(pt) || "",
                });

                const showTip = function () {
                    clearActiveBars();
                    group.classList.add("is-active");
                    showTooltipForTarget(bar, {
                        dotClass: "category-dot-default",
                        title: tipTitle,
                        value: pt.formatted_expense_total || "₹0.00",
                        meta: expCount + (expCount === 1 ? " expense" : " expenses"),
                    });
                };
                const hideTip = function () {
                    group.classList.remove("is-active");
                    hideTooltip();
                };

                group.addEventListener("mouseenter", showTip);
                group.addEventListener("focus", showTip);
                group.addEventListener("mouseleave", hideTip);
                group.addEventListener("blur", hideTip);
                group.addEventListener("click", function (event) {
                    event.stopPropagation();
                    if (group.classList.contains("is-active") && lastPointerType === "touch") {
                        hideTip();
                    } else {
                        showTip();
                    }
                });

                group.appendChild(bar);
                group.appendChild(hit);
                targetSvg.appendChild(group);
                barsToAnimate.push({ bar: bar, idx: idx });
            });

            renderAxisTicksWithSpacing(targetSvg, aggTickItems, {
                viewBoxW: width,
                y: height - 9,
                padLeft: padLeft,
                padRight: padRight,
                labelClass: "trend-date-label",
            });

            if (shouldAnimate) {
                window.requestAnimationFrame(function () {
                    window.requestAnimationFrame(function () {
                        barsToAnimate.forEach(function (item) {
                            window.setTimeout(function () {
                                item.bar.style.transform = "scaleY(1)";
                            }, Math.min(240, item.idx * 45));
                        });
                    });
                });
            }
        }

        function renderWeeklyTrend(weeklyPoints, animate) {
            renderAggregateTrendBars(
                weeklyTrendSvg,
                weeklyPoints,
                {
                    metaEl: weeklyTrendMetaEl,
                    singularUnit: "week",
                    pluralUnit: "weeks",
                    emptyText: "Weekly spending trends will appear once expenses are logged",
                    getTitle: function (pt) { return pt.range_label || pt.label || pt.week_start || ""; },
                    getFallbackLabel: function (pt) { return pt.week_start || ""; },
                },
                animate
            );
        }

        function renderMonthlyTrend(monthlyPoints, animate) {
            renderAggregateTrendBars(
                monthlyTrendSvg,
                monthlyPoints,
                {
                    metaEl: monthlyTrendMetaEl,
                    singularUnit: "month",
                    pluralUnit: "months",
                    emptyText: "Monthly spending trends will appear once expenses are logged",
                    getTitle: function (pt) { return pt.full_label || pt.label || pt.month || ""; },
                    getFallbackLabel: function (pt) { return pt.month || ""; },
                },
                animate
            );
        }

        /* -------------------------------------------------------------- */
        /* Bind Stacked Segment Bar & Category Row Hover Tooltips         */
        /* -------------------------------------------------------------- */

        function bindStackedBarTooltips() {
            if (!chartBar) return;
            chartBar.querySelectorAll(".category-chart-segment[data-category-filter]").forEach(function (seg) {
                const key = seg.getAttribute("data-category-filter") || "other";
                const cat = state.categories.find(function (c) { return c.key === key; });
                if (!cat) return;

                const countLabel = cat.count === 1 ? "1 item" : cat.count + " items";

                function onEnter() {
                    applyCategoryHighlight(key);
                    showTooltipForTarget(seg, {
                        dotClass: "category-dot-" + key,
                        title: cat.category,
                        value: cat.formatted_total,
                        meta: cat.pct + "% · " + countLabel,
                    });
                }

                function onLeave() {
                    applyCategoryHighlight(null);
                    hideTooltip();
                }

                seg.setAttribute("tabindex", "0");
                seg.addEventListener("mouseenter", onEnter);
                seg.addEventListener("focus", onEnter);
                seg.addEventListener("mouseleave", onLeave);
                seg.addEventListener("blur", onLeave);
            });
        }

        function bindCategoryRowTooltips() {
            document.querySelectorAll(".category-item[data-category-filter]").forEach(function (row) {
                const key = row.getAttribute("data-category-filter") || "other";
                row.addEventListener("mouseenter", function () {
                    applyCategoryHighlight(key);
                });
                row.addEventListener("mouseleave", function () {
                    applyCategoryHighlight(null);
                });
            });
        }

        /* -------------------------------------------------------------- */
        /* Public API                                                     */
        /* -------------------------------------------------------------- */

        function update(categories, timeline, totalFormatted, animate, monthlyTimeline, weeklyTimeline) {
            state.categories = Array.isArray(categories) ? categories : [];
            state.timeline = Array.isArray(timeline) ? timeline : [];
            if (Array.isArray(weeklyTimeline)) {
                state.weeklyTimeline = weeklyTimeline;
            }
            if (Array.isArray(monthlyTimeline)) {
                state.monthlyTimeline = monthlyTimeline;
            }
            state.totalFormatted = totalFormatted || "₹0.00";
            hideTooltip();

            const shouldAnimate = animate !== false;
            renderDonut(state.categories, shouldAnimate);
            renderTrend(state.timeline, shouldAnimate);
            renderWeeklyTrend(state.weeklyTimeline, shouldAnimate);
            renderMonthlyTrend(state.monthlyTimeline, shouldAnimate);
            bindStackedBarTooltips();
            bindCategoryRowTooltips();
        }

        function setActiveCategory(categoryKey) {
            state.activeCategory = categoryKey || "all";
            applyCategoryHighlight(null);
        }

        function setActiveDay(isoDate) {
            if (!trendSvg) return;
            state.activeDay = isoDate || null;
            trendSvg.querySelectorAll(".trend-col[data-iso-date]").forEach(function (group) {
                const isSelected = Boolean(state.activeDay && group.getAttribute("data-iso-date") === state.activeDay);
                group.classList.toggle("is-selected-day", isSelected);
                group.setAttribute("aria-pressed", isSelected ? "true" : "false");
            });
        }

        /* Hydrate initial data embedded in dashboard/analytics templates */
        const initialScript = document.getElementById("dashboardAnalyticsInitialData");
        let initialPayload = { categories: [], timeline: [], weekly_timeline: [], monthly_timeline: [], total_spent: "₹0.00" };
        if (initialScript) {
            try {
                initialPayload = JSON.parse(initialScript.textContent || "{}");
            } catch (_err) {
                initialPayload = { categories: [], timeline: [], weekly_timeline: [], monthly_timeline: [], total_spent: "₹0.00" };
            }
        }

        state.categories = Array.isArray(initialPayload.categories) ? initialPayload.categories : [];
        state.timeline = Array.isArray(initialPayload.timeline) ? initialPayload.timeline : [];
        state.weeklyTimeline = Array.isArray(initialPayload.weekly_timeline) ? initialPayload.weekly_timeline : [];
        state.monthlyTimeline = Array.isArray(initialPayload.monthly_timeline) ? initialPayload.monthly_timeline : [];
        state.totalFormatted = initialPayload.formatted_total_spent || "₹0.00";

        if (breakdownSection && "IntersectionObserver" in window && !prefersReducedMotion()) {
            updateDonutCenter(null);
            const observer = new IntersectionObserver(
                function (entries, obs) {
                    entries.forEach(function (entry) {
                        if (!entry.isIntersecting || state.hasRevealed) return;
                        state.hasRevealed = true;
                        renderDonut(state.categories, true);
                        renderTrend(state.timeline, true);
                        renderWeeklyTrend(state.weeklyTimeline, true);
                        renderMonthlyTrend(state.monthlyTimeline, true);
                        bindStackedBarTooltips();
                        bindCategoryRowTooltips();
                        obs.unobserve(entry.target);
                    });
                },
                { threshold: 0.12 }
            );
            observer.observe(breakdownSection);
        } else {
            state.hasRevealed = true;
            renderDonut(state.categories, false);
            renderTrend(state.timeline, false);
            renderWeeklyTrend(state.weeklyTimeline, false);
            renderMonthlyTrend(state.monthlyTimeline, false);
            bindStackedBarTooltips();
            bindCategoryRowTooltips();
        }

        document.addEventListener("pointerdown", function (event) {
            if (chartWrap && !chartWrap.contains(event.target)) {
                clearActiveBars();
                hideTooltip();
                applyCategoryHighlight(null);
            }
        });

        let resizeRedrawTimer = 0;
        let lastWindowWidth = window.innerWidth || 0;
        window.addEventListener("resize", function () {
            const nextW = window.innerWidth || 0;
            if (!state.hasRevealed || Math.abs(nextW - lastWindowWidth) < 8) return;
            lastWindowWidth = nextW;
            if (resizeRedrawTimer) window.clearTimeout(resizeRedrawTimer);
            resizeRedrawTimer = window.setTimeout(function () {
                renderTrend(state.timeline, false);
                renderWeeklyTrend(state.weeklyTimeline, false);
                renderMonthlyTrend(state.monthlyTimeline, false);
            }, 140);
        });

        window.SpendlyDashboardCharts = {
            update: update,
            setActiveCategory: setActiveCategory,
            setActiveDay: setActiveDay,
            highlightCategory: applyCategoryHighlight,
            setCategorySelectHandler: function (fn) {
                state.onCategorySelect = fn;
            },
            setDaySelectHandler: function (fn) {
                state.onDaySelect = fn;
            },
        };
    }

    if (document.getElementById("categoryChartWrap")) {
        initDashboardCharts();
    } else if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initDashboardCharts);
    } else {
        initDashboardCharts();
    }
})();
