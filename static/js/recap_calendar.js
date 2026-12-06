(function () {
    "use strict";

    function escapeHtml(text) {
        const div = document.createElement("div");
        div.textContent = text == null ? "" : String(text);
        return div.innerHTML;
    }

    const EDIT_ICON_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';

    function notify(type, message, options) {
        if (window.SpendlyToast && typeof window.SpendlyToast[type] === "function") {
            window.SpendlyToast[type](message, options);
        }
    }

    function shiftMonthKey(monthKey, delta) {
        const parts = String(monthKey || "").split("-");
        const year = Number(parts[0]) || new Date().getFullYear();
        const monthIdx = (Number(parts[1]) || (new Date().getMonth() + 1)) - 1;
        const dt = new Date(year, monthIdx + delta, 1);
        return dt.getFullYear() + "-" + String(dt.getMonth() + 1).padStart(2, "0");
    }

    function initRecapAndCalendar() {
        const section = document.getElementById("monthlyRecapSection");
        if (!section) return;

        const monthLabelEl = document.getElementById("recapMonthLabel");
        const prevBtn = document.getElementById("recapPrevMonthBtn");
        const nextBtn = document.getElementById("recapNextMonthBtn");
        const monthPickerEl = document.getElementById("recapMonthPicker");
        const activeDaysMetaEl = document.getElementById("recapActiveDaysMeta");

        const recapTotalEl = document.getElementById("recapTotalSpent");
        const recapDeltaEl = document.getElementById("recapComparisonBadge");
        const recapAvgDailyEl = document.getElementById("recapAvgDaily");
        const recapTopCatEl = document.getElementById("recapTopCategory");
        const recapTopCatSubEl = document.getElementById("recapTopCategorySub");
        const recapLargestEl = document.getElementById("recapLargestExpense");
        const recapLargestSubEl = document.getElementById("recapLargestExpenseSub");
        const recapPeakDayBtn = document.getElementById("recapPeakDayCard");
        const recapPeakDayValEl = document.getElementById("recapPeakDayValue");
        const recapPeakDaySubEl = document.getElementById("recapPeakDaySub");

        const calendarGridEl = document.getElementById("financialCalendarGrid");
        const dayPanelEl = document.getElementById("calendarDayPanel");
        const dayTitleEl = document.getElementById("calendarDayTitle");
        const dayTotalEl = document.getElementById("calendarDayTotal");
        const dayListEl = document.getElementById("calendarDayTxList");
        const dayEmptyEl = document.getElementById("calendarDayEmpty");
        const dayAddBtn = document.getElementById("calendarDayAddBtn");

        let currentMonth = section.getAttribute("data-month") || "";
        let selectedDate = "";
        let latestPayload = null;
        let peakIsoDate = "";

        function renderRecapMetrics(data) {
            const recap = (data && data.recap) || {};
            const comp = recap.comparison || {};

            if (monthLabelEl) monthLabelEl.textContent = data.month_label || currentMonth;
            if (monthPickerEl && currentMonth) monthPickerEl.value = currentMonth;
            if (activeDaysMetaEl) {
                const daysCount = Number(recap.active_days || 0);
                activeDaysMetaEl.textContent = daysCount === 1 ? "1 active day" : daysCount + " active days";
            }

            if (recapTotalEl) {
                const nextTotal = recap.formatted_total_spent || "₹0.00";
                if (window.SpendlyMotion && typeof window.SpendlyMotion.animateTextValue === "function") {
                    window.SpendlyMotion.animateTextValue(recapTotalEl, nextTotal);
                } else {
                    recapTotalEl.textContent = nextTotal;
                }
            }

            if (recapDeltaEl) {
                let deltaText = "No prior month baseline";
                let deltaCls = "recap-delta-pill recap-delta-pill--flat";
                if (comp.direction === "up" && comp.delta_pct !== null) {
                    deltaText = "+" + comp.delta_pct + "% vs " + (comp.prev_month_label || "last month");
                    deltaCls = "recap-delta-pill recap-delta-pill--up";
                } else if (comp.direction === "down" && comp.delta_pct !== null) {
                    deltaText = comp.delta_pct + "% vs " + (comp.prev_month_label || "last month");
                    deltaCls = "recap-delta-pill recap-delta-pill--down";
                } else if (comp.direction === "flat") {
                    deltaText = "Steady vs " + (comp.prev_month_label || "last month");
                } else if (comp.prev_total > 0) {
                    deltaText = "vs " + comp.formatted_prev_total;
                }
                recapDeltaEl.className = deltaCls;
                recapDeltaEl.textContent = deltaText;
            }

            if (recapAvgDailyEl) {
                recapAvgDailyEl.textContent = (recap.formatted_avg_daily || "₹0.00") + " / day";
            }

            if (recapTopCatEl && recapTopCatSubEl) {
                if (recap.top_category) {
                    recapTopCatEl.textContent = recap.top_category.category;
                    recapTopCatSubEl.textContent = recap.top_category.formatted_total + " · " + recap.top_category.pct + "% of month";
                } else {
                    recapTopCatEl.textContent = "—";
                    recapTopCatSubEl.textContent = "No expenses in " + (data.month_label || "month");
                }
            }

            if (recapLargestEl && recapLargestSubEl) {
                if (recap.largest_expense) {
                    recapLargestEl.textContent = recap.largest_expense.formatted_amount;
                    recapLargestSubEl.textContent = recap.largest_expense.description + " · " + recap.largest_expense.formatted_date;
                } else {
                    recapLargestEl.textContent = "₹0.00";
                    recapLargestSubEl.textContent = "No expenses yet";
                }
            }

            if (recapPeakDayValEl && recapPeakDaySubEl) {
                if (recap.most_expensive_day) {
                    peakIsoDate = recap.most_expensive_day.date || "";
                    recapPeakDayValEl.textContent = recap.most_expensive_day.formatted_date;
                    recapPeakDaySubEl.textContent = recap.most_expensive_day.formatted_total + " · Click to inspect";
                } else {
                    peakIsoDate = "";
                    recapPeakDayValEl.textContent = "—";
                    recapPeakDaySubEl.textContent = "No peak day recorded";
                }
            }
        }

        function renderCalendarCells(data) {
            if (!calendarGridEl) return;
            const calendar = (data && data.calendar) || {};
            const cells = Array.isArray(calendar.cells) ? calendar.cells : [];

            calendarGridEl.innerHTML = cells.map(function (cell) {
                if (!cell.in_month) {
                    return '<span class="calendar-cell calendar-cell--blank" aria-hidden="true"></span>';
                }
                const classes = ["calendar-cell", "calendar-cell--tier-" + Number(cell.tier || 0)];
                if (cell.is_high_spend) classes.push("is-high-spend");
                if (cell.is_today) classes.push("is-today");
                if (selectedDate && selectedDate === cell.date) classes.push("is-selected");
                if (cell.count > 0) classes.push("has-activity");

                const labelParts = [cell.formatted_date];
                if (cell.count > 0) {
                    labelParts.push(cell.formatted_total);
                    labelParts.push(cell.count === 1 ? "1 transaction" : cell.count + " transactions");
                    if (cell.is_high_spend) labelParts.push("High spend day");
                } else {
                    labelParts.push("No expenses");
                }

                return (
                    '<button type="button" class="' + classes.join(" ") + '"' +
                        ' data-calendar-date="' + escapeHtml(cell.date) + '"' +
                        ' data-calendar-total="' + escapeHtml(cell.formatted_total) + '"' +
                        ' data-calendar-label="' + escapeHtml(cell.formatted_date) + '"' +
                        ' aria-pressed="' + (selectedDate === cell.date ? "true" : "false") + '"' +
                        ' aria-label="' + escapeHtml(labelParts.join(", ")) + '">' +
                        '<span class="calendar-cell-top">' +
                            '<span class="calendar-day-num profile-tabular">' + Number(cell.day) + "</span>" +
                            (cell.is_high_spend ? '<span class="calendar-spike-dot" title="Unusually high spending day" aria-hidden="true"></span>' : "") +
                        "</span>" +
                        (cell.compact_total
                            ? '<span class="calendar-day-amt profile-tabular">' + escapeHtml(cell.compact_total) + "</span>"
                            : '<span class="calendar-day-empty-dot" aria-hidden="true"></span>') +
                    "</button>"
                );
            }).join("");
        }

        function syncSelectedCalendarHighlight() {
            if (!calendarGridEl) return;
            calendarGridEl.querySelectorAll(".calendar-cell[data-calendar-date]").forEach(function (btn) {
                const isSel = btn.getAttribute("data-calendar-date") === selectedDate;
                btn.classList.toggle("is-selected", isSel);
                btn.setAttribute("aria-pressed", isSel ? "true" : "false");
            });
        }

        let latestDayTransactions = [];

        function selectDate(isoDate, readableLabel, formattedTotal) {
            if (!isoDate) return;
            selectedDate = isoDate;
            syncSelectedCalendarHighlight();

            if (!dayPanelEl || !dayListEl || !dayEmptyEl) return;
            dayPanelEl.hidden = false;
            if (dayTitleEl) dayTitleEl.textContent = readableLabel || isoDate;
            if (dayTotalEl) dayTotalEl.textContent = formattedTotal || "";
            if (dayAddBtn) dayAddBtn.setAttribute("data-add-on-date", isoDate);

            dayListEl.innerHTML = "";
            dayEmptyEl.hidden = true;

            fetch("/api/profile/transactions?date=" + encodeURIComponent(isoDate) + "&limit=50", {
                headers: { Accept: "application/json" },
            })
                .then(function (resp) {
                    if (!resp.ok) throw new Error("Could not load transactions for date.");
                    return resp.json();
                })
                .then(function (body) {
                    const list = (body && Array.isArray(body.transactions)) ? body.transactions : [];
                    latestDayTransactions = list;
                    if (!list.length) {
                        dayListEl.hidden = true;
                        dayEmptyEl.hidden = false;
                        return;
                    }
                    dayEmptyEl.hidden = true;
                    dayListEl.hidden = false;
                    dayListEl.innerHTML = list.map(function (tx) {
                        const key = escapeHtml(tx.category_key || "other");
                        const titleText = tx.title || tx.description || tx.category || "Expense";
                        const hasDistinctNote = Boolean(tx.description && tx.description.toLowerCase() !== titleText.toLowerCase());
                        return (
                            '<li class="calendar-day-tx-item">' +
                                '<div class="calendar-day-tx-left">' +
                                    '<span class="tx-cat-dot category-dot-' + key + '" aria-hidden="true"></span>' +
                                    '<div class="calendar-day-tx-meta">' +
                                        '<span class="calendar-day-tx-desc">' + escapeHtml(titleText) + "</span>" +
                                        (hasDistinctNote ? '<span class="calendar-day-tx-sub">' + escapeHtml(tx.description) + "</span>" : "") +
                                        '<span class="category-badge category-' + key + '">' + escapeHtml(tx.category) + "</span>" +
                                        (tx.payment_method ? '<span class="tx-payment-tag">' + escapeHtml(tx.payment_method) + "</span>" : "") +
                                    "</div>" +
                                "</div>" +
                                '<div class="calendar-day-tx-right">' +
                                    '<span class="calendar-day-tx-amt profile-tabular">' + escapeHtml(tx.formatted_amount) + "</span>" +
                                    '<button type="button" class="tx-row-action-btn tx-row-edit-btn" data-calendar-tx-edit="' + escapeHtml(tx.id) + '" aria-label="Edit ' + escapeHtml(titleText) + '" title="Edit expense">' + EDIT_ICON_SVG + "</button>" +
                                "</div>" +
                            "</li>"
                        );
                    }).join("");
                })
                .catch(function (err) {
                    notify("error", err && err.message ? err.message : "Failed to load selected day.");
                });
        }

        function render(payload) {
            if (!payload) return;
            latestPayload = payload;
            currentMonth = payload.month || currentMonth;
            section.setAttribute("data-month", currentMonth);

            renderRecapMetrics(payload);
            renderCalendarCells(payload);

            if (selectedDate && selectedDate.indexOf(currentMonth + "-") === 0) {
                const cells = (payload.calendar && Array.isArray(payload.calendar.cells)) ? payload.calendar.cells : [];
                const matched = cells.find(function (c) { return c.date === selectedDate; });
                if (matched) {
                    selectDate(matched.date, matched.formatted_date, matched.formatted_total);
                }
            } else if (dayPanelEl) {
                selectedDate = "";
                dayPanelEl.hidden = true;
            }
        }

        function loadMonth(monthKey) {
            const target = monthKey || currentMonth;
            const query = target ? ("?month=" + encodeURIComponent(target)) : "";
            return fetch("/api/recap" + query, {
                headers: { Accept: "application/json" },
            })
                .then(function (resp) {
                    if (resp.redirected) {
                        window.location.href = resp.url;
                        return null;
                    }
                    if (!resp.ok) throw new Error("Failed to load monthly recap.");
                    return resp.json();
                })
                .then(function (data) {
                    if (data) render(data);
                    return data;
                })
                .catch(function (err) {
                    notify("error", err && err.message ? err.message : "Could not load monthly recap.");
                });
        }

        if (prevBtn) {
            prevBtn.addEventListener("click", function () {
                loadMonth(shiftMonthKey(currentMonth, -1));
            });
        }

        if (nextBtn) {
            nextBtn.addEventListener("click", function () {
                loadMonth(shiftMonthKey(currentMonth, 1));
            });
        }

        if (monthPickerEl) {
            monthPickerEl.addEventListener("change", function () {
                if (monthPickerEl.value) {
                    loadMonth(monthPickerEl.value);
                }
            });
        }

        if (recapPeakDayBtn) {
            recapPeakDayBtn.addEventListener("click", function () {
                if (!peakIsoDate || !latestPayload || !latestPayload.calendar) return;
                const cell = (latestPayload.calendar.cells || []).find(function (c) { return c.date === peakIsoDate; });
                if (cell) {
                    selectDate(cell.date, cell.formatted_date, cell.formatted_total);
                    if (dayPanelEl) {
                        dayPanelEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
                    }
                }
            });
        }

        if (calendarGridEl) {
            calendarGridEl.addEventListener("click", function (event) {
                const cellBtn = event.target.closest(".calendar-cell[data-calendar-date]");
                if (!cellBtn) return;
                const iso = cellBtn.getAttribute("data-calendar-date");
                const lbl = cellBtn.getAttribute("data-calendar-label") || iso;
                const tot = cellBtn.getAttribute("data-calendar-total") || "";
                selectDate(iso, lbl, tot);
            });
        }

        if (dayAddBtn) {
            dayAddBtn.addEventListener("click", function () {
                const iso = dayAddBtn.getAttribute("data-add-on-date") || selectedDate;
                if (window.SpendlyDashboard && typeof window.SpendlyDashboard.openCreateModal === "function") {
                    window.SpendlyDashboard.openCreateModal(iso);
                }
            });
        }

        if (dayListEl) {
            dayListEl.addEventListener("click", function (event) {
                const editBtn = event.target.closest("[data-calendar-tx-edit]");
                if (!editBtn) return;
                const txId = Number(editBtn.getAttribute("data-calendar-tx-edit"));
                const matched = latestDayTransactions.find(function (t) { return Number(t.id) === txId; });
                if (matched && window.SpendlyDashboard && typeof window.SpendlyDashboard.openEditModal === "function") {
                    window.SpendlyDashboard.openEditModal(matched);
                }
            });
        }

        if (window.SpendlyCommandPalette && typeof window.SpendlyCommandPalette.registerActions === "function") {
            window.SpendlyCommandPalette.registerActions(function () {
                return [
                    {
                        id: "nav-recap-calendar",
                        group: "Navigation",
                        icon: "▤",
                        title: "Jump to Monthly Recap & Calendar",
                        subtitle: "Month comparison, peak days, and daily spending heatmap",
                        tag: "Section",
                        keywords: "recap calendar monthly heatmap summary",
                        perform: function () {
                            section.scrollIntoView({ behavior: "smooth", block: "start" });
                        },
                    },
                ];
            });
        }

        const initialEl = document.getElementById("recapCalendarInitialData");
        if (initialEl) {
            try {
                render(JSON.parse(initialEl.textContent || "{}"));
            } catch (_err) {
                loadMonth(currentMonth);
            }
        }

        window.SpendlyRecapCalendar = {
            render: render,
            refresh: function () { return loadMonth(currentMonth); },
            loadMonth: loadMonth,
            selectDate: selectDate,
        };
    }

    if (document.getElementById("monthlyRecapSection")) {
        initRecapAndCalendar();
    } else if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initRecapAndCalendar);
    } else {
        initRecapAndCalendar();
    }
})();
