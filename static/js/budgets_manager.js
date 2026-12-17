(function () {
    "use strict";

    function prefersReducedMotion() {
        return Boolean(
            window.SpendlyMotion &&
            typeof window.SpendlyMotion.prefersReducedMotion === "function" &&
            window.SpendlyMotion.prefersReducedMotion()
        );
    }

    function escapeHtml(text) {
        const div = document.createElement("div");
        div.textContent = text == null ? "" : String(text);
        return div.innerHTML;
    }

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

    const ACTION_ICONS = {
        edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
        del: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>',
    };

    const CATEGORY_ALIASES = {
        food: "Food & Dining",
        "food & dining": "Food & Dining",
        transport: "Transportation",
        transportation: "Transportation",
        bills: "Bills & Utilities",
        "bills & utilities": "Bills & Utilities",
        health: "Healthcare",
        healthcare: "Healthcare",
        groceries: "Groceries",
        grocery: "Groceries",
        "personal care": "Personal Care",
        "personal-care": "Personal Care",
    };

    function selectCategoryOption(selectEl, rawCategory) {
        if (!selectEl) return;
        const val = String(rawCategory || "__total__").trim();
        const opts = Array.from(selectEl.options || []);
        const exact = opts.find(function (o) { return o.value === val; });
        if (exact) {
            selectEl.value = exact.value;
            return;
        }
        const alias = CATEGORY_ALIASES[val.toLowerCase()];
        if (alias) {
            const matched = opts.find(function (o) { return o.value === alias; });
            if (matched) {
                selectEl.value = matched.value;
                return;
            }
        }
        selectEl.value = "__total__";
    }

    function statusLabel(status) {
        if (status === "exceeded") return "Exceeded";
        if (status === "warn") return "Approaching limit";
        if (status === "ok") return "On track";
        return "No cap set";
    }

    function initBudgetsManager() {
        const section = document.getElementById("budgetsSection");
        if (!section) return;

        const monthLabelEl = document.getElementById("budgetMonthLabel");
        const prevMonthBtn = document.getElementById("budgetPrevMonthBtn");
        const nextMonthBtn = document.getElementById("budgetNextMonthBtn");
        const openModalBtn = document.getElementById("openBudgetModalBtn");
        const emptyAddBtn = document.getElementById("budgetEmptyAddBtn");

        const overallWrap = document.getElementById("budgetOverallBanner");
        const overallTitleEl = document.getElementById("budgetOverallTitle");
        const overallStatusPill = document.getElementById("budgetOverallStatus");
        const overallAmountEl = document.getElementById("budgetOverallNumbers");
        const overallRemainEl = document.getElementById("budgetOverallRemaining");
        const overallFillEl = document.getElementById("budgetOverallFill");
        const exceededWarningEl = document.getElementById("budgetExceededWarning");
        const exceededDeltaEl = document.getElementById("budgetExceededDelta");
        const headerAddBtn = document.getElementById("openBudgetHeaderBtn");
        const categoryGridEl = document.getElementById("budgetCategoryGrid");
        const emptyStateEl = document.getElementById("budgetEmptyState");

        const modalEl = document.getElementById("budgetModal");
        const modalTitleEl = document.getElementById("budgetModalTitle");
        const formEl = document.getElementById("budgetForm");
        const formErrorEl = document.getElementById("budgetFormError");
        const categorySelectEl = document.getElementById("budgetCategorySelect");
        const monthInputEl = document.getElementById("budgetMonthInput");
        const limitInputEl = document.getElementById("budgetLimitInput");
        const limitSliderEl = document.getElementById("budgetLimitSlider");
        const limitSliderReadoutEl = document.getElementById("budgetLimitSliderReadout");
        const deleteBtnEl = document.getElementById("budgetDeleteBtn");
        const submitBtnEl = document.getElementById("budgetSubmitBtn");

        const modalController = window.SpendlyMotion && modalEl
            ? window.SpendlyMotion.createModalController(modalEl, {
                onClose: function () {
                    clearFormError();
                    editingBudgetId = null;
                },
            })
            : null;

        let currentMonth = section.getAttribute("data-month") || "";
        let latestOverview = null;
        let editingBudgetId = null;
        let busy = false;

        function clearFormError() {
            if (limitInputEl) limitInputEl.classList.remove("is-invalid");
            if (formErrorEl) {
                formErrorEl.textContent = "";
                formErrorEl.hidden = true;
            }
        }

        function showFormError(msg) {
            if (!formErrorEl) return;
            formErrorEl.textContent = msg;
            formErrorEl.hidden = false;
        }

        function animateBarFills() {
            section.querySelectorAll(".budget-bar-fill[data-pct]").forEach(function (bar) {
                const target = Math.max(0, Math.min(100, parseFloat(bar.getAttribute("data-pct") || "0") || 0));
                if (prefersReducedMotion()) {
                    bar.style.width = target + "%";
                } else {
                    bar.style.width = "0%";
                    window.requestAnimationFrame(function () {
                        window.requestAnimationFrame(function () {
                            bar.style.width = target + "%";
                        });
                    });
                }
            });
        }

        function render(overview) {
            if (!overview) return;
            latestOverview = overview;
            currentMonth = overview.month || currentMonth;
            section.setAttribute("data-month", currentMonth);

            if (monthLabelEl) {
                monthLabelEl.textContent = overview.month_label || currentMonth;
            }

            const overall = overview.overall || {};
            const items = Array.isArray(overview.items) ? overview.items : [];
            const categoryItems = items.filter(function (item) { return !item.is_overall; });
            const hasAny = items.length > 0;

            if (emptyStateEl) {
                emptyStateEl.hidden = hasAny;
            }

            if (overallWrap) {
                overallWrap.hidden = !hasAny;
                if (hasAny) {
                    const status = overall.status || "ok";
                    overallWrap.classList.toggle("is-warn", status === "warn");
                    overallWrap.classList.toggle("is-exceeded", status === "exceeded");

                    if (overallTitleEl) {
                        overallTitleEl.textContent = overall.has_explicit_overall
                            ? "Overall Monthly Budget"
                            : "Combined Category Budgets";
                    }
                    if (overallStatusPill) {
                        overallStatusPill.className = "budget-status-pill budget-status-pill--" + status;
                        overallStatusPill.textContent = statusLabel(status) + " (" + Number(overall.pct_used || 0) + "%)";
                    }
                    if (overallAmountEl) {
                        overallAmountEl.textContent = (overall.formatted_spent || "₹0.00") + " of " + (overall.formatted_limit || "₹0.00");
                    }
                    if (overallRemainEl) {
                        overallRemainEl.textContent = overall.is_over
                            ? "Exceeded by " + (overall.formatted_remaining || "₹0.00")
                            : (overall.formatted_remaining || "₹0.00") + " remaining (" + Number(overall.pct_used || 0) + "% consumed)";
                    }
                    if (overallFillEl) {
                        overallFillEl.className = "budget-bar-fill budget-bar-fill--" + status;
                        overallFillEl.setAttribute("data-pct", String(overall.bar_pct || 0));
                    }
                }
            }

            if (exceededWarningEl) {
                const showWarning = Boolean(hasAny && overall.is_over);
                exceededWarningEl.hidden = !showWarning;
                if (showWarning && exceededDeltaEl) {
                    exceededDeltaEl.textContent = overall.formatted_remaining || "₹0.00";
                }
            }

            if (categoryGridEl) {
                categoryGridEl.hidden = categoryItems.length === 0;
                if (categoryItems.length === 0) {
                    categoryGridEl.innerHTML = "";
                } else {
                    categoryGridEl.innerHTML = categoryItems.map(function (item) {
                        const key = escapeHtml(item.category_key || "other");
                        const status = escapeHtml(item.status || "ok");
                        const remainText = item.is_over
                            ? "Over by " + item.formatted_remaining
                            : item.formatted_remaining + " left";
                        return (
                            '<article class="budget-item-card budget-item-card--' + status + '" data-budget-id="' + item.id + '">' +
                                '<div class="budget-item-top">' +
                                    '<div class="budget-item-cat">' +
                                        '<span class="tx-cat-dot category-dot-' + key + '" aria-hidden="true"></span>' +
                                        '<span class="category-badge category-' + key + '">' + escapeHtml(item.label) + "</span>" +
                                    "</div>" +
                                    '<div class="budget-item-actions">' +
                                        '<button type="button" class="tx-row-action-btn" data-budget-edit="' + item.id + '" aria-label="Edit ' + escapeHtml(item.label) + ' budget" title="Edit budget">' + ACTION_ICONS.edit + "</button>" +
                                        '<button type="button" class="tx-row-action-btn tx-row-action-btn--danger" data-budget-delete="' + item.id + '" aria-label="Delete ' + escapeHtml(item.label) + ' budget" title="Delete budget">' + ACTION_ICONS.del + "</button>" +
                                    "</div>" +
                                "</div>" +
                                '<div class="budget-item-amounts profile-tabular">' +
                                    '<span class="budget-item-spent">' + escapeHtml(item.formatted_spent) + "</span>" +
                                    '<span class="budget-item-limit"> / ' + escapeHtml(item.formatted_limit) + "</span>" +
                                "</div>" +
                                '<div class="budget-bar-track">' +
                                    '<div class="budget-bar-fill category-fill-' + key + " budget-bar-fill--" + status + '" data-pct="' + Number(item.bar_pct || 0) + '"></div>' +
                                "</div>" +
                                '<div class="budget-item-meta">' +
                                    '<span class="budget-status-tag budget-status-tag--' + status + '">' + escapeHtml(statusLabel(status)) + " · " + Number(item.pct_used || 0) + "%</span>" +
                                    '<span class="budget-item-remain profile-tabular">' + escapeHtml(remainText) + "</span>" +
                                "</div>" +
                            "</article>"
                        );
                    }).join("");
                }
            }

            animateBarFills();
        }

        function refresh(monthKey) {
            const targetMonth = monthKey || currentMonth;
            const query = targetMonth ? ("?month=" + encodeURIComponent(targetMonth)) : "";
            return fetch("/api/budgets" + query, {
                headers: { Accept: "application/json" },
            })
                .then(function (resp) {
                    if (resp.redirected) {
                        window.location.href = resp.url;
                        return null;
                    }
                    if (!resp.ok) throw new Error("Failed to load budgets.");
                    return resp.json();
                })
                .then(function (overview) {
                    if (overview) render(overview);
                    return overview;
                })
                .catch(function (err) {
                    notify("error", err && err.message ? err.message : "Could not load budgets.");
                });
        }

        function openBudgetModal(item) {
            if (!modalController || !formEl) return;
            clearFormError();
            const isEdit = Boolean(item && item.id);
            editingBudgetId = isEdit ? item.id : null;

            if (modalTitleEl) {
                modalTitleEl.textContent = isEdit ? "Edit Monthly Budget" : "Set Monthly Budget";
            }
            if (categorySelectEl) {
                selectCategoryOption(categorySelectEl, isEdit ? (item.category || "__total__") : "__total__");
            }
            if (monthInputEl) {
                monthInputEl.value = (isEdit && item.month) ? item.month : currentMonth;
            }
            if (limitInputEl) {
                limitInputEl.value = isEdit ? String(item.amount_limit || "") : "";
            }
            syncBudgetSliderFromInput();
            if (deleteBtnEl) {
                deleteBtnEl.hidden = !isEdit;
            }
            if (submitBtnEl) {
                submitBtnEl.textContent = isEdit ? "Update Budget" : "Save Budget";
            }

            modalController.open();
            if (window.SpendlyLiquidRangeSlider && typeof window.SpendlyLiquidRangeSlider.syncAll === "function") {
                window.SpendlyLiquidRangeSlider.syncAll();
            }
            window.requestAnimationFrame(function () {
                if (limitInputEl) {
                    limitInputEl.focus();
                    if (isEdit) limitInputEl.select();
                }
            });
        }

        function findBudgetById(id) {
            const items = (latestOverview && Array.isArray(latestOverview.items)) ? latestOverview.items : [];
            return items.find(function (b) { return Number(b.id) === Number(id); }) || null;
        }

        function deleteBudgetById(budgetId) {
            if (!budgetId || busy) return;
            busy = true;
            fetch("/api/budgets/" + budgetId, {
                method: "DELETE",
                headers: { Accept: "application/json" },
            })
                .then(function (resp) {
                    return resp.json().then(function (body) {
                        if (!resp.ok) throw new Error((body && body.error) || "Could not delete budget.");
                        return body;
                    });
                })
                .then(function (body) {
                    if (modalController && modalController.isOpen()) {
                        modalController.close();
                    }
                    if (body && body.overview) render(body.overview);
                    document.dispatchEvent(new CustomEvent("spendly:budgets-changed"));
                    notify("success", "Monthly budget removed.", { title: "Budget deleted" });
                })
                .catch(function (err) {
                    notify("error", err && err.message ? err.message : "Could not delete budget.");
                })
                .finally(function () {
                    busy = false;
                });
        }

        /* Event Wiring */
        [openModalBtn, emptyAddBtn, headerAddBtn].filter(Boolean).forEach(function (btn) {
            btn.addEventListener("click", function () {
                openBudgetModal(null);
            });
        });

        if (overallWrap) {
            overallWrap.addEventListener("click", function () {
                const ov = latestOverview && latestOverview.overall;
                if (ov && ov.has_explicit_overall && ov.budget_id) {
                    const matched = findBudgetById(ov.budget_id);
                    if (matched) openBudgetModal(matched);
                } else {
                    openBudgetModal(null);
                }
            });
        }

        if (categoryGridEl) {
            categoryGridEl.addEventListener("click", function (event) {
                const editBtn = event.target.closest("[data-budget-edit]");
                if (editBtn) {
                    const item = findBudgetById(editBtn.getAttribute("data-budget-edit"));
                    if (item) openBudgetModal(item);
                    return;
                }
                const delBtn = event.target.closest("[data-budget-delete]");
                if (delBtn) {
                    deleteBudgetById(delBtn.getAttribute("data-budget-delete"));
                }
            });
        }

        if (prevMonthBtn) {
            prevMonthBtn.addEventListener("click", function () {
                refresh(shiftMonthKey(currentMonth, -1));
            });
        }

        if (nextMonthBtn) {
            nextMonthBtn.addEventListener("click", function () {
                refresh(shiftMonthKey(currentMonth, 1));
            });
        }

        if (deleteBtnEl) {
            deleteBtnEl.addEventListener("click", function () {
                if (editingBudgetId) {
                    deleteBudgetById(editingBudgetId);
                }
            });
        }

        function syncBudgetSliderFromInput() {
            if (!limitSliderEl) return;
            const raw = parseFloat(limitInputEl && limitInputEl.value ? limitInputEl.value : "0");
            const hasVal = Number.isFinite(raw) && raw > 0;
            const sliderVal = hasVal ? Math.min(50000, Math.max(500, raw)) : 5000;
            limitSliderEl.value = String(sliderVal);
            if (limitSliderReadoutEl) {
                limitSliderReadoutEl.textContent = "₹" + Math.round(hasVal ? raw : 5000).toLocaleString("en-IN");
            }
            try {
                limitSliderEl.dispatchEvent(new Event("spendly:range-sync"));
            } catch (_err) {
                /* Optional in restricted environments */
            }
        }

        if (limitSliderEl && limitInputEl) {
            limitSliderEl.addEventListener("input", function () {
                const val = parseFloat(limitSliderEl.value || "5000") || 5000;
                limitInputEl.value = String(val);
                limitInputEl.classList.remove("is-invalid");
                clearFormError();
                if (limitSliderReadoutEl) {
                    limitSliderReadoutEl.textContent = "₹" + Math.round(val).toLocaleString("en-IN");
                }
            });
            limitInputEl.addEventListener("input", syncBudgetSliderFromInput);
            syncBudgetSliderFromInput();
        }

        if (limitInputEl) {
            limitInputEl.addEventListener("input", clearFormError);
        }

        document.querySelectorAll(".amount-preset-chip[data-budget-limit-add]").forEach(function (chip) {
            chip.addEventListener("click", function () {
                if (!limitInputEl) return;
                const delta = parseFloat(chip.getAttribute("data-budget-limit-add") || "0");
                const current = parseFloat(limitInputEl.value || "0") || 0;
                const next = Math.max(0, current + delta);
                limitInputEl.value = Number.isInteger(next) ? String(next) : next.toFixed(2);
                syncBudgetSliderFromInput();
                clearFormError();
                limitInputEl.focus();
            });
        });

        if (formEl) {
            formEl.addEventListener("submit", function (event) {
                event.preventDefault();
                if (busy) return;
                clearFormError();

                const category = categorySelectEl ? categorySelectEl.value : "__total__";
                const month = monthInputEl ? monthInputEl.value : currentMonth;
                const rawLimit = parseFloat(limitInputEl ? limitInputEl.value : "");

                if (!Number.isFinite(rawLimit) || rawLimit <= 0) {
                    if (limitInputEl) {
                        limitInputEl.classList.add("is-invalid");
                        limitInputEl.focus();
                    }
                    showFormError("Please enter a budget limit greater than ₹0.");
                    return;
                }

                busy = true;
                if (submitBtnEl) submitBtnEl.disabled = true;

                const isEdit = Boolean(editingBudgetId);
                const url = isEdit ? ("/api/budgets/" + editingBudgetId) : "/api/budgets";
                const method = isEdit ? "PUT" : "POST";

                fetch(url, {
                    method: method,
                    headers: {
                        "Content-Type": "application/json",
                        Accept: "application/json",
                    },
                    body: JSON.stringify({
                        category: category,
                        month: month,
                        amount_limit: rawLimit,
                    }),
                })
                    .then(function (resp) {
                        return resp.json().then(function (body) {
                            if (!resp.ok) throw new Error((body && body.error) || "Could not save budget.");
                            return body;
                        });
                    })
                    .then(function (body) {
                        if (modalController) modalController.close();
                        if (body && body.overview) render(body.overview);
                        document.dispatchEvent(new CustomEvent("spendly:budgets-changed"));
                        notify("success", "Monthly budget limit saved.", { title: "Budget updated" });
                    })
                    .catch(function (err) {
                        showFormError(err && err.message ? err.message : "Could not save budget.");
                    })
                    .finally(function () {
                        busy = false;
                        if (submitBtnEl) submitBtnEl.disabled = false;
                    });
            });
        }

        if (window.SpendlyCommandPalette && typeof window.SpendlyCommandPalette.registerActions === "function") {
            window.SpendlyCommandPalette.registerActions(function () {
                return [
                    {
                        id: "action-set-budget",
                        group: "Quick Actions",
                        icon: "₹",
                        title: "Set monthly budget limit",
                        subtitle: "Create or update overall and category limits",
                        tag: "Budget",
                        keywords: "budget limit cap spending monthly",
                        perform: function () { openBudgetModal(null); },
                    },
                ];
            });
        }

        const initialEl = document.getElementById("budgetsInitialData");
        if (initialEl) {
            try {
                const payload = JSON.parse(initialEl.textContent || "{}");
                render(payload);
            } catch (_err) {
                refresh(currentMonth);
            }
        }

        window.SpendlyBudgets = {
            render: render,
            refresh: refresh,
            openCreateModal: function () { openBudgetModal(null); },
            getCurrentMonth: function () { return currentMonth; },
        };
    }

    if (document.getElementById("budgetsSection")) {
        initBudgetsManager();
    } else if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initBudgetsManager);
    } else {
        initBudgetsManager();
    }
})();
