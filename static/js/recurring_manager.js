(function () {
    "use strict";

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

    function todayIso() {
        const d = new Date();
        return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    }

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
        const val = String(rawCategory || "Bills & Utilities").trim();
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
        if (opts.length) selectEl.value = opts[0].value;
    }

    const ACTION_SVGS = {
        history: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/></svg>',
        pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>',
        play: '<svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg>',
        edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
        del: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>',
    };

    function initRecurringManager() {
        const section = document.getElementById("recurringSection");
        if (!section) return;

        const monthlyEstEl = document.getElementById("recurringMonthlyEst");
        const upcomingStripEl = document.getElementById("recurringUpcomingStrip");
        const listEl = document.getElementById("recurringList");
        const emptyStateEl = document.getElementById("recurringEmptyState");
        const openModalBtn = document.getElementById("openRecurringModalBtn");
        const emptyAddBtn = document.getElementById("recurringEmptyAddBtn");

        const modalEl = document.getElementById("recurringModal");
        const modalTitleEl = document.getElementById("recurringModalTitle");
        const formEl = document.getElementById("recurringForm");
        const formErrorEl = document.getElementById("recurringFormError");
        const amountInputEl = document.getElementById("recurringAmountInput");
        const categorySelectEl = document.getElementById("recurringCategorySelect");
        const descInputEl = document.getElementById("recurringDescInput");
        const frequencyInputEl = document.getElementById("recurringFrequencyInput");
        const frequencyPills = modalEl ? Array.from(modalEl.querySelectorAll("[data-recurring-freq]")) : [];
        const dateLabelEl = document.getElementById("recurringDateLabel");
        const dateInputEl = document.getElementById("recurringDateInput");
        const submitBtnEl = document.getElementById("recurringSubmitBtn");

        const historyModalEl = document.getElementById("recurringHistoryModal");
        const historyTitleEl = document.getElementById("recurringHistoryTitle");
        const historyMetaEl = document.getElementById("recurringHistoryMeta");
        const historyListEl = document.getElementById("recurringHistoryList");
        const historyEmptyEl = document.getElementById("recurringHistoryEmpty");

        const formController = window.SpendlyMotion && modalEl
            ? window.SpendlyMotion.createModalController(modalEl, {
                onClose: function () {
                    clearError();
                    editingRuleId = null;
                },
            })
            : null;

        const historyController = window.SpendlyMotion && historyModalEl
            ? window.SpendlyMotion.createModalController(historyModalEl)
            : null;

        let latestOverview = { items: [], upcoming: [] };
        let editingRuleId = null;
        let busy = false;
        let postedToastShown = false;

        function clearError() {
            if (amountInputEl) amountInputEl.classList.remove("is-invalid");
            if (dateInputEl) dateInputEl.classList.remove("is-invalid");
            if (formErrorEl) {
                formErrorEl.textContent = "";
                formErrorEl.hidden = true;
            }
        }

        function showError(msg) {
            if (!formErrorEl) return;
            formErrorEl.textContent = msg;
            formErrorEl.hidden = false;
        }

        function setFrequencySelection(freq) {
            const val = String(freq || "monthly").toLowerCase();
            if (frequencyInputEl) frequencyInputEl.value = val;
            frequencyPills.forEach(function (pill) {
                const match = pill.getAttribute("data-recurring-freq") === val;
                pill.classList.toggle("is-selected", match);
                pill.setAttribute("aria-checked", match ? "true" : "false");
            });
        }

        function render(overview) {
            if (!overview) return;
            latestOverview = overview;
            const items = Array.isArray(overview.items) ? overview.items : [];
            const upcoming = Array.isArray(overview.upcoming) ? overview.upcoming : [];

            if (monthlyEstEl) {
                monthlyEstEl.textContent = (overview.formatted_estimated_monthly_total || "₹0.00") + " / mo est.";
            }

            if (upcomingStripEl) {
                if (!upcoming.length) {
                    upcomingStripEl.hidden = true;
                    upcomingStripEl.innerHTML = "";
                } else {
                    upcomingStripEl.hidden = false;
                    upcomingStripEl.innerHTML =
                        '<span class="recurring-upcoming-kicker">Upcoming</span>' +
                        upcoming.slice(0, 3).map(function (item) {
                            const key = escapeHtml(item.category_key || "other");
                            return (
                                '<span class="recurring-upcoming-chip">' +
                                    '<span class="tx-cat-dot category-dot-' + key + '" aria-hidden="true"></span>' +
                                    "<span>" + escapeHtml(item.description) + "</span>" +
                                    '<strong class="profile-tabular">' + escapeHtml(item.formatted_amount) + "</strong>" +
                                    '<span class="recurring-upcoming-due">' + escapeHtml(item.due_hint) + "</span>" +
                                "</span>"
                            );
                        }).join("");
                }
            }

            if (emptyStateEl) {
                emptyStateEl.hidden = items.length > 0;
            }

            if (listEl) {
                listEl.hidden = items.length === 0;
                if (!items.length) {
                    listEl.innerHTML = "";
                } else {
                    listEl.innerHTML = items.map(function (item) {
                        const key = escapeHtml(item.category_key || "other");
                        const pausedCls = item.is_paused ? " is-paused" : "";
                        const toggleSvg = item.is_paused ? ACTION_SVGS.play : ACTION_SVGS.pause;
                        const toggleLabel = item.is_paused ? "Resume schedule" : "Pause schedule";
                        const occCountText = item.generated_count === 1 ? "1 posted" : item.generated_count + " posted";

                        return (
                            '<article class="recurring-item-row' + pausedCls + '" data-rule-id="' + item.id + '">' +
                                '<div class="recurring-item-main">' +
                                    '<span class="tx-cat-dot category-dot-' + key + '" aria-hidden="true"></span>' +
                                    '<div class="recurring-item-copy">' +
                                        '<div class="recurring-item-title-line">' +
                                            '<span class="recurring-item-desc">' + escapeHtml(item.description) + "</span>" +
                                            '<span class="recurring-freq-pill">' + escapeHtml(item.frequency_label) + "</span>" +
                                            (item.is_paused ? '<span class="recurring-paused-pill">Paused</span>' : "") +
                                        "</div>" +
                                        '<div class="recurring-item-meta-line">' +
                                            '<span class="category-badge category-' + key + '">' + escapeHtml(item.category) + "</span>" +
                                            '<span class="recurring-due-label' + (item.is_upcoming ? " is-soon" : "") + '">' + escapeHtml(item.due_hint) + "</span>" +
                                            '<span class="recurring-count-label profile-tabular">' + escapeHtml(occCountText) + "</span>" +
                                        "</div>" +
                                    "</div>" +
                                "</div>" +
                                '<div class="recurring-item-right">' +
                                    '<span class="recurring-item-amount profile-tabular">' + escapeHtml(item.formatted_amount) + "</span>" +
                                    '<div class="recurring-item-actions">' +
                                        '<button type="button" class="tx-row-action-btn" data-recurring-history="' + item.id + '" aria-label="View generated history for ' + escapeHtml(item.description) + '" title="History">' + ACTION_SVGS.history + "</button>" +
                                        '<button type="button" class="tx-row-action-btn" data-recurring-toggle="' + item.id + '" aria-label="' + toggleLabel + '" title="' + toggleLabel + '">' + toggleSvg + "</button>" +
                                        '<button type="button" class="tx-row-action-btn" data-recurring-edit="' + item.id + '" aria-label="Edit ' + escapeHtml(item.description) + '" title="Edit">' + ACTION_SVGS.edit + "</button>" +
                                        '<button type="button" class="tx-row-action-btn tx-row-action-btn--danger" data-recurring-delete="' + item.id + '" aria-label="Delete ' + escapeHtml(item.description) + '" title="Delete">' + ACTION_SVGS.del + "</button>" +
                                    "</div>" +
                                "</div>" +
                            "</article>"
                        );
                    }).join("");
                }
            }

            if (overview.newly_posted_count > 0 && !postedToastShown) {
                postedToastShown = true;
                const n = overview.newly_posted_count;
                notify("info", n === 1 ? "Posted 1 scheduled recurring expense." : "Posted " + n + " scheduled recurring expenses.", {
                    title: "Recurring schedule synced",
                });
            }
        }

        function findRuleById(id) {
            const items = (latestOverview && Array.isArray(latestOverview.items)) ? latestOverview.items : [];
            return items.find(function (r) { return Number(r.id) === Number(id); }) || null;
        }

        function openRuleModal(rule) {
            if (!formController || !formEl) return;
            clearError();
            const isEdit = Boolean(rule && rule.id);
            editingRuleId = isEdit ? rule.id : null;

            if (modalTitleEl) modalTitleEl.textContent = isEdit ? "Edit Recurring Expense" : "New Recurring Expense";
            if (submitBtnEl) submitBtnEl.textContent = isEdit ? "Save Changes" : "Schedule Expense";
            if (amountInputEl) amountInputEl.value = isEdit ? String(rule.amount || "") : "";
            if (categorySelectEl) selectCategoryOption(categorySelectEl, isEdit ? (rule.category || "Bills & Utilities") : "Bills & Utilities");
            if (descInputEl) descInputEl.value = isEdit ? (rule.description || "") : "";
            if (dateLabelEl) dateLabelEl.textContent = isEdit ? "Next occurrence date" : "Start date";
            if (dateInputEl) dateInputEl.value = isEdit ? (rule.next_run_date || todayIso()) : todayIso();
            setFrequencySelection(isEdit ? rule.frequency : "monthly");

            formController.open();
            window.requestAnimationFrame(function () {
                if (amountInputEl) {
                    amountInputEl.focus();
                    if (isEdit) amountInputEl.select();
                }
            });
        }

        function openHistoryModal(ruleId) {
            if (!historyController) return;
            fetch("/api/recurring/" + ruleId + "/history", { headers: { Accept: "application/json" } })
                .then(function (resp) {
                    return resp.json().then(function (body) {
                        if (!resp.ok) throw new Error((body && body.error) || "Could not load recurring history.");
                        return body;
                    });
                })
                .then(function (body) {
                    const rule = body.rule || {};
                    const history = Array.isArray(body.history) ? body.history : [];
                    if (historyTitleEl) historyTitleEl.textContent = (rule.description || "Recurring") + " · History";
                    if (historyMetaEl) {
                        historyMetaEl.textContent = (rule.frequency_label || "") + " · " + (rule.due_hint || "");
                    }
                    if (historyListEl && historyEmptyEl) {
                        historyEmptyEl.hidden = history.length > 0;
                        historyListEl.hidden = history.length === 0;
                        historyListEl.innerHTML = history.map(function (tx) {
                            return (
                                '<li class="calendar-day-tx-item">' +
                                    '<div class="calendar-day-tx-left">' +
                                        '<span class="recurring-history-date">' + escapeHtml(tx.date) + "</span>" +
                                        '<span class="calendar-day-tx-desc">' + escapeHtml(tx.description) + "</span>" +
                                    "</div>" +
                                    '<span class="calendar-day-tx-amt profile-tabular">' + escapeHtml(tx.formatted_amount) + "</span>" +
                                "</li>"
                            );
                        }).join("");
                    }
                    historyController.open();
                })
                .catch(function (err) {
                    notify("error", err && err.message ? err.message : "Failed to load recurring history.");
                });
        }

        function togglePause(ruleId) {
            if (busy) return;
            busy = true;
            fetch("/api/recurring/" + ruleId + "/toggle", {
                method: "POST",
                headers: { Accept: "application/json" },
            })
                .then(function (resp) {
                    return resp.json().then(function (body) {
                        if (!resp.ok) throw new Error((body && body.error) || "Could not update schedule.");
                        return body;
                    });
                })
                .then(function (body) {
                    if (body && body.overview) render(body.overview);
                    document.dispatchEvent(new CustomEvent("spendly:expenses-changed"));
                    notify("info", body.message || "Schedule updated.");
                })
                .catch(function (err) {
                    notify("error", err && err.message ? err.message : "Failed to update recurring rule.");
                })
                .finally(function () { busy = false; });
        }

        function deleteRule(ruleId) {
            if (busy) return;
            busy = true;
            fetch("/api/recurring/" + ruleId, {
                method: "DELETE",
                headers: { Accept: "application/json" },
            })
                .then(function (resp) {
                    return resp.json().then(function (body) {
                        if (!resp.ok) throw new Error((body && body.error) || "Could not remove recurring expense.");
                        return body;
                    });
                })
                .then(function (body) {
                    if (body && body.overview) render(body.overview);
                    document.dispatchEvent(new CustomEvent("spendly:expenses-changed"));
                    notify("success", "Recurring rule removed (past ledger entries kept).", { title: "Schedule deleted" });
                })
                .catch(function (err) {
                    notify("error", err && err.message ? err.message : "Failed to delete recurring rule.");
                })
                .finally(function () { busy = false; });
        }

        [openModalBtn, emptyAddBtn].filter(Boolean).forEach(function (btn) {
            btn.addEventListener("click", function () { openRuleModal(null); });
        });

        frequencyPills.forEach(function (pill) {
            pill.addEventListener("click", function () {
                setFrequencySelection(pill.getAttribute("data-recurring-freq"));
            });
        });

        if (listEl) {
            listEl.addEventListener("click", function (event) {
                const histBtn = event.target.closest("[data-recurring-history]");
                if (histBtn) {
                    openHistoryModal(histBtn.getAttribute("data-recurring-history"));
                    return;
                }
                const togBtn = event.target.closest("[data-recurring-toggle]");
                if (togBtn) {
                    togglePause(togBtn.getAttribute("data-recurring-toggle"));
                    return;
                }
                const editBtn = event.target.closest("[data-recurring-edit]");
                if (editBtn) {
                    const rule = findRuleById(editBtn.getAttribute("data-recurring-edit"));
                    if (rule) openRuleModal(rule);
                    return;
                }
                const delBtn = event.target.closest("[data-recurring-delete]");
                if (delBtn) {
                    deleteRule(delBtn.getAttribute("data-recurring-delete"));
                }
            });
        }

        [amountInputEl, dateInputEl].filter(Boolean).forEach(function (el) {
            el.addEventListener("input", clearError);
        });

        if (formEl) {
            formEl.addEventListener("submit", function (event) {
                event.preventDefault();
                if (busy) return;
                clearError();

                const amountVal = parseFloat(amountInputEl ? amountInputEl.value : "");
                const catVal = categorySelectEl ? categorySelectEl.value : "Bills";
                const descVal = descInputEl ? descInputEl.value.trim() : "";
                const freqVal = frequencyInputEl ? frequencyInputEl.value : "monthly";
                const dateVal = dateInputEl ? dateInputEl.value.trim() : "";

                if (!Number.isFinite(amountVal) || amountVal <= 0) {
                    if (amountInputEl) {
                        amountInputEl.classList.add("is-invalid");
                        amountInputEl.focus();
                    }
                    showError("Please enter a valid amount greater than ₹0.");
                    return;
                }
                if (!dateVal) {
                    if (dateInputEl) {
                        dateInputEl.classList.add("is-invalid");
                        dateInputEl.focus();
                    }
                    showError("Please select a valid schedule date.");
                    return;
                }

                busy = true;
                if (submitBtnEl) submitBtnEl.disabled = true;

                const isEdit = Boolean(editingRuleId);
                const url = isEdit ? ("/api/recurring/" + editingRuleId) : "/api/recurring";
                const method = isEdit ? "PUT" : "POST";
                const payload = {
                    amount: amountVal,
                    category: catVal,
                    description: descVal,
                    frequency: freqVal,
                };
                if (isEdit) {
                    payload.next_run_date = dateVal;
                } else {
                    payload.start_date = dateVal;
                }

                fetch(url, {
                    method: method,
                    headers: {
                        "Content-Type": "application/json",
                        Accept: "application/json",
                    },
                    body: JSON.stringify(payload),
                })
                    .then(function (resp) {
                        return resp.json().then(function (body) {
                            if (!resp.ok) throw new Error((body && body.error) || "Could not save recurring schedule.");
                            return body;
                        });
                    })
                    .then(function (body) {
                        if (formController) formController.close();
                        if (body && body.overview) render(body.overview);
                        document.dispatchEvent(new CustomEvent("spendly:expenses-changed"));
                        notify("success", body.message || "Recurring expense saved.", {
                            title: isEdit ? "Schedule updated" : "Recurring scheduled",
                        });
                    })
                    .catch(function (err) {
                        showError(err && err.message ? err.message : "Could not save recurring schedule.");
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
                        id: "action-add-recurring",
                        group: "Quick Actions",
                        icon: "↻",
                        title: "Schedule recurring expense",
                        subtitle: "Automate daily, weekly, monthly, or yearly expenses",
                        tag: "Recurring",
                        keywords: "recurring subscription autopay repeat monthly weekly",
                        perform: function () { openRuleModal(null); },
                    },
                ];
            });
        }

        const initialEl = document.getElementById("recurringInitialData");
        if (initialEl) {
            try {
                render(JSON.parse(initialEl.textContent || "{}"));
            } catch (_err) {
                fetch("/api/recurring", { headers: { Accept: "application/json" } })
                    .then(function (r) { return r.ok ? r.json() : null; })
                    .then(function (d) { if (d) render(d); });
            }
        }

        window.SpendlyRecurring = {
            render: render,
            openCreateModal: function () { openRuleModal(null); },
        };
    }

    if (document.getElementById("recurringSection")) {
        initRecurringManager();
    } else if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initRecurringManager);
    } else {
        initRecurringManager();
    }
})();
