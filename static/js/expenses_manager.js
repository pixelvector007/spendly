(function () {
    "use strict";

    const CATEGORY_SVGS = {
        food: '<svg viewBox="0 0 24 24"><path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/></svg>',
        transport: '<svg viewBox="0 0 24 24"><path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/></svg>',
        bills: '<svg viewBox="0 0 24 24"><path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M8 7h8"/><path d="M8 11h8"/><path d="M8 15h5"/></svg>',
        health: '<svg viewBox="0 0 24 24"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>',
        entertainment: '<svg viewBox="0 0 24 24"><rect x="2" y="7" width="20" height="15" rx="2"/><polyline points="17 2 12 7 7 2"/></svg>',
        shopping: '<svg viewBox="0 0 24 24"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>',
        education: '<svg viewBox="0 0 24 24"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg>',
        travel: '<svg viewBox="0 0 24 24"><path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/></svg>',
        other: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/></svg>'
    };

    const ACTION_SVGS = {
        edit: '<svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
        delete: '<svg viewBox="0 0 24 24"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>'
    };

    const CATEGORY_KEY_ALIASES = {
        "food": "food",
        "food & dining": "food",
        "transport": "transport",
        "transportation": "transport",
        "bills": "bills",
        "bills & utilities": "bills",
        "health": "health",
        "entertainment": "entertainment",
        "shopping": "shopping",
        "education": "education",
        "travel": "travel",
        "other": "other"
    };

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

    function shiftIsoDate(daysDelta) {
        const dt = new Date();
        dt.setDate(dt.getDate() + (daysDelta || 0));
        const y = dt.getFullYear();
        const m = String(dt.getMonth() + 1).padStart(2, "0");
        const d = String(dt.getDate()).padStart(2, "0");
        return y + "-" + m + "-" + d;
    }

    function todayIso() {
        return shiftIsoDate(0);
    }

    function formatReadableIsoDate(isoDate) {
        if (!isoDate) return "";
        const parts = String(isoDate).split("-");
        if (parts.length !== 3) return isoDate;
        const dt = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
        if (Number.isNaN(dt.getTime())) return isoDate;
        try {
            return dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
        } catch (_err) {
            return isoDate;
        }
    }

    function normalizeCategoryKey(name) {
        const cleaned = String(name || "").trim().toLowerCase();
        return CATEGORY_KEY_ALIASES[cleaned] || "other";
    }

    function initDashboardExperience() {
        const dashboardSection = document.getElementById("profileDashboard");
        if (!dashboardSection) return;

        /* -------------------------------------------------------------- */
        /* DOM References                                                 */
        /* -------------------------------------------------------------- */

        const breakdownSection = document.getElementById("categoryBreakdownSection");
        const overviewSection = document.getElementById("financialOverviewSection");
        const spendingCardStage = document.getElementById("spendingCardStage");

        const tbody = document.getElementById("txTableBody");
        const txSection = document.getElementById("recentTransactionsSection");
        const txTableWrap = document.getElementById("txTableWrap");
        const txFilterBar = document.getElementById("txFilterBar");
        const txActiveFiltersEl = document.getElementById("txActiveFilters");
        const txDayFilterPill = document.getElementById("txDayFilterPill");
        const txDayFilterLabel = document.getElementById("txDayFilterLabel");
        const insightsGrid = document.getElementById("spendingInsightsGrid");
        const txSkeleton = document.getElementById("txSkeletonLoader");
        const visibleCountEl = document.getElementById("txVisibleCount");
        const emptyStateEl = document.getElementById("txEmptyState");
        const emptyStateTitleEl = document.getElementById("txEmptyStateTitle");
        const emptyStateSubEl = document.getElementById("txEmptyStateSub");
        const emptyAddBtn = document.getElementById("txEmptyAddBtn");
        const emptyResetBtn = document.getElementById("txEmptyResetBtn");
        const txLimitToggleBtn = document.getElementById("txLimitToggleBtn");

        const searchInput = document.getElementById("txSearchInput");
        const searchClearBtn = document.getElementById("txSearchClearBtn");

        const sortDropdown = document.getElementById("txSortDropdown");
        const sortTrigger = document.getElementById("txSortTrigger");
        const sortLabel = document.getElementById("txSortLabel");
        const sortOptions = Array.from(document.querySelectorAll(".sort-option[data-sort]"));

        const periodSelector = document.getElementById("periodSelector");
        const periodActivePill = document.getElementById("periodActivePill");
        const periodPills = periodSelector ? Array.from(periodSelector.querySelectorAll(".period-pill[data-period]")) : [];
        const customRangeBox = document.getElementById("customPeriodForm");
        const startInput = document.getElementById("periodStartInput");
        const endInput = document.getElementById("periodEndInput");
        const applyCustomBtn = document.getElementById("applyCustomPeriodBtn");

        const statTotalSpent = document.getElementById("statTotalSpent");
        const statPeriodCaption = document.getElementById("statPeriodCaption");
        const statExpenseCount = document.getElementById("statExpenseCount");
        const statTopCategory = document.getElementById("statTopCategory");
        const statTopShare = document.getElementById("statTopShare");
        const dominantThemeText = document.getElementById("dominantThemeText");

        const categoryCountMeta = document.getElementById("categoryCountMeta");
        const categoryChartWrap = document.getElementById("categoryChartWrap");
        const categoryChartBar = document.getElementById("categoryChartBar");
        const categoryList = document.getElementById("categoryList");
        const categoryEmptyState = document.getElementById("categoryEmptyState");
        const categorySkeleton = document.getElementById("categorySkeletonLoader");
        const categoryEmptyAddBtn = document.getElementById("categoryEmptyAddBtn");

        /* Modals */
        const detailModalEl = document.getElementById("txDetailModal");
        const detailController = window.SpendlyMotion && detailModalEl
            ? window.SpendlyMotion.createModalController(detailModalEl, {
                onClose: function () { resetDeleteConfirmation(); }
            })
            : null;
        const detailAmount = document.getElementById("txDetailAmount");
        const detailDesc = document.getElementById("txDetailDesc");
        const detailCat = document.getElementById("txDetailCat");
        const detailDate = document.getElementById("txDetailDate");
        const detailReceiptInput = document.getElementById("txDetailReceiptInput");
        const detailReceiptUploadLabel = document.getElementById("txDetailReceiptUploadLabel");
        const detailReceiptViewBtn = document.getElementById("txDetailReceiptViewBtn");
        const detailReceiptDeleteBtn = document.getElementById("txDetailReceiptDeleteBtn");
        const detailReceiptPreview = document.getElementById("txDetailReceiptPreview");
        const detailReceiptThumbBtn = document.getElementById("txDetailReceiptThumbBtn");
        const detailReceiptImg = document.getElementById("txDetailReceiptImg");
        const detailReceiptEmpty = document.getElementById("txDetailReceiptEmpty");
        const detailEditBtn = document.getElementById("txDetailEditBtn");
        const detailDeleteBtn = document.getElementById("txDetailDeleteBtn");
        const detailFooterActions = document.getElementById("txDetailActions");
        const deleteConfirmBar = document.getElementById("txDeleteConfirmBar");
        const deleteConfirmText = document.getElementById("txDeleteConfirmText");
        const deleteCancelBtn = document.getElementById("txDeleteCancelBtn");
        const deleteProceedBtn = document.getElementById("txDeleteProceedBtn");

        const receiptLightboxModalEl = document.getElementById("receiptLightboxModal");
        const receiptLightboxController = window.SpendlyMotion && receiptLightboxModalEl
            ? window.SpendlyMotion.createModalController(receiptLightboxModalEl, {
                onClose: function () {
                    if (receiptLightboxImg) receiptLightboxImg.removeAttribute("src");
                }
            })
            : null;
        const receiptLightboxImg = document.getElementById("receiptLightboxImg");
        const receiptLightboxMeta = document.getElementById("receiptLightboxMeta");

        const expenseModalEl = document.getElementById("expenseFormModal");
        const expenseForm = document.getElementById("expenseForm");
        const expenseModalTitle = document.getElementById("expenseFormModalTitle");
        const expenseFormError = document.getElementById("expenseFormError");
        const expenseAmountInput = document.getElementById("expenseAmountInput");
        const expenseCategoryInput = document.getElementById("expenseCategoryInput");
        const expenseCategoryGrid = document.getElementById("expenseCategoryGrid");
        const expenseDateInput = document.getElementById("expenseDateInput");
        const expenseDescInput = document.getElementById("expenseDescriptionInput");
        const expenseDescCounter = document.getElementById("expenseDescCounter");
        const expenseReceiptInput = document.getElementById("expenseReceiptInput");
        const expenseReceiptEmpty = document.getElementById("expenseReceiptEmpty");
        const expenseReceiptPickBtn = document.getElementById("expenseReceiptPickBtn");
        const expenseReceiptPreviewBox = document.getElementById("expenseReceiptPreviewBox");
        const expenseReceiptPreviewImg = document.getElementById("expenseReceiptPreviewImg");
        const expenseReceiptFileName = document.getElementById("expenseReceiptFileName");
        const expenseReceiptChangeBtn = document.getElementById("expenseReceiptChangeBtn");
        const expenseReceiptRemoveBtn = document.getElementById("expenseReceiptRemoveBtn");
        const expenseSubmitBtn = document.getElementById("expenseSubmitBtn");
        const expenseSubmitLabel = document.getElementById("expenseSubmitLabel");

        const openAddBtns = [
            document.getElementById("openAddExpenseBtn"),
            document.getElementById("txAddExpenseBtn"),
            emptyAddBtn,
            categoryEmptyAddBtn
        ].filter(Boolean);

        const expenseController = window.SpendlyMotion && expenseModalEl
            ? window.SpendlyMotion.createModalController(expenseModalEl, {
                onClose: function () {
                    clearExpenseFormError();
                    resetPendingReceiptState();
                    if (expenseSubmitBtn) {
                        expenseSubmitBtn.classList.remove("is-loading", "is-confirmed");
                        expenseSubmitBtn.disabled = false;
                    }
                }
            })
            : null;

        /* -------------------------------------------------------------- */
        /* State                                                          */
        /* -------------------------------------------------------------- */

        let activeCategory = "all";
        let activeSort = "newest";
        let activeSearch = "";
        let activeExactDate = "";
        let activeExactDateLabel = "";
        let showAllTransactions = false;
        let activePeriod = dashboardSection.getAttribute("data-active-period") || "all";
        let activeStartDate = startInput ? startInput.value : "";
        let activeEndDate = endInput ? endInput.value : "";
        let currentPeriodStart = activeStartDate;
        let currentPeriodEnd = activeEndDate;
        let currentPeriodLabel = (function () {
            const pill = periodSelector ? periodSelector.querySelector(".period-pill.is-active") : null;
            return pill ? pill.textContent.trim() : "All time";
        })();
        let totalPeriodExpenseCount = parseInt(statExpenseCount ? statExpenseCount.textContent : "0", 10) || 0;

        let activeDetailTx = null;
        let editingExpenseId = null;
        let editingExpenseHadReceipt = false;
        let pendingReceiptFile = null;
        let pendingReceiptRemove = false;
        let pendingReceiptObjectUrl = null;
        let receiptUploadingInDetail = false;
        let receiptCacheBust = Date.now();
        let savingExpense = false;
        let deletingExpense = false;
        let overviewAbortCtrl = null;
        let searchDebounceTimer = null;
        let pendingHighlightExpenseId = null;

        const RECEIPT_MAX_BYTES = 5 * 1024 * 1024;
        const RECEIPT_ALLOWED_TYPES = ["image/png", "image/jpeg", "image/jpg", "image/webp"];
        const RECEIPT_ALLOWED_EXT_RE = /\.(png|jpe?g|webp)$/i;

        /* -------------------------------------------------------------- */
        /* Sliding Segmented Period Pill                                  */
        /* -------------------------------------------------------------- */

        function positionPeriodIndicator(immediate) {
            if (!periodSelector || !periodActivePill) return;
            const activePill = periodSelector.querySelector(".period-pill.is-active");
            if (!activePill) {
                periodActivePill.classList.remove("is-ready");
                return;
            }
            const x = activePill.offsetLeft;
            const y = activePill.offsetTop;
            const w = activePill.offsetWidth;
            const h = activePill.offsetHeight;
            if (!w || !h) return;

            if (immediate || prefersReducedMotion()) {
                periodActivePill.classList.add("is-no-transition");
            }
            periodActivePill.style.width = w + "px";
            periodActivePill.style.height = h + "px";
            periodActivePill.style.transform = "translate3d(" + x + "px, " + y + "px, 0)";
            periodActivePill.classList.add("is-ready");
            periodSelector.classList.add("has-sliding-pill");

            if (immediate || prefersReducedMotion()) {
                void periodActivePill.offsetWidth;
                periodActivePill.classList.remove("is-no-transition");
            }
        }

        if (periodSelector && periodActivePill) {
            positionPeriodIndicator(true);
            if ("ResizeObserver" in window) {
                const ro = new ResizeObserver(function () {
                    positionPeriodIndicator(true);
                });
                ro.observe(periodSelector);
            } else {
                window.addEventListener("resize", function () {
                    positionPeriodIndicator(true);
                });
            }
        }

        /* -------------------------------------------------------------- */
        /* Skeleton Loading State                                         */
        /* -------------------------------------------------------------- */

        function setLoadingSkeleton(isLoading) {
            if (overviewSection) {
                overviewSection.classList.toggle("is-loading", isLoading);
            }
            if (spendingCardStage) {
                spendingCardStage.classList.toggle("is-loading", isLoading);
            }
            if (txSection) {
                txSection.classList.toggle("is-loading", isLoading);
            }
            if (txSkeleton) {
                txSkeleton.hidden = !isLoading;
            }
            if (txTableWrap) {
                txTableWrap.classList.toggle("is-loading-hidden", isLoading);
            }
            if (categorySkeleton) {
                categorySkeleton.hidden = !isLoading;
            }
            if (categoryChartWrap) {
                categoryChartWrap.classList.toggle("is-loading-hidden", isLoading);
            }
            if (categoryList) {
                categoryList.classList.toggle("is-loading-hidden", isLoading);
            }
            if (isLoading && emptyStateEl) {
                emptyStateEl.hidden = true;
            }
            if (isLoading && categoryEmptyState) {
                categoryEmptyState.hidden = true;
            }
        }

        /* -------------------------------------------------------------- */
        /* Category Progress Bars & Distribution Chart Reveal             */
        /* -------------------------------------------------------------- */

        function fillCategoryBars(immediate) {
            const bars = document.querySelectorAll(".category-bar-fill[data-pct], .category-chart-segment[data-pct]");
            bars.forEach(function (bar, idx) {
                const pct = parseFloat(bar.getAttribute("data-pct"));
                if (Number.isNaN(pct)) return;
                const widthVal = Math.max(0, Math.min(100, pct)) + "%";
                if (prefersReducedMotion() || immediate) {
                    bar.style.width = widthVal;
                } else {
                    window.setTimeout(function () {
                        bar.style.width = widthVal;
                    }, 70 + idx * 45);
                }
            });
        }

        if (breakdownSection && "IntersectionObserver" in window && !prefersReducedMotion()) {
            const barObserver = new IntersectionObserver(
                function (entries, obs) {
                    entries.forEach(function (entry) {
                        if (!entry.isIntersecting) return;
                        fillCategoryBars(false);
                        obs.unobserve(entry.target);
                    });
                },
                { threshold: 0.12 }
            );
            barObserver.observe(breakdownSection);
        } else {
            fillCategoryBars(true);
        }

        /* -------------------------------------------------------------- */
        /* Transaction Rows, Filtering, Sorting & Search                  */
        /* -------------------------------------------------------------- */

        function getRows() {
            return tbody ? Array.from(tbody.querySelectorAll("tr.tx-row")) : [];
        }

        function getFilterChips() {
            return Array.from(document.querySelectorAll(".tx-filter-chip[data-filter-category]"));
        }

        function getCategoryItems() {
            return Array.from(document.querySelectorAll(".category-item[data-category-filter]"));
        }

        function parseAmount(row) {
            const raw = row.getAttribute("data-raw-amount") || row.getAttribute("data-amount") || "0";
            const num = parseFloat(raw.replace(/[^0-9.\-]/g, ""));
            return Number.isNaN(num) ? 0 : num;
        }

        function extractTxFromRow(row) {
            return {
                id: parseInt(row.getAttribute("data-id") || "0", 10) || null,
                date: row.getAttribute("data-date") || "",
                iso_date: row.getAttribute("data-iso-date") || "",
                description: row.getAttribute("data-description") || "",
                category: row.getAttribute("data-category") || "",
                category_key: row.getAttribute("data-category-key") || "other",
                amount: parseAmount(row),
                formatted_amount: row.getAttribute("data-amount") || "",
                has_receipt: row.getAttribute("data-has-receipt") === "1",
                receipt_url: row.getAttribute("data-receipt-url") || ""
            };
        }

        function updateEmptyStateMessage(visibleCount, totalRowsCount) {
            if (!emptyStateEl) return;
            emptyStateEl.hidden = visibleCount > 0;
            if (visibleCount > 0) return;

            const hasFilter = activeCategory !== "all" || activeSearch.trim() !== "" || activeExactDate !== "";
            if (totalRowsCount > 0 || hasFilter) {
                if (emptyStateTitleEl) {
                    emptyStateTitleEl.textContent = "No matching transactions";
                }
                if (emptyStateSubEl) {
                    if (activeExactDate) {
                        emptyStateSubEl.textContent = "No transactions matched on " + (activeExactDateLabel || formatReadableIsoDate(activeExactDate)) + ".";
                    } else if (activeSearch.trim()) {
                        emptyStateSubEl.textContent = 'Nothing matched "' + activeSearch.trim() + '" in this view.';
                    } else {
                        emptyStateSubEl.textContent = "No recent transactions match the selected category.";
                    }
                }
                if (emptyResetBtn) {
                    emptyResetBtn.hidden = false;
                    emptyResetBtn.textContent = "Reset filters";
                }
                if (emptyAddBtn) emptyAddBtn.hidden = true;
            } else {
                if (emptyStateTitleEl) {
                    emptyStateTitleEl.textContent = "No expenses recorded yet.";
                }
                if (emptyStateSubEl) {
                    emptyStateSubEl.textContent = activePeriod === "all"
                        ? "Log your first expense to bring your Spending Atmosphere and charts to life."
                        : "No expenses logged in this time period yet.";
                }
                if (emptyResetBtn) emptyResetBtn.hidden = activePeriod === "all";
                if (emptyResetBtn && activePeriod !== "all") {
                    emptyResetBtn.textContent = "View all time";
                }
                if (emptyAddBtn) emptyAddBtn.hidden = false;
            }
        }

        function applyFilterAndSort() {
            if (!tbody) return;

            const rows = getRows();
            const query = activeSearch.trim().toLowerCase();
            const sorted = rows.slice().sort(function (a, b) {
                if (activeSort === "amount-desc") {
                    return parseAmount(b) - parseAmount(a);
                }
                if (activeSort === "amount-asc") {
                    return parseAmount(a) - parseAmount(b);
                }
                return Number(a.getAttribute("data-index")) - Number(b.getAttribute("data-index"));
            });

            let visibleCount = 0;
            sorted.forEach(function (row) {
                tbody.appendChild(row);
                const rowCat = row.getAttribute("data-category-key") || "";
                const rowDesc = (row.getAttribute("data-description") || "").toLowerCase();
                const rowCatLabel = (row.getAttribute("data-category") || "").toLowerCase();
                const rowAmount = (row.getAttribute("data-amount") || "").toLowerCase();

                const matchesCat = activeCategory === "all" || rowCat === activeCategory;
                const matchesSearch = !query ||
                    rowDesc.indexOf(query) !== -1 ||
                    rowCatLabel.indexOf(query) !== -1 ||
                    rowAmount.indexOf(query) !== -1;

                row.classList.remove("tx-row-enter", "tx-row-exit");
                if (matchesCat && matchesSearch) {
                    row.classList.remove("is-hidden-row");
                    if (!prefersReducedMotion()) {
                        void row.offsetWidth;
                        row.classList.add("tx-row-enter");
                    }
                    visibleCount += 1;
                } else {
                    row.classList.add("is-hidden-row");
                }
            });

            if (txTableWrap) {
                txTableWrap.hidden = visibleCount === 0;
            }

            if (visibleCountEl) {
                visibleCountEl.textContent = query
                    ? visibleCount + " matching"
                    : visibleCount + " shown";
            }

            if (txLimitToggleBtn) {
                const shouldShowToggle = !query && !activeExactDate && totalPeriodExpenseCount > 5;
                txLimitToggleBtn.hidden = !shouldShowToggle;
                txLimitToggleBtn.textContent = showAllTransactions
                    ? "Show recent 5"
                    : "Show all (" + totalPeriodExpenseCount + ")";
            }

            updateEmptyStateMessage(visibleCount, rows.length);
        }

        function syncDayFilterPill() {
            const hasDay = Boolean(activeExactDate);
            if (txDayFilterPill && txDayFilterLabel) {
                txDayFilterLabel.textContent = hasDay
                    ? "Day: " + (activeExactDateLabel || formatReadableIsoDate(activeExactDate))
                    : "";
                txDayFilterPill.hidden = !hasDay;
            }
            if (txActiveFiltersEl) {
                txActiveFiltersEl.hidden = !hasDay;
            }
            if (window.SpendlyDashboardCharts && typeof window.SpendlyDashboardCharts.setActiveDay === "function") {
                window.SpendlyDashboardCharts.setActiveDay(activeExactDate || null);
            }
        }

        function setDayFilter(isoDate, readableLabel) {
            const nextDate = (isoDate || "").trim();
            if (!nextDate || activeExactDate === nextDate) {
                activeExactDate = "";
                activeExactDateLabel = "";
            } else {
                activeExactDate = nextDate;
                activeExactDateLabel = readableLabel || formatReadableIsoDate(nextDate);
            }
            syncDayFilterPill();
            loadPeriodOverview(activePeriod, activeStartDate, activeEndDate, { useSkeleton: false });
        }

        function setCategoryFilter(categoryKey) {
            activeCategory = categoryKey || "all";

            getFilterChips().forEach(function (chip) {
                const isMatch = chip.getAttribute("data-filter-category") === activeCategory;
                chip.classList.toggle("is-active", isMatch);
                chip.setAttribute("aria-pressed", isMatch ? "true" : "false");
            });

            getCategoryItems().forEach(function (item) {
                const isMatch = item.getAttribute("data-category-filter") === activeCategory;
                item.classList.toggle("is-active", isMatch);
            });

            if (window.SpendlySpendingCard && typeof window.SpendlySpendingCard.syncActiveFilter === "function") {
                window.SpendlySpendingCard.syncActiveFilter(activeCategory);
            }
            if (window.SpendlyRecapCalendar && typeof window.SpendlyRecapCalendar.refresh === "function") {
                window.SpendlyRecapCalendar.refresh();
            }
            if (data.recurring && window.SpendlyRecurring && typeof window.SpendlyRecurring.render === "function") {
                window.SpendlyRecurring.render(data.recurring);
            }
            if (window.SpendlyMotion && typeof window.SpendlyMotion.refreshScroll === "function") {
                window.SpendlyMotion.refreshScroll();
            }
            if (window.SpendlyDashboardCharts && typeof window.SpendlyDashboardCharts.setActiveCategory === "function") {
                window.SpendlyDashboardCharts.setActiveCategory(activeCategory);
            }

            applyFilterAndSort();
        }

        function bindFilterAndCategoryListeners() {
            getFilterChips().forEach(function (chip) {
                chip.addEventListener("click", function () {
                    setCategoryFilter(chip.getAttribute("data-filter-category") || "all");
                });
            });

            getCategoryItems().forEach(function (item) {
                function toggleCategory() {
                    const cat = item.getAttribute("data-category-filter") || "all";
                    setCategoryFilter(activeCategory === cat ? "all" : cat);
                }

                item.addEventListener("click", toggleCategory);
                item.addEventListener("keydown", function (event) {
                    if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        toggleCategory();
                    }
                });
            });

            document.querySelectorAll(".category-chart-segment[data-category-filter]").forEach(function (seg) {
                seg.addEventListener("click", function () {
                    const cat = seg.getAttribute("data-category-filter") || "all";
                    setCategoryFilter(activeCategory === cat ? "all" : cat);
                });
            });
        }

        /* -------------------------------------------------------------- */
        /* Sort Dropdown with Keyboard Navigation                         */
        /* -------------------------------------------------------------- */

        function setDropdownOpen(isOpen) {
            if (!sortDropdown || !sortTrigger) return;
            sortDropdown.classList.toggle("is-open", isOpen);
            sortTrigger.setAttribute("aria-expanded", isOpen ? "true" : "false");
        }

        function selectSortOption(option) {
            if (!option) return;
            activeSort = option.getAttribute("data-sort") || "newest";
            sortOptions.forEach(function (opt) {
                const selected = opt === option;
                opt.classList.toggle("is-selected", selected);
                opt.setAttribute("aria-selected", selected ? "true" : "false");
            });
            if (sortLabel) {
                const labelMap = {
                    "newest": "Sort: Newest",
                    "amount-desc": "Sort: Highest",
                    "amount-asc": "Sort: Lowest"
                };
                sortLabel.textContent = labelMap[activeSort] || "Sort: Newest";
            }
            setDropdownOpen(false);
            applyFilterAndSort();
        }

        if (sortTrigger && sortDropdown) {
            sortTrigger.addEventListener("click", function (event) {
                event.stopPropagation();
                const willOpen = !sortDropdown.classList.contains("is-open");
                setDropdownOpen(willOpen);
                if (willOpen) {
                    const activeOpt = sortOptions.find(function (o) { return o.classList.contains("is-selected"); }) || sortOptions[0];
                    if (activeOpt) {
                        window.requestAnimationFrame(function () { activeOpt.focus(); });
                    }
                }
            });

            sortTrigger.addEventListener("keydown", function (event) {
                if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                    event.preventDefault();
                    setDropdownOpen(true);
                    const targetOpt = event.key === "ArrowUp" ? sortOptions[sortOptions.length - 1] : sortOptions[0];
                    if (targetOpt) targetOpt.focus();
                }
            });

            sortOptions.forEach(function (option, idx) {
                option.addEventListener("click", function () {
                    selectSortOption(option);
                    sortTrigger.focus();
                });

                option.addEventListener("keydown", function (event) {
                    if (event.key === "ArrowDown") {
                        event.preventDefault();
                        sortOptions[(idx + 1) % sortOptions.length].focus();
                    } else if (event.key === "ArrowUp") {
                        event.preventDefault();
                        sortOptions[(idx - 1 + sortOptions.length) % sortOptions.length].focus();
                    } else if (event.key === "Home") {
                        event.preventDefault();
                        sortOptions[0].focus();
                    } else if (event.key === "End") {
                        event.preventDefault();
                        sortOptions[sortOptions.length - 1].focus();
                    } else if (event.key === "Escape") {
                        event.preventDefault();
                        setDropdownOpen(false);
                        sortTrigger.focus();
                    }
                });
            });

            document.addEventListener("click", function (event) {
                if (!sortDropdown.contains(event.target)) {
                    setDropdownOpen(false);
                }
            });

            document.addEventListener("keydown", function (event) {
                if (event.key === "Escape" && sortDropdown.classList.contains("is-open")) {
                    setDropdownOpen(false);
                    sortTrigger.focus();
                }
            });
        }

        /* -------------------------------------------------------------- */
        /* Transaction Detail & Inline Delete Confirmation                */
        /* -------------------------------------------------------------- */

        function receiptBustedUrl(baseUrl) {
            if (!baseUrl) return "";
            const sep = baseUrl.indexOf("?") === -1 ? "?" : "&";
            return baseUrl + sep + "v=" + receiptCacheBust;
        }

        function validateReceiptFile(file) {
            if (!file) return "Please choose a receipt image.";
            const type = (file.type || "").toLowerCase();
            const name = file.name || "";
            if (RECEIPT_ALLOWED_TYPES.indexOf(type) === -1 && !RECEIPT_ALLOWED_EXT_RE.test(name)) {
                return "Please select a PNG, JPG, or WebP receipt image.";
            }
            if (file.size > RECEIPT_MAX_BYTES) {
                return "Receipt image must be 5 MB or smaller.";
            }
            return "";
        }

        function revokePendingReceiptUrl() {
            if (pendingReceiptObjectUrl && window.URL && typeof window.URL.revokeObjectURL === "function") {
                window.URL.revokeObjectURL(pendingReceiptObjectUrl);
            }
            pendingReceiptObjectUrl = null;
        }

        function resetPendingReceiptState() {
            pendingReceiptFile = null;
            pendingReceiptRemove = false;
            editingExpenseHadReceipt = false;
            revokePendingReceiptUrl();
            if (expenseReceiptInput) expenseReceiptInput.value = "";
            if (expenseReceiptPreviewImg) expenseReceiptPreviewImg.removeAttribute("src");
            if (expenseReceiptPreviewBox) expenseReceiptPreviewBox.hidden = true;
            if (expenseReceiptEmpty) expenseReceiptEmpty.hidden = false;
        }

        function uploadReceiptForExpense(expenseId, file) {
            const formData = new FormData();
            formData.append("receipt", file);
            return fetch("/api/expenses/" + expenseId + "/receipt", {
                method: "POST",
                headers: { "Accept": "application/json" },
                body: formData
            }).then(function (resp) {
                if (resp.redirected) {
                    window.location.href = resp.url;
                    return null;
                }
                return resp.json().then(function (body) {
                    if (!resp.ok) {
                        throw new Error((body && body.error) || "Could not upload receipt.");
                    }
                    return body;
                });
            });
        }

        function deleteReceiptForExpense(expenseId) {
            return fetch("/api/expenses/" + expenseId + "/receipt", {
                method: "DELETE",
                headers: { "Accept": "application/json" }
            }).then(function (resp) {
                if (resp.redirected) {
                    window.location.href = resp.url;
                    return null;
                }
                return resp.json().then(function (body) {
                    if (!resp.ok) {
                        throw new Error((body && body.error) || "Could not remove receipt.");
                    }
                    return body;
                });
            });
        }

        function syncDetailReceiptUI(tx) {
            const hasReceipt = Boolean(tx && tx.has_receipt && tx.receipt_url);
            if (detailReceiptPreview) detailReceiptPreview.hidden = !hasReceipt;
            if (detailReceiptEmpty) detailReceiptEmpty.hidden = hasReceipt;
            if (detailReceiptViewBtn) detailReceiptViewBtn.hidden = !hasReceipt;
            if (detailReceiptDeleteBtn) detailReceiptDeleteBtn.hidden = !hasReceipt;
            if (detailReceiptUploadLabel) {
                detailReceiptUploadLabel.textContent = hasReceipt ? "Replace receipt" : "Attach receipt";
            }
            if (detailReceiptImg) {
                if (hasReceipt) {
                    detailReceiptImg.src = receiptBustedUrl(tx.receipt_url);
                } else {
                    detailReceiptImg.removeAttribute("src");
                }
            }
        }

        function openReceiptLightbox(tx) {
            if (!receiptLightboxController || !tx || !tx.receipt_url) return;
            if (receiptLightboxImg) {
                receiptLightboxImg.src = receiptBustedUrl(tx.receipt_url);
            }
            if (receiptLightboxMeta) {
                receiptLightboxMeta.textContent = (tx.description || "Expense") + " · " + (tx.formatted_amount || "") + " · " + (tx.date || "");
            }
            receiptLightboxController.open();
        }

        function resetDeleteConfirmation() {
            if (deleteConfirmBar) deleteConfirmBar.hidden = true;
            if (detailFooterActions) detailFooterActions.hidden = false;
            if (deleteProceedBtn) {
                deleteProceedBtn.disabled = false;
                deleteProceedBtn.classList.remove("is-loading");
                deleteProceedBtn.textContent = "Confirm delete";
            }
            deletingExpense = false;
        }

        function openRowDetails(row) {
            if (!detailController || !row) return;
            activeDetailTx = extractTxFromRow(row);
            resetDeleteConfirmation();

            if (detailAmount) detailAmount.textContent = activeDetailTx.formatted_amount;
            if (detailDesc) detailDesc.textContent = activeDetailTx.description;
            if (detailDate) detailDate.textContent = activeDetailTx.date;
            if (detailCat) {
                detailCat.textContent = activeDetailTx.category;
                detailCat.className = "category-badge category-" + activeDetailTx.category_key;
            }
            syncDetailReceiptUI(activeDetailTx);
            detailController.open();
        }

        function performDeleteExpense(tx) {
            if (!tx || !tx.id || deletingExpense) return;
            deletingExpense = true;
            if (deleteProceedBtn) {
                deleteProceedBtn.disabled = true;
                deleteProceedBtn.classList.add("is-loading");
                deleteProceedBtn.textContent = "Deleting...";
            }

            fetch("/api/expenses/" + tx.id, {
                method: "DELETE",
                headers: { "Accept": "application/json" }
            })
                .then(function (resp) {
                    if (resp.redirected) {
                        window.location.href = resp.url;
                        return null;
                    }
                    return resp.json().then(function (body) {
                        if (!resp.ok) {
                            throw new Error((body && body.error) || "Could not delete expense.");
                        }
                        return body;
                    });
                })
                .then(function (body) {
                    if (!body) return;
                    if (detailController) detailController.close();

                    const row = tbody ? tbody.querySelector('tr.tx-row[data-id="' + tx.id + '"]') : null;
                    const finalizeRefresh = function () {
                        deletingExpense = false;
                        loadPeriodOverview(activePeriod, activeStartDate, activeEndDate, {
                            useSkeleton: false
                        });
                    };

                    if (row && !prefersReducedMotion()) {
                        row.classList.remove("tx-row-enter");
                        row.classList.add("tx-row-exit");
                        window.setTimeout(finalizeRefresh, 200);
                    } else {
                        finalizeRefresh();
                    }

                    const deletedSnap = body.deleted_expense;
                    notify("success", "Deleted " + tx.description + " (" + tx.formatted_amount + ")", {
                        title: "Expense removed",
                        duration: deletedSnap ? 6000 : 3800,
                        actionLabel: deletedSnap ? "Undo" : "",
                        onAction: deletedSnap ? function () {
                            restoreDeletedExpense(deletedSnap);
                        } : undefined
                    });
                })
                .catch(function (err) {
                    deletingExpense = false;
                    if (deleteProceedBtn) {
                        deleteProceedBtn.disabled = false;
                        deleteProceedBtn.classList.remove("is-loading");
                        deleteProceedBtn.textContent = "Confirm delete";
                    }
                    notify("error", err && err.message ? err.message : "Could not delete expense.");
                });
        }

        function restoreDeletedExpense(snap) {
            if (!snap) return;
            fetch("/api/expenses", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Accept": "application/json"
                },
                body: JSON.stringify({
                    amount: snap.amount,
                    category: snap.category,
                    date: snap.iso_date,
                    description: snap.description
                })
            })
                .then(function (resp) {
                    if (resp.redirected) {
                        window.location.href = resp.url;
                        return null;
                    }
                    return resp.json().then(function (body) {
                        if (!resp.ok) {
                            throw new Error((body && body.error) || "Could not restore expense.");
                        }
                        return body;
                    });
                })
                .then(function (body) {
                    if (!body) return;
                    const restored = body.expense || {};
                    pendingHighlightExpenseId = restored.id || null;
                    loadPeriodOverview(activePeriod, activeStartDate, activeEndDate, {
                        useSkeleton: false
                    });
                    notify(
                        "success",
                        (restored.description || snap.description) + " · " + (restored.formatted_amount || snap.formatted_amount),
                        { title: "Expense restored" }
                    );
                })
                .catch(function (err) {
                    notify("error", err && err.message ? err.message : "Could not restore deleted expense.");
                });
        }

        if (detailReceiptViewBtn) {
            detailReceiptViewBtn.addEventListener("click", function () {
                openReceiptLightbox(activeDetailTx);
            });
        }

        if (detailReceiptThumbBtn) {
            detailReceiptThumbBtn.addEventListener("click", function () {
                openReceiptLightbox(activeDetailTx);
            });
        }

        if (detailReceiptInput) {
            detailReceiptInput.addEventListener("change", function () {
                const file = detailReceiptInput.files && detailReceiptInput.files[0];
                detailReceiptInput.value = "";
                if (!file || !activeDetailTx || !activeDetailTx.id || receiptUploadingInDetail) return;

                const errMsg = validateReceiptFile(file);
                if (errMsg) {
                    notify("error", errMsg);
                    return;
                }

                receiptUploadingInDetail = true;
                if (detailReceiptUploadLabel) detailReceiptUploadLabel.textContent = "Uploading...";
                uploadReceiptForExpense(activeDetailTx.id, file)
                    .then(function (body) {
                        if (!body) return;
                        receiptCacheBust = Date.now();
                        activeDetailTx.has_receipt = Boolean(body.has_receipt);
                        activeDetailTx.receipt_url = body.receipt_url || "";
                        syncDetailReceiptUI(activeDetailTx);
                        pendingHighlightExpenseId = activeDetailTx.id;
                        loadPeriodOverview(activePeriod, activeStartDate, activeEndDate, { useSkeleton: false });
                        notify("success", "Receipt saved for " + (activeDetailTx.description || "expense") + ".");
                    })
                    .catch(function (err) {
                        syncDetailReceiptUI(activeDetailTx);
                        notify("error", err && err.message ? err.message : "Could not upload receipt.");
                    })
                    .finally(function () {
                        receiptUploadingInDetail = false;
                    });
            });
        }

        if (detailReceiptDeleteBtn) {
            detailReceiptDeleteBtn.addEventListener("click", function () {
                if (!activeDetailTx || !activeDetailTx.id || receiptUploadingInDetail) return;
                receiptUploadingInDetail = true;
                detailReceiptDeleteBtn.disabled = true;
                deleteReceiptForExpense(activeDetailTx.id)
                    .then(function (body) {
                        if (!body) return;
                        receiptCacheBust = Date.now();
                        activeDetailTx.has_receipt = false;
                        activeDetailTx.receipt_url = "";
                        syncDetailReceiptUI(activeDetailTx);
                        pendingHighlightExpenseId = activeDetailTx.id;
                        loadPeriodOverview(activePeriod, activeStartDate, activeEndDate, { useSkeleton: false });
                        notify("success", "Receipt removed.");
                    })
                    .catch(function (err) {
                        notify("error", err && err.message ? err.message : "Could not remove receipt.");
                    })
                    .finally(function () {
                        receiptUploadingInDetail = false;
                        detailReceiptDeleteBtn.disabled = false;
                    });
            });
        }

        if (detailEditBtn) {
            detailEditBtn.addEventListener("click", function () {
                const tx = activeDetailTx;
                if (!tx) return;
                if (detailController) detailController.close();
                openExpenseModal("edit", tx);
            });
        }

        if (detailDeleteBtn) {
            detailDeleteBtn.addEventListener("click", function () {
                if (!activeDetailTx) return;
                if (deleteConfirmText) {
                    deleteConfirmText.textContent = "Delete " + activeDetailTx.formatted_amount + " (" + activeDetailTx.description + ")?";
                }
                if (detailFooterActions) detailFooterActions.hidden = true;
                if (deleteConfirmBar) {
                    deleteConfirmBar.hidden = false;
                    if (deleteCancelBtn) {
                        window.requestAnimationFrame(function () { deleteCancelBtn.focus(); });
                    }
                }
            });
        }

        if (deleteCancelBtn) {
            deleteCancelBtn.addEventListener("click", function () {
                resetDeleteConfirmation();
                if (detailDeleteBtn) detailDeleteBtn.focus();
            });
        }

        if (deleteProceedBtn) {
            deleteProceedBtn.addEventListener("click", function () {
                performDeleteExpense(activeDetailTx);
            });
        }

        function bindRowListeners() {
            getRows().forEach(function (row) {
                row.addEventListener("click", function (event) {
                    if (event.target.closest("[data-row-action]")) return;
                    openRowDetails(row);
                });
                row.addEventListener("keydown", function (event) {
                    if (event.target.closest("[data-row-action]")) return;
                    if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        openRowDetails(row);
                    }
                });

                const editAction = row.querySelector('[data-row-action="edit"]');
                if (editAction) {
                    editAction.addEventListener("click", function (event) {
                        event.stopPropagation();
                        openExpenseModal("edit", extractTxFromRow(row));
                    });
                }

                const deleteAction = row.querySelector('[data-row-action="delete"]');
                if (deleteAction) {
                    deleteAction.addEventListener("click", function (event) {
                        event.stopPropagation();
                        openRowDetails(row);
                        window.requestAnimationFrame(function () {
                            if (detailDeleteBtn) detailDeleteBtn.click();
                        });
                    });
                }
            });
        }

        /* -------------------------------------------------------------- */
        /* Add / Edit Expense Modal                                       */
        /* -------------------------------------------------------------- */

        function showExpenseFormError(message) {
            if (!expenseFormError) return;
            expenseFormError.textContent = message;
            expenseFormError.hidden = false;
        }

        function clearExpenseFormError() {
            if (expenseAmountInput) expenseAmountInput.classList.remove("is-invalid");
            if (expenseDateInput) expenseDateInput.classList.remove("is-invalid");
            if (!expenseFormError) return;
            expenseFormError.textContent = "";
            expenseFormError.hidden = true;
        }

        function selectExpenseCategoryPill(categoryName) {
            const pills = expenseCategoryGrid
                ? Array.from(expenseCategoryGrid.querySelectorAll(".expense-cat-pill[data-category-value]"))
                : [];
            const targetKey = normalizeCategoryKey(categoryName);
            let matched = false;

            pills.forEach(function (pill) {
                const val = pill.getAttribute("data-category-value") || "";
                const pillKey = normalizeCategoryKey(val);
                const isMatch = val.toLowerCase() === String(categoryName || "").trim().toLowerCase() || pillKey === targetKey;
                if (isMatch && !matched) {
                    matched = true;
                    pill.classList.add("is-selected");
                    pill.setAttribute("aria-checked", "true");
                    if (expenseCategoryInput) {
                        expenseCategoryInput.value = val;
                    }
                } else {
                    pill.classList.remove("is-selected");
                    pill.setAttribute("aria-checked", "false");
                }
            });

            if (!matched && pills.length) {
                pills[0].classList.add("is-selected");
                pills[0].setAttribute("aria-checked", "true");
                if (expenseCategoryInput) {
                    expenseCategoryInput.value = pills[0].getAttribute("data-category-value") || "Food";
                }
            }
        }

        function syncDescCounter() {
            if (!expenseDescInput || !expenseDescCounter) return;
            const len = expenseDescInput.value.length;
            expenseDescCounter.textContent = len + " / 160";
            expenseDescCounter.classList.toggle("is-near-limit", len >= 135);
        }

        function openExpenseModal(mode, txData) {
            if (!expenseController || !expenseForm) return;
            clearExpenseFormError();
            resetPendingReceiptState();

            const isEdit = mode === "edit" && txData && txData.id;
            editingExpenseId = isEdit ? txData.id : null;
            editingExpenseHadReceipt = Boolean(isEdit && txData.has_receipt && txData.receipt_url);

            if (expenseModalTitle) {
                expenseModalTitle.textContent = isEdit ? "Edit Expense" : "Add Expense";
            }
            if (expenseSubmitLabel) {
                expenseSubmitLabel.textContent = isEdit ? "Save Changes" : "Add Expense";
            }

            if (expenseAmountInput) {
                expenseAmountInput.value = isEdit ? String(txData.amount || "") : "";
            }
            if (expenseDateInput) {
                expenseDateInput.value = (txData && txData.iso_date) ? txData.iso_date : todayIso();
            }
            if (expenseDescInput) {
                expenseDescInput.value = isEdit ? (txData.description || "") : "";
                syncDescCounter();
            }

            if (editingExpenseHadReceipt && expenseReceiptPreviewImg && expenseReceiptPreviewBox && expenseReceiptEmpty) {
                expenseReceiptPreviewImg.src = receiptBustedUrl(txData.receipt_url);
                if (expenseReceiptFileName) expenseReceiptFileName.textContent = "Current receipt image";
                expenseReceiptEmpty.hidden = true;
                expenseReceiptPreviewBox.hidden = false;
            }

            selectExpenseCategoryPill(isEdit ? txData.category : "Food");
            expenseController.open();

            window.requestAnimationFrame(function () {
                if (expenseAmountInput) {
                    expenseAmountInput.focus();
                    if (isEdit) expenseAmountInput.select();
                }
            });
        }

        if (expenseReceiptPickBtn && expenseReceiptInput) {
            expenseReceiptPickBtn.addEventListener("click", function () {
                expenseReceiptInput.click();
            });
        }

        if (expenseReceiptChangeBtn && expenseReceiptInput) {
            expenseReceiptChangeBtn.addEventListener("click", function () {
                expenseReceiptInput.click();
            });
        }

        if (expenseReceiptRemoveBtn) {
            expenseReceiptRemoveBtn.addEventListener("click", function () {
                const hadServerReceipt = editingExpenseHadReceipt;
                resetPendingReceiptState();
                editingExpenseHadReceipt = hadServerReceipt;
                pendingReceiptRemove = hadServerReceipt;
            });
        }

        if (expenseReceiptInput) {
            expenseReceiptInput.addEventListener("change", function () {
                const file = expenseReceiptInput.files && expenseReceiptInput.files[0];
                expenseReceiptInput.value = "";
                if (!file) return;

                const errMsg = validateReceiptFile(file);
                if (errMsg) {
                    showExpenseFormError(errMsg);
                    return;
                }
                clearExpenseFormError();
                revokePendingReceiptUrl();
                pendingReceiptFile = file;
                pendingReceiptRemove = false;

                if (window.URL && typeof window.URL.createObjectURL === "function") {
                    pendingReceiptObjectUrl = window.URL.createObjectURL(file);
                    if (expenseReceiptPreviewImg) {
                        expenseReceiptPreviewImg.src = pendingReceiptObjectUrl;
                    }
                }
                if (expenseReceiptFileName) {
                    expenseReceiptFileName.textContent = file.name || "Selected receipt";
                }
                if (expenseReceiptEmpty) expenseReceiptEmpty.hidden = true;
                if (expenseReceiptPreviewBox) expenseReceiptPreviewBox.hidden = false;
            });
        }

        openAddBtns.forEach(function (btn) {
            btn.addEventListener("click", function () {
                openExpenseModal("create", null);
            });
        });

        if (expenseCategoryGrid) {
            expenseCategoryGrid.querySelectorAll(".expense-cat-pill[data-category-value]").forEach(function (pill) {
                pill.addEventListener("click", function () {
                    selectExpenseCategoryPill(pill.getAttribute("data-category-value"));
                });
            });
        }

        document.querySelectorAll(".amount-preset-chip[data-amount-add]").forEach(function (chip) {
            chip.addEventListener("click", function () {
                if (!expenseAmountInput) return;
                const delta = parseFloat(chip.getAttribute("data-amount-add") || "0");
                const current = parseFloat(expenseAmountInput.value || "0") || 0;
                const next = Math.max(0, current + delta);
                expenseAmountInput.value = Number.isInteger(next) ? String(next) : next.toFixed(2);
                expenseAmountInput.focus();
            });
        });

        document.querySelectorAll(".amount-preset-chip[data-date-preset]").forEach(function (chip) {
            chip.addEventListener("click", function () {
                if (!expenseDateInput) return;
                const preset = chip.getAttribute("data-date-preset");
                expenseDateInput.value = shiftIsoDate(preset === "yesterday" ? -1 : 0);
                expenseDateInput.classList.remove("is-invalid");
                expenseDateInput.focus();
            });
        });

        [expenseAmountInput, expenseDateInput].forEach(function (fieldEl) {
            if (!fieldEl) return;
            fieldEl.addEventListener("input", function () {
                fieldEl.classList.remove("is-invalid");
                clearExpenseFormError();
            });
        });

        if (expenseDescInput) {
            expenseDescInput.addEventListener("input", syncDescCounter);
        }

        if (expenseForm) {
            expenseForm.addEventListener("submit", function (event) {
                event.preventDefault();
                if (savingExpense) return;
                clearExpenseFormError();

                const rawAmount = parseFloat(expenseAmountInput ? expenseAmountInput.value : "");
                const category = expenseCategoryInput ? expenseCategoryInput.value.trim() : "";
                const isoDate = expenseDateInput ? expenseDateInput.value.trim() : "";
                const description = expenseDescInput ? expenseDescInput.value.trim() : "";

                if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
                    if (expenseAmountInput) {
                        expenseAmountInput.classList.add("is-invalid");
                        expenseAmountInput.focus();
                    }
                    showExpenseFormError("Please enter a valid amount greater than ₹0.");
                    return;
                }
                if (!category) {
                    showExpenseFormError("Please choose a category.");
                    return;
                }
                if (!isoDate) {
                    if (expenseDateInput) {
                        expenseDateInput.classList.add("is-invalid");
                        expenseDateInput.focus();
                    }
                    showExpenseFormError("Please select an expense date.");
                    return;
                }

                savingExpense = true;
                if (expenseSubmitBtn) {
                    expenseSubmitBtn.disabled = true;
                    expenseSubmitBtn.classList.add("is-loading");
                }
                if (expenseSubmitLabel) {
                    expenseSubmitLabel.textContent = editingExpenseId ? "Saving..." : "Adding...";
                }

                const isEdit = Boolean(editingExpenseId);
                const url = isEdit ? ("/api/expenses/" + editingExpenseId) : "/api/expenses";
                const method = isEdit ? "PUT" : "POST";

                fetch(url, {
                    method: method,
                    headers: {
                        "Content-Type": "application/json",
                        "Accept": "application/json"
                    },
                    body: JSON.stringify({
                        amount: rawAmount,
                        category: category,
                        date: isoDate,
                        description: description
                    })
                })
                    .then(function (resp) {
                        if (resp.redirected) {
                            window.location.href = resp.url;
                            return null;
                        }
                        return resp.json().then(function (body) {
                            if (!resp.ok) {
                                throw new Error((body && body.error) || "Could not save expense.");
                            }
                            return body;
                        });
                    })
                    .then(function (body) {
                        if (!body) return null;
                        const savedExpense = body.expense || {};
                        const receiptPromise = pendingReceiptFile && savedExpense.id
                            ? uploadReceiptForExpense(savedExpense.id, pendingReceiptFile)
                                .then(function () {
                                    receiptCacheBust = Date.now();
                                    return "";
                                })
                                .catch(function (err) {
                                    return (err && err.message) || "Expense saved, but receipt upload failed.";
                                })
                            : (isEdit && pendingReceiptRemove && savedExpense.id
                                ? deleteReceiptForExpense(savedExpense.id)
                                    .then(function () {
                                        receiptCacheBust = Date.now();
                                        return "";
                                    })
                                    .catch(function (err) {
                                        return (err && err.message) || "Expense saved, but receipt removal failed.";
                                    })
                                : Promise.resolve(""));

                        return receiptPromise.then(function (receiptWarning) {
                            return {
                                savedExpense: savedExpense,
                                receiptWarning: receiptWarning
                            };
                        });
                    })
                    .then(function (result) {
                        if (!result) return;
                        const savedExpense = result.savedExpense;
                        const receiptWarning = result.receiptWarning;
                        pendingHighlightExpenseId = savedExpense.id || null;

                        if (expenseSubmitBtn) {
                            expenseSubmitBtn.classList.remove("is-loading");
                            expenseSubmitBtn.classList.add("is-confirmed");
                        }
                        if (expenseSubmitLabel) {
                            expenseSubmitLabel.textContent = isEdit ? "Saved" : "Added";
                        }

                        const confirmDelay = prefersReducedMotion() ? 20 : 340;
                        window.setTimeout(function () {
                            savingExpense = false;
                            if (expenseController) expenseController.close();
                            loadPeriodOverview(activePeriod, activeStartDate, activeEndDate, {
                                useSkeleton: false
                            });

                            if (receiptWarning) {
                                notify("error", receiptWarning);
                            }

                            const savedIso = savedExpense.iso_date || isoDate;
                            const outsidePeriod = activePeriod !== "all" && (
                                (currentPeriodStart && savedIso < currentPeriodStart) ||
                                (currentPeriodEnd && savedIso > currentPeriodEnd)
                            );

                            if (outsidePeriod) {
                                notify(
                                    "info",
                                    savedExpense.description + " saved on " + (savedExpense.date || savedIso) + " (outside " + currentPeriodLabel + ").",
                                    {
                                        title: isEdit ? "Expense updated" : "Expense added",
                                        duration: 5500,
                                        actionLabel: "View all time",
                                        onAction: function () {
                                            const allBtn = periodSelector ? periodSelector.querySelector('.period-pill[data-period="all"]') : null;
                                            if (allBtn) allBtn.click();
                                        }
                                    }
                                );
                            } else {
                                notify(
                                    "success",
                                    savedExpense.description + " · " + (savedExpense.formatted_amount || ""),
                                    { title: isEdit ? "Expense updated" : "Expense added" }
                                );
                            }
                        }, confirmDelay);
                    })
                    .catch(function (err) {
                        savingExpense = false;
                        if (expenseSubmitBtn) {
                            expenseSubmitBtn.disabled = false;
                            expenseSubmitBtn.classList.remove("is-loading", "is-confirmed");
                        }
                        if (expenseSubmitLabel) {
                            expenseSubmitLabel.textContent = isEdit ? "Save Changes" : "Add Expense";
                        }
                        showExpenseFormError(err && err.message ? err.message : "Could not save expense.");
                    });
            });
        }

        /* -------------------------------------------------------------- */
        /* Overview Render & Server Synchronization                       */
        /* -------------------------------------------------------------- */

        function renderInsights(insightsList) {
            if (!insightsGrid) return;
            const list = Array.isArray(insightsList) ? insightsList : [];
            if (!list.length) {
                insightsGrid.hidden = true;
                insightsGrid.innerHTML = "";
                return;
            }

            insightsGrid.hidden = false;
            insightsGrid.innerHTML = list.map(function (item) {
                const tone = escapeHtml(item.tone || "neutral");
                const actionAttr = item.action ? ' data-insight-action="' + escapeHtml(item.action) + '"' : "";
                const dateAttr = item.iso_date ? ' data-insight-date="' + escapeHtml(item.iso_date) + '"' : "";
                const catAttr = item.category ? ' data-insight-category="' + escapeHtml(item.category) + '"' : "";
                const catKeyAttr = item.category_key ? ' data-insight-category-key="' + escapeHtml(item.category_key) + '"' : "";
                const periodAttr = item.target_period ? ' data-insight-period="' + escapeHtml(item.target_period) + '"' : "";

                return (
                    '<button type="button" class="insight-pill insight-pill--' + tone + ' glass-subtle" data-stagger-item' +
                        actionAttr + dateAttr + catAttr + catKeyAttr + periodAttr + ">" +
                        '<span class="insight-pill-head">' +
                            '<span class="insight-pill-label">' + escapeHtml(item.label || "") + "</span>" +
                            '<span class="insight-pill-dot" aria-hidden="true"></span>' +
                        "</span>" +
                        '<span class="insight-pill-value profile-tabular">' + escapeHtml(item.value || "") + "</span>" +
                        '<span class="insight-pill-detail">' + escapeHtml(item.detail || "") + "</span>" +
                    "</button>"
                );
            }).join("");

            if (window.SpendlyRecapCalendar && typeof window.SpendlyRecapCalendar.refresh === "function") {
                window.SpendlyRecapCalendar.refresh();
            }
            if (data.recurring && window.SpendlyRecurring && typeof window.SpendlyRecurring.render === "function") {
                window.SpendlyRecurring.render(data.recurring);
            }
            if (window.SpendlyMotion && typeof window.SpendlyMotion.refreshScroll === "function") {
                window.SpendlyMotion.refreshScroll();
            }
        }

        function renderOverview(data) {
            if (!data) return;
            currentPeriodStart = data.start_date || "";
            currentPeriodEnd = data.end_date || "";
            currentPeriodLabel = data.period_label || "All time";

            if (window.SpendlyMotion && typeof window.SpendlyMotion.setDominantCategory === "function") {
                window.SpendlyMotion.setDominantCategory(data.dominant_category_key || "default");
            } else {
                document.body.setAttribute("data-dominant-category", data.dominant_category_key || "default");
            }

            if (window.SpendlySpendingCard && typeof window.SpendlySpendingCard.update === "function") {
                window.SpendlySpendingCard.update(data.spending_card || data, true);
            }

            if (dominantThemeText) {
                const badgeText = data.dominant_category_name
                    ? "Theme: " + data.dominant_category_name + " · " + data.dominant_category_share + "%"
                    : "Personal Ledger · INR";
                if (window.SpendlyMotion && typeof window.SpendlyMotion.swapText === "function") {
                    window.SpendlyMotion.swapText(dominantThemeText, badgeText);
                } else {
                    dominantThemeText.textContent = badgeText;
                }
            }

            const summary = data.summary || {};
            totalPeriodExpenseCount = Number(summary.expense_count || 0);

            if (statTotalSpent) {
                if (window.SpendlyMotion && typeof window.SpendlyMotion.animateTextValue === "function") {
                    window.SpendlyMotion.animateTextValue(statTotalSpent, summary.formatted_total_spent || "₹0.00");
                } else {
                    statTotalSpent.textContent = summary.formatted_total_spent || "₹0.00";
                }
            }
            if (statPeriodCaption) {
                statPeriodCaption.textContent = (data.period_label || "All time") + " expenses";
            }
            if (statExpenseCount) {
                if (window.SpendlyMotion && typeof window.SpendlyMotion.animateTextValue === "function") {
                    window.SpendlyMotion.animateTextValue(statExpenseCount, String(totalPeriodExpenseCount));
                } else {
                    statExpenseCount.textContent = String(totalPeriodExpenseCount);
                }
            }
            if (statTopCategory) {
                const nextTop = summary.top_category_name || "No expenses yet";
                if (window.SpendlyMotion && typeof window.SpendlyMotion.swapText === "function") {
                    window.SpendlyMotion.swapText(statTopCategory, nextTop);
                } else {
                    statTopCategory.textContent = nextTop;
                }
            }
            if (statTopShare) {
                const nextShare = data.dominant_category_name
                    ? data.dominant_category_share + "% of spending"
                    : "Highest spend share";
                if (window.SpendlyMotion && typeof window.SpendlyMotion.swapText === "function") {
                    window.SpendlyMotion.swapText(statTopShare, nextShare);
                } else {
                    statTopShare.textContent = nextShare;
                }
            }

            const categories = Array.isArray(data.categories) ? data.categories : [];
            const timeline = Array.isArray(data.timeline) ? data.timeline : [];
            renderInsights(data.insights || []);
            if (window.SpendlyBudgets) {
                if (data.budgets && typeof window.SpendlyBudgets.getCurrentMonth === "function" && window.SpendlyBudgets.getCurrentMonth() === data.budgets.month) {
                    window.SpendlyBudgets.render(data.budgets);
                } else if (typeof window.SpendlyBudgets.refresh === "function") {
                    window.SpendlyBudgets.refresh();
                }
            }

            if (categoryCountMeta) {
                categoryCountMeta.textContent = categories.length === 1
                    ? "1 category"
                    : categories.length + " categories";
            }
            if (categoryChartBar && categoryList && categoryChartWrap && categoryEmptyState) {
                if (categories.length === 0) {
                    categoryChartWrap.hidden = true;
                    categoryList.hidden = true;
                    categoryEmptyState.hidden = false;
                    categoryChartBar.innerHTML = "";
                    categoryList.innerHTML = "";
                } else {
                    categoryChartWrap.hidden = false;
                    categoryList.hidden = false;
                    categoryEmptyState.hidden = true;

                    categoryChartBar.innerHTML = categories.map(function (item) {
                        const key = escapeHtml(item.key || "other");
                        const catName = escapeHtml(item.category);
                        return '<div class="category-chart-segment category-fill-' + key + '" data-pct="' + Number(item.pct || 0) + '" data-category-filter="' + key + '" title="' + catName + ": " + Number(item.pct || 0) + '%"></div>';
                    }).join("");

                    categoryList.innerHTML = categories.map(function (item) {
                        const key = escapeHtml(item.key || "other");
                        const catName = escapeHtml(item.category);
                        const iconSvg = CATEGORY_SVGS[item.key] || CATEGORY_SVGS.other;
                        const countLabel = Number(item.count) === 1 ? "1 item" : Number(item.count) + " items";
                        return (
                            '<li class="category-item" tabindex="0" data-stagger-item data-category-filter="' + key + '">' +
                                '<div class="category-item-row">' +
                                    '<div class="category-item-left">' +
                                        '<span class="category-icon-tile category-icon-' + key + '" aria-hidden="true">' + iconSvg + "</span>" +
                                        '<span class="category-badge category-' + key + '">' + catName + "</span>" +
                                        '<span class="category-count">' + escapeHtml(countLabel) + "</span>" +
                                    "</div>" +
                                    '<div class="category-item-right profile-tabular">' +
                                        '<span class="category-amount">' + escapeHtml(item.formatted_total) + "</span>" +
                                        '<span class="category-pct">' + Number(item.pct || 0) + "%</span>" +
                                    "</div>" +
                                "</div>" +
                                '<div class="category-bar-track">' +
                                    '<div class="category-bar-fill category-fill-' + key + '" data-pct="' + Number(item.pct || 0) + '"></div>' +
                                "</div>" +
                            "</li>"
                        );
                    }).join("");

                    window.requestAnimationFrame(function () {
                        fillCategoryBars(false);
                    });
                }
            }

            if (window.SpendlyDashboardCharts && typeof window.SpendlyDashboardCharts.update === "function") {
                window.SpendlyDashboardCharts.update(
                    categories,
                    timeline,
                    summary.formatted_total_spent || "₹0.00",
                    true
                );
            }

            const transactions = Array.isArray(data.transactions) ? data.transactions : [];
            if (activeCategory !== "all") {
                const stillPresent = categories.some(function (c) { return c.key === activeCategory; });
                if (!stillPresent) activeCategory = "all";
            }

            if (txFilterBar && txTableWrap && tbody) {
                if (categories.length === 0 && transactions.length === 0) {
                    txFilterBar.hidden = true;
                    txTableWrap.hidden = true;
                    tbody.innerHTML = "";
                } else {
                    txFilterBar.hidden = false;
                    const seen = {};
                    const chipsHtml = [
                        '<button type="button" class="tx-filter-chip' + (activeCategory === "all" ? " is-active" : "") + '" data-filter-category="all">All</button>'
                    ];
                    const chipSource = categories.length ? categories : transactions;
                    chipSource.forEach(function (entry) {
                        const key = entry.key || entry.category_key || "other";
                        const label = entry.category || "Other";
                        if (!seen[key]) {
                            seen[key] = true;
                            chipsHtml.push(
                                '<button type="button" class="tx-filter-chip' + (activeCategory === key ? " is-active" : "") + '" data-filter-category="' + escapeHtml(key) + '">' + escapeHtml(label) + "</button>"
                            );
                        }
                    });
                    txFilterBar.innerHTML = chipsHtml.join("");

                    if (transactions.length === 0) {
                        txTableWrap.hidden = true;
                        tbody.innerHTML = "";
                    } else {
                        txTableWrap.hidden = false;
                        tbody.innerHTML = transactions.map(function (tx, index) {
                            const key = escapeHtml(tx.category_key || "other");
                            const flashClass = (pendingHighlightExpenseId && Number(tx.id) === Number(pendingHighlightExpenseId))
                                ? " is-just-updated"
                                : "";
                            const hasReceipt = Boolean(tx.has_receipt && tx.receipt_url);
                            const receiptChip = hasReceipt
                                ? '<span class="tx-receipt-tag" title="Receipt attached" aria-label="Receipt attached"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>Receipt</span>'
                                : "";
                            return (
                                '<tr class="tx-row' + flashClass + '" tabindex="0" data-index="' + index + '"' +
                                    ' data-id="' + escapeHtml(tx.id) + '"' +
                                    ' data-iso-date="' + escapeHtml(tx.iso_date || "") + '"' +
                                    ' data-date="' + escapeHtml(tx.date) + '"' +
                                    ' data-description="' + escapeHtml(tx.description) + '"' +
                                    ' data-category="' + escapeHtml(tx.category) + '"' +
                                    ' data-category-key="' + key + '"' +
                                    ' data-raw-amount="' + escapeHtml(tx.amount) + '"' +
                                    ' data-amount="' + escapeHtml(tx.formatted_amount) + '"' +
                                    ' data-has-receipt="' + (hasReceipt ? "1" : "0") + '"' +
                                    ' data-receipt-url="' + escapeHtml(tx.receipt_url || "") + '">' +
                                    '<td class="profile-td-date">' + escapeHtml(tx.date) + "</td>" +
                                    '<td class="profile-td-desc"><span class="tx-desc-wrap"><span class="tx-cat-dot category-dot-' + key + '" aria-hidden="true"></span><span>' + escapeHtml(tx.description) + "</span>" + receiptChip + "</span></td>" +
                                    '<td><span class="category-badge category-' + key + '">' + escapeHtml(tx.category) + "</span></td>" +
                                    '<td class="profile-td-amount is-right profile-tabular">' +
                                        '<span class="tx-amount-cell">' +
                                            '<span class="tx-amount-value">' + escapeHtml(tx.formatted_amount) + "</span>" +
                                            '<span class="tx-row-actions">' +
                                                '<button type="button" class="tx-row-action-btn" data-row-action="edit" aria-label="Edit ' + escapeHtml(tx.description) + '" title="Edit expense">' + ACTION_SVGS.edit + "</button>" +
                                                '<button type="button" class="tx-row-action-btn tx-row-action-btn--danger" data-row-action="delete" aria-label="Delete ' + escapeHtml(tx.description) + '" title="Delete expense">' + ACTION_SVGS.delete + "</button>" +
                                            "</span>" +
                                        "</span>" +
                                    "</td>" +
                                "</tr>"
                            );
                        }).join("");
                    }
                }
            }

            pendingHighlightExpenseId = null;

            bindFilterAndCategoryListeners();
            bindRowListeners();
            setCategoryFilter(activeCategory);
        }

        function loadPeriodOverview(period, startDate, endDate, options) {
            const opts = options || {};
            activePeriod = period || "all";
            activeStartDate = startDate || "";
            activeEndDate = endDate || "";

            dashboardSection.setAttribute("data-active-period", activePeriod);

            if (overviewAbortCtrl && typeof overviewAbortCtrl.abort === "function") {
                overviewAbortCtrl.abort();
            }
            overviewAbortCtrl = typeof AbortController === "function" ? new AbortController() : null;

            const params = new URLSearchParams();
            params.set("period", activePeriod);
            if (activePeriod === "custom") {
                if (activeStartDate) params.set("start_date", activeStartDate);
                if (activeEndDate) params.set("end_date", activeEndDate);
            }
            if (activeExactDate) {
                params.set("date", activeExactDate);
                params.set("limit", "50");
            } else if (activeSearch.trim()) {
                params.set("q", activeSearch.trim());
                params.set("limit", "50");
            } else if (showAllTransactions) {
                params.set("limit", "50");
            } else {
                params.set("limit", "5");
            }

            const useSkeleton = opts.useSkeleton !== false && !prefersReducedMotion();
            if (useSkeleton) {
                setLoadingSkeleton(true);
            }

            const fetchPromise = fetch("/api/profile/overview?" + params.toString(), {
                headers: { "Accept": "application/json" },
                signal: overviewAbortCtrl ? overviewAbortCtrl.signal : undefined
            }).then(function (resp) {
                if (resp.redirected) {
                    window.location.href = resp.url;
                    return null;
                }
                if (!resp.ok) throw new Error("Failed to load period overview");
                return resp.json();
            });

            const minSkeletonBridge = useSkeleton
                ? new Promise(function (resolve) { window.setTimeout(resolve, 180); })
                : Promise.resolve();

            return Promise.all([fetchPromise, minSkeletonBridge])
                .then(function (results) {
                    const data = results[0];
                    if (useSkeleton) setLoadingSkeleton(false);
                    if (data) renderOverview(data);
                })
                .catch(function (err) {
                    if (err && err.name === "AbortError") return;
                    if (useSkeleton) setLoadingSkeleton(false);
                    notify("error", "Could not refresh spending data. Please try again.");
                });
        }

        /* -------------------------------------------------------------- */
        /* Search, Show All, Reset & Period Listeners                     */
        /* -------------------------------------------------------------- */

        function syncSearchClearBtn() {
            if (!searchClearBtn || !searchInput) return;
            searchClearBtn.hidden = searchInput.value.length === 0;
        }

        if (searchInput) {
            searchInput.addEventListener("input", function () {
                activeSearch = searchInput.value || "";
                syncSearchClearBtn();
                if (searchDebounceTimer) {
                    window.clearTimeout(searchDebounceTimer);
                }
                searchDebounceTimer = window.setTimeout(function () {
                    loadPeriodOverview(activePeriod, activeStartDate, activeEndDate, {
                        useSkeleton: false
                    });
                }, 190);
            });

            searchInput.addEventListener("keydown", function (event) {
                if (event.key === "Escape" && searchInput.value) {
                    event.stopPropagation();
                    searchInput.value = "";
                    activeSearch = "";
                    syncSearchClearBtn();
                    loadPeriodOverview(activePeriod, activeStartDate, activeEndDate, {
                        useSkeleton: false
                    });
                }
            });
        }

        if (searchClearBtn && searchInput) {
            searchClearBtn.addEventListener("click", function () {
                searchInput.value = "";
                activeSearch = "";
                syncSearchClearBtn();
                searchInput.focus();
                loadPeriodOverview(activePeriod, activeStartDate, activeEndDate, {
                    useSkeleton: false
                });
            });
        }

        document.addEventListener("keydown", function (event) {
            if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
            const tag = document.activeElement ? document.activeElement.tagName : "";
            if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
            if (document.querySelector(".spendly-modal.is-open")) return;
            if (searchInput) {
                event.preventDefault();
                searchInput.focus();
            }
        });

        if (txLimitToggleBtn) {
            txLimitToggleBtn.addEventListener("click", function () {
                showAllTransactions = !showAllTransactions;
                loadPeriodOverview(activePeriod, activeStartDate, activeEndDate, {
                    useSkeleton: true
                });
            });
        }

        if (emptyResetBtn) {
            emptyResetBtn.addEventListener("click", function () {
                const hadFilters = activeCategory !== "all" || activeSearch.trim() !== "" || activeExactDate !== "";
                if (hadFilters) {
                    if (searchInput) searchInput.value = "";
                    activeSearch = "";
                    activeExactDate = "";
                    activeExactDateLabel = "";
                    syncSearchClearBtn();
                    syncDayFilterPill();
                    setCategoryFilter("all");
                    loadPeriodOverview(activePeriod, activeStartDate, activeEndDate, {
                        useSkeleton: false
                    });
                    return;
                }
                const allBtn = periodSelector ? periodSelector.querySelector('.period-pill[data-period="all"]') : null;
                if (allBtn) allBtn.click();
            });
        }

        if (txDayFilterPill) {
            txDayFilterPill.addEventListener("click", function () {
                setDayFilter("", "");
            });
        }

        if (insightsGrid) {
            insightsGrid.addEventListener("click", function (event) {
                const card = event.target.closest("[data-insight-action]");
                if (!card) return;
                const action = card.getAttribute("data-insight-action") || "";

                if (action === "focus_trend") {
                    const trendEl = document.getElementById("categoryBreakdownSection") || breakdownSection;
                    if (trendEl) {
                        trendEl.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
                    }
                    return;
                }

                if (action === "focus_budgets") {
                    const budgetsEl = document.getElementById("budgetsSection");
                    if (budgetsEl) {
                        budgetsEl.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
                    }
                    return;
                }

                if (action === "focus_recurring") {
                    const recurringEl = document.getElementById("recurringSection");
                    if (recurringEl) {
                        recurringEl.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
                    }
                    return;
                }

                if (action === "filter_day") {
                    const iso = card.getAttribute("data-insight-date") || "";
                    if (iso) {
                        setDayFilter(iso, formatReadableIsoDate(iso));
                        if (txSection) {
                            txSection.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
                        }
                    }
                    return;
                }

                if (action === "switch_period") {
                    const targetPeriod = card.getAttribute("data-insight-period") || "";
                    const pill = periodSelector ? periodSelector.querySelector('.period-pill[data-period="' + targetPeriod + '"]') : null;
                    if (pill) pill.click();
                    return;
                }

                if (action === "filter_category") {
                    const catKey = card.getAttribute("data-insight-category-key") || "";
                    if (catKey) {
                        setCategoryFilter(activeCategory === catKey ? "all" : catKey);
                        if (txSection) {
                            txSection.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
                        }
                    }
                }
            });
        }

        periodPills.forEach(function (pill) {
            pill.addEventListener("click", function () {
                const period = pill.getAttribute("data-period") || "all";
                activeExactDate = "";
                activeExactDateLabel = "";
                syncDayFilterPill();
                periodPills.forEach(function (btn) {
                    const active = btn === pill;
                    btn.classList.toggle("is-active", active);
                    btn.setAttribute("aria-pressed", active ? "true" : "false");
                });
                positionPeriodIndicator(false);

                if (customRangeBox) {
                    const isCustom = period === "custom";
                    customRangeBox.hidden = !isCustom;
                    customRangeBox.classList.toggle("is-open", isCustom);
                }

                if (period === "custom") {
                    if (startInput && endInput && (startInput.value || endInput.value)) {
                        loadPeriodOverview("custom", startInput.value, endInput.value, { useSkeleton: true });
                    }
                    return;
                }

                loadPeriodOverview(period, "", "", { useSkeleton: true });
            });
        });

        if (applyCustomBtn) {
            applyCustomBtn.addEventListener("click", function () {
                activeExactDate = "";
                activeExactDateLabel = "";
                syncDayFilterPill();
                const startVal = startInput ? startInput.value : "";
                const endVal = endInput ? endInput.value : "";
                loadPeriodOverview("custom", startVal, endVal, { useSkeleton: true });
            });
        }

        /* -------------------------------------------------------------- */
        /* Wire Spending Card & Analytics Chart Callbacks                 */
        /* -------------------------------------------------------------- */

        if (window.SpendlySpendingCard) {
            if (typeof window.SpendlySpendingCard.setFilterHandler === "function") {
                window.SpendlySpendingCard.setFilterHandler(function (catKey) {
                    setCategoryFilter(activeCategory === catKey ? "all" : catKey);
                });
            }
            if (typeof window.SpendlySpendingCard.setHoverHandler === "function") {
                window.SpendlySpendingCard.setHoverHandler(function (catKey) {
                    if (window.SpendlyDashboardCharts && typeof window.SpendlyDashboardCharts.highlightCategory === "function") {
                        window.SpendlyDashboardCharts.highlightCategory(catKey);
                    }
                });
            }
        }

        if (window.SpendlyDashboardCharts) {
            if (typeof window.SpendlyDashboardCharts.setCategorySelectHandler === "function") {
                window.SpendlyDashboardCharts.setCategorySelectHandler(function (catKey) {
                    setCategoryFilter(activeCategory === catKey ? "all" : catKey);
                });
            }
            if (typeof window.SpendlyDashboardCharts.setDaySelectHandler === "function") {
                window.SpendlyDashboardCharts.setDaySelectHandler(function (isoDate, pt) {
                    setDayFilter(isoDate, pt ? pt.formatted_date : "");
                });
            }
        }

        /* -------------------------------------------------------------- */
        /* Command Palette Context Actions & Dock Scroll Sync             */
        /* -------------------------------------------------------------- */

        if (window.SpendlyCommandPalette && typeof window.SpendlyCommandPalette.registerActions === "function") {
            window.SpendlyCommandPalette.registerActions(function () {
                const actions = [
                    {
                        id: "action-add-expense",
                        group: "Quick Actions",
                        icon: "+",
                        title: "Add new expense",
                        subtitle: "Log an expense with category & quick amounts",
                        tag: "Action",
                        keywords: "add new create expense spend log",
                        perform: function () { openExpenseModal("create", null); },
                    },
                    {
                        id: "action-edit-profile",
                        group: "Quick Actions",
                        icon: "✎",
                        title: "Edit profile & photo",
                        subtitle: "Update your name, email, or avatar image",
                        tag: "Action",
                        keywords: "edit profile picture photo avatar account",
                        perform: function () {
                            const editBtn = document.getElementById("openEditProfileBtn");
                            if (editBtn) editBtn.click();
                        },
                    },
                    {
                        id: "action-search-tx",
                        group: "Quick Actions",
                        icon: "⌕",
                        title: "Search transactions",
                        subtitle: "Filter your history by merchant, category, or amount",
                        tag: "Focus",
                        keywords: "search find filter transactions",
                        perform: function () {
                            if (searchInput) {
                                searchInput.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "center" });
                                searchInput.focus();
                            }
                        },
                    },
                ];

                if (activeCategory !== "all" || activeSearch.trim() !== "" || activeExactDate !== "") {
                    actions.push({
                        id: "action-reset-filters",
                        group: "Quick Actions",
                        icon: "↺",
                        title: "Clear active filters",
                        subtitle: "Reset search, category, and date filters",
                        tag: "Filter",
                        keywords: "reset clear filter all",
                        perform: function () {
                            if (emptyResetBtn) {
                                emptyResetBtn.click();
                            } else {
                                activeExactDate = "";
                                activeExactDateLabel = "";
                                syncDayFilterPill();
                                setCategoryFilter("all");
                            }
                        },
                    });
                }

                if (periodSelector) {
                    periodSelector.querySelectorAll(".period-pill[data-period]").forEach(function (pill) {
                        const periodKey = pill.getAttribute("data-period");
                        const label = pill.textContent.trim();
                        if (!periodKey || periodKey === "custom") return;
                        actions.push({
                            id: "period-" + periodKey,
                            group: "Time Period",
                            icon: "◷",
                            title: "Switch period: " + label,
                            subtitle: activePeriod === periodKey ? "Currently active" : "Filter stats, card & charts",
                            tag: activePeriod === periodKey ? "Active" : "Period",
                            keywords: "period filter date range " + label,
                            perform: function () { pill.click(); },
                        });
                    });
                }

                return actions;
            });
        }

        function initDockScrollSync() {
            if (!window.SpendlyLiquidNav || typeof window.SpendlyLiquidNav.setVisualActiveId !== "function") {
                return;
            }
            const dockTargets = [
                { id: "analytics", el: document.getElementById("categoryBreakdownSection") },
                { id: "transactions", el: document.getElementById("recentTransactionsSection") },
                { id: "card", el: document.getElementById("spendingCardSection") },
                { id: "profile", el: document.getElementById("profileHeaderSection") },
            ].filter(function (entry) { return Boolean(entry.el); });

            if (!dockTargets.length) return;

            let dockSyncRaf = 0;
            function updateDockSection() {
                dockSyncRaf = 0;
                const probeY = window.scrollY + Math.min(260, window.innerHeight * 0.34);
                let activeDockId = "profile";
                for (let i = 0; i < dockTargets.length; i += 1) {
                    const entry = dockTargets[i];
                    const absTop = entry.el.getBoundingClientRect().top + window.scrollY;
                    if (absTop <= probeY) {
                        activeDockId = entry.id;
                        break;
                    }
                }
                window.SpendlyLiquidNav.setVisualActiveId(activeDockId);
            }

            window.addEventListener("scroll", function () {
                if (!dockSyncRaf) {
                    dockSyncRaf = window.requestAnimationFrame(updateDockSection);
                }
            }, { passive: true });
        }

        bindFilterAndCategoryListeners();
        bindRowListeners();
        syncSearchClearBtn();
        syncDayFilterPill();
        initDockScrollSync();

        if (txLimitToggleBtn) {
            txLimitToggleBtn.hidden = totalPeriodExpenseCount <= 5;
            if (!txLimitToggleBtn.hidden) {
                txLimitToggleBtn.textContent = "Show all (" + totalPeriodExpenseCount + ")";
            }
        }

        window.SpendlyDashboard = {
            refreshOverview: function () {
                return loadPeriodOverview(activePeriod, activeStartDate, activeEndDate, { useSkeleton: false });
            },
            openCreateModal: function (presetIsoDate) {
                openExpenseModal("create", presetIsoDate ? { iso_date: presetIsoDate } : null);
            },
        };

        document.addEventListener("spendly:expenses-changed", function () {
            loadPeriodOverview(activePeriod, activeStartDate, activeEndDate, { useSkeleton: false });
        });

        document.addEventListener("spendly:budgets-changed", function () {
            loadPeriodOverview(activePeriod, activeStartDate, activeEndDate, { useSkeleton: false });
        });

        window.addEventListener("pageshow", function (event) {
            if (event.persisted) {
                loadPeriodOverview(activePeriod, activeStartDate, activeEndDate, { useSkeleton: false });
            }
        });
    }

    if (document.getElementById("profileDashboard")) {
        initDashboardExperience();
    } else if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initDashboardExperience);
    } else {
        initDashboardExperience();
    }
})();
