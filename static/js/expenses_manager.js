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
        groceries: '<svg viewBox="0 0 24 24"><path d="M6 10h12l-1.5 9a2 2 0 0 1-2 1.7H9.5a2 2 0 0 1-2-1.7L6 10Z"/><path d="m9 10 3-6 3 6"/><path d="M4 10h16"/></svg>',
        "personal-care": '<svg viewBox="0 0 24 24"><path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3Z"/><path d="M5 19h14"/></svg>',
        other: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/></svg>'
    };

    const ACTION_SVGS = {
        edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
        delete: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>'
    };

    const CATEGORY_KEY_ALIASES = {
        "food": "food",
        "food & dining": "food",
        "food and dining": "food",
        "dining": "food",
        "transport": "transport",
        "transportation": "transport",
        "bills": "bills",
        "bills & utilities": "bills",
        "bills and utilities": "bills",
        "utilities": "bills",
        "health": "health",
        "healthcare": "health",
        "entertainment": "entertainment",
        "shopping": "shopping",
        "education": "education",
        "groceries": "groceries",
        "grocery": "groceries",
        "travel": "travel",
        "personal care": "personal-care",
        "personal-care": "personal-care",
        "personal": "personal-care",
        "other": "other"
    };

    const CATEGORY_SUGGESTION_RULES = [
        {
            category: "Food & Dining",
            rules: [
                { regex: /\b(?:dinner|lunch|breakfast|brunch|supper|cafe|coffee|latte|espresso|chai|tea|restaurant|dining|bistro|pizza|burger|biryani|sushi|pasta|zomato|swiggy|starbucks|mcdonald|kfc|dominos|bakery|dessert|ice\s*cream|snacks?|tiffin|canteen|mess|bar|pub)\b/gi, weight: 3 },
                { regex: /\b(?:food|meal|eat|drinks?|beverage)\b/gi, weight: 2 }
            ]
        },
        {
            category: "Transportation",
            rules: [
                { regex: /\b(?:uber|ola|rapido|lyft|cab|taxi|auto|rickshaw|metro|subway|commute|petrol|diesel|fuel|parking|toll|fastag|bus|local\s*train|scooter|bike)\b/gi, weight: 4 },
                { regex: /\b(?:ride|transit|transport|station)\b/gi, weight: 2 }
            ]
        },
        {
            category: "Groceries",
            rules: [
                { regex: /\b(?:grocer(?:y|ies)|supermarket|bigbasket|blinkit|zepto|instamart|dmart|vegetables?|fruits?|milk|dairy|bread|eggs?|rice|atta|pantry|kirana|market|produce)\b/gi, weight: 4 },
                { regex: /\b(?:fresh|household\s+staples)\b/gi, weight: 2 }
            ]
        },
        {
            category: "Shopping",
            rules: [
                { regex: /\b(?:nike|adidas|puma|zara|h&m|uniqlo|amazon|flipkart|myntra|ajio|shoes?|sneakers?|clothes?|clothing|apparel|shirt|jeans|jacket|dress|watch|bag|backpack|electronics|headphones|laptop|phone|furniture|decor|mall)\b/gi, weight: 3 },
                { regex: /\b(?:shop(?:ping)?|purchase|store|order|gift)\b/gi, weight: 2 }
            ]
        },
        {
            category: "Entertainment",
            rules: [
                { regex: /\b(?:netflix|spotify|prime\s*video|hotstar|disney|youtube|apple\s*music|cinema|movie|movies|theatre|imax|pvr|inox|concert|game|gaming|playstation|steam|bookmyshow|comedy|show|park)\b/gi, weight: 4 },
                { regex: /\b(?:entertainment|party|weekend|streaming|club)\b/gi, weight: 2 }
            ]
        },
        {
            category: "Education",
            rules: [
                { regex: /\b(?:tuition|udemy|coursera|edx|textbooks?|stationery|notebook|exam|coaching|library|workshop|seminar|degree|scholarship|school|university)\b/gi, weight: 3 },
                { regex: /\b(?:course|class|study|learn(?:ing)?|college|books?)\b/gi, weight: 1 }
            ]
        },
        {
            category: "Healthcare",
            rules: [
                { regex: /\b(?:pharmacy|medicine|medical|doctor|hospital|clinic|dental|dentist|checkup|lab\s*test|blood\s*test|vitamins?|health\s*care|healthcare|therapy|physio|prescription|1mg|pharmeasy|apollo|optician|glasses)\b/gi, weight: 4 },
                { regex: /\b(?:health|tablet|painkiller|vaccine)\b/gi, weight: 2 }
            ]
        },
        {
            category: "Bills & Utilities",
            rules: [
                { regex: /\b(?:electricity|power\s*bill|water\s*bill|broadband|wifi|wi-fi|internet|fiber|jio|airtel|vodafone|mobile\s*recharge|recharge|postpaid|prepaid|gas\s*bill|lpg|cylinder|rent|maintenance|insurance|emi|tax|utility|utilities)\b/gi, weight: 3 },
                { regex: /\b(?:bill|monthly|subscription|plan|plan\s*renewal)\b/gi, weight: 1 }
            ]
        },
        {
            category: "Travel",
            rules: [
                { regex: /\b(?:flight|airline|indigo|air\s*india|vistara|hotel|resort|airbnb|hostel|booking|luggage|visa|passport|vacation|holiday|trip|tour|makemytrip|goibibo|irctc|railway|intercity)\b/gi, weight: 4 },
                { regex: /\b(?:travel|airport|getaway|stay)\b/gi, weight: 2 }
            ]
        },
        {
            category: "Personal Care",
            rules: [
                { regex: /\b(?:haircut|salon|barber|spa|massage|skincare|facial|manicure|pedicure|grooming|shampoo|cosmetics|makeup|perfume|nykaa|gym|fitness|yoga|pilates|wellness)\b/gi, weight: 4 },
                { regex: /\b(?:personal\s*care|self\s*care|hygiene)\b/gi, weight: 2 }
            ]
        }
    ];

    function suggestCategoryFromText(title, description) {
        const combined = (String(title || "") + " " + String(description || "")).trim();
        if (!combined) return null;

        let bestCategory = null;
        let bestScore = 0;

        CATEGORY_SUGGESTION_RULES.forEach(function (entry) {
            let score = 0;
            entry.rules.forEach(function (rule) {
                rule.regex.lastIndex = 0;
                const matches = combined.match(rule.regex);
                if (matches && matches.length) {
                    score += rule.weight * matches.length;
                }
            });
            if (score > bestScore) {
                bestScore = score;
                bestCategory = entry.category;
            }
        });

        return bestScore > 0 ? bestCategory : null;
    }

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
        const dashboardSection = document.querySelector("[data-financial-app]") || document.getElementById("profileDashboard");
        const expenseModalRoot = document.getElementById("expenseFormModal");
        if (!dashboardSection && !expenseModalRoot) return;
        const defaultLimit = dashboardSection
            ? (parseInt(dashboardSection.getAttribute("data-default-limit") || "5", 10) || 5)
            : 5;

        /* -------------------------------------------------------------- */
        /* DOM References                                                 */
        /* -------------------------------------------------------------- */

        const breakdownSection = document.getElementById("categoryBreakdownSection");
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
        const sortMenu = document.getElementById("txSortMenu");
        const sortOptions = Array.from(document.querySelectorAll(".sort-option[data-sort]"));

        const pagePeriodDropdown = document.getElementById("mobilePeriodDropdown");
        const pagePeriodTrigger = document.getElementById("mobilePeriodTrigger");
        const pagePeriodLabel = document.getElementById("mobilePeriodLabel");
        const pagePeriodMenu = document.getElementById("mobilePeriodMenu");

        const txCategoryDropdown = document.getElementById("txCategoryDropdown");
        const txCategoryTrigger = document.getElementById("txCategoryTrigger");
        const txCategoryLabel = document.getElementById("txCategoryLabel");
        const txCategoryMenu = document.getElementById("txCategoryMenu");

        const analyticsCategoryDropdown = document.getElementById("analyticsCategoryDropdown");
        const analyticsCategoryTrigger = document.getElementById("analyticsCategoryTrigger");
        const analyticsCategoryLabel = document.getElementById("analyticsCategoryLabel");
        const analyticsCategoryMenu = document.getElementById("analyticsCategoryMenu");

        let pagePeriodController = null;
        let txCategoryController = null;
        let analyticsCategoryController = null;

        const periodSelector = document.getElementById("periodSelector");
        const periodActivePill = document.getElementById("periodActivePill");
        const periodPills = periodSelector ? Array.from(periodSelector.querySelectorAll(".period-pill[data-period]")) : [];
        const mobilePeriodDropdown = document.getElementById("mobileCardPeriodDropdown");
        const mobilePeriodTrigger = document.getElementById("mobileCardPeriodTrigger");
        const mobilePeriodLabel = document.getElementById("mobileCardPeriodLabel");
        const mobilePeriodMenu = document.getElementById("mobileCardPeriodMenu");
        const mobilePeriodOptions = mobilePeriodMenu
            ? Array.from(mobilePeriodMenu.querySelectorAll(".card-period-option[data-period]"))
            : [];
        const spendingCardShowcase = document.getElementById("spendingCardSection");
        const dynamicSpendingCard = document.getElementById("dynamicSpendingCard");
        const customRangeBox = document.getElementById("customPeriodForm");
        const startInput = document.getElementById("periodStartInput");
        const endInput = document.getElementById("periodEndInput");
        const applyCustomBtn = document.getElementById("applyCustomPeriodBtn");

        const statAvgExpense = document.getElementById("statAvgExpense");
        const statExpenseSummary = document.getElementById("statExpenseSummary");
        const statTotalSpentBento = document.getElementById("statTotalSpentBento");
        const statExpenseCountBento = document.getElementById("statExpenseCountBento");
        const weeklyActivityTotal = document.getElementById("weeklyActivityTotal");
        const weeklyActivityBars = document.getElementById("weeklyActivityBars");
        const dashCategoryCountText = document.getElementById("dashCategoryCountText");
        const statRemainingBudget = document.getElementById("statRemainingBudget");
        const statBudgetIndicator = document.getElementById("statBudgetIndicator");
        const statBudgetCaption = document.getElementById("statBudgetCaption");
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
        const detailTitle = document.getElementById("txDetailTitle");
        const detailDescRow = document.getElementById("txDetailDescRow");
        const detailDesc = document.getElementById("txDetailDesc");
        const detailCat = document.getElementById("txDetailCat");
        const detailDate = document.getElementById("txDetailDate");
        const detailPaymentRow = document.getElementById("txDetailPaymentRow");
        const detailPayment = document.getElementById("txDetailPayment");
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
        const expenseTitleLabel = document.getElementById("expenseTitleLabel");
        const expenseTitleInput = document.getElementById("expenseTitleInput");
        const expenseAmountInput = document.getElementById("expenseAmountInput");
        const expenseAmountSlider = document.getElementById("expenseAmountSlider");
        const expenseAmountSliderReadout = document.getElementById("expenseAmountSliderReadout");
        const expenseCategoryGroup = document.getElementById("expenseCategoryGroup");
        const expenseCategoryInput = document.getElementById("expenseCategoryInput");
        const expenseCategoryGrid = document.getElementById("expenseCategoryGrid");
        const expenseCategorySuggestChip = document.getElementById("expenseCategorySuggestChip");
        const expenseDateInput = document.getElementById("expenseDateInput");
        const expensePaymentMethodInput = document.getElementById("expensePaymentMethodInput");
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

        const openAddBtns = Array.from(new Set([
            document.getElementById("openAddExpenseBtn"),
            document.getElementById("txAddExpenseBtn"),
            document.getElementById("mobileFabAddExpense"),
            document.getElementById("desktopDockAddExpenseBtn"),
            emptyAddBtn,
            categoryEmptyAddBtn
        ].concat(Array.from(document.querySelectorAll("[data-open-add-expense='true']"))).filter(Boolean)));

        if (weeklyActivityBars) {
            weeklyActivityBars.querySelectorAll(".wallet-bar-fill[data-pct]").forEach(function (bar) {
                bar.style.height = bar.getAttribute("data-pct") + "%";
            });
        }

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
        let loadedServerCategory = "all";
        const categoryLabelMap = { all: "All Categories" };
        let lastExpenseCategory = "Food & Dining";
        let activeSort = "newest";
        let activeSearch = "";
        let activeExactDate = "";
        let activeExactDateLabel = "";
        let showAllTransactions = false;
        let activePeriod = dashboardSection ? (dashboardSection.getAttribute("data-active-period") || "all") : "all";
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
        let categoryOverriddenByUser = false;
        let isEditMode = false;
        let currentSuggestedCategory = null;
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
        const PERIOD_UI_LABELS = {
            "all": "All Time",
            "today": "Today",
            "yesterday": "Yesterday",
            "this-week": "This Week",
            "last-week": "Last Week",
            "this-month": "This Month",
            "last-month": "Last Month",
            "this-year": "This Year",
            "custom": "Custom Range"
        };

        /* -------------------------------------------------------------- */
        /* Sliding Liquid Glass Segmented Controls                        */
        /* -------------------------------------------------------------- */

        const sliderApi = window.SpendlyLiquidSlider || null;
        const periodSlider = (sliderApi && periodSelector)
            ? sliderApi.attach(periodSelector, {
                optionSelector: ".period-pill[data-period]",
                activeClass: "is-active",
                axis: "auto"
            })
            : null;
        const txCategorySlider = (sliderApi && txFilterBar)
            ? sliderApi.attach(txFilterBar, {
                optionSelector: ".tx-filter-chip[data-filter-category]",
                activeClass: "is-active",
                axis: "auto"
            })
            : null;

        function positionPeriodIndicator(immediate) {
            if (periodSlider) {
                periodSlider.sync(Boolean(immediate));
                return;
            }
            if (!periodSelector || !periodActivePill) return;
            if (window.matchMedia && window.matchMedia("(max-width: 600px)").matches) {
                periodActivePill.classList.remove("is-ready");
                periodSelector.classList.remove("has-sliding-pill");
                return;
            }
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

        if (!periodSlider && periodSelector && periodActivePill) {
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

        /* Period pills are wired alongside mobile selectors below. */

        /* -------------------------------------------------------------- */
        /* Skeleton Loading State                                         */
        /* -------------------------------------------------------------- */

        function setLoadingSkeleton(isLoading) {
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
            return tbody ? Array.from(tbody.querySelectorAll(".tx-row")) : [];
        }

        function formatDateGroupLabel(isoDate, displayDate) {
            if (!isoDate) return displayDate || "Earlier";
            if (isoDate === todayIso()) return "Today";
            if (isoDate === shiftIsoDate(-1)) return "Yesterday";
            return displayDate || formatReadableIsoDate(isoDate);
        }

        function getFilterChips() {
            return Array.from(document.querySelectorAll(".tx-filter-chip[data-filter-category]"));
        }

        function getCategoryItems() {
            return Array.from(document.querySelectorAll(".category-item[data-category-filter]"));
        }

        function collectCategoryOptionEntries(source) {
            const seen = {};
            const entries = [];
            const list = Array.isArray(source) ? source : [];
            list.forEach(function (entry) {
                if (!entry) return;
                const key = String(entry.key || entry.category_key || "other");
                const label = String(entry.category || "Other");
                if (seen[key]) return;
                seen[key] = true;
                entries.push({ key: key, label: label });
            });
            return entries;
        }

        function renderCategoryDropdownOptions(menu, entries, currentCategory) {
            if (!menu) return;
            const normalized = currentCategory || "all";
            const optionsHtml = [
                '<button type="button" class="sort-option' + (normalized === "all" ? " is-selected" : "") +
                    '" role="option" aria-selected="' + (normalized === "all" ? "true" : "false") +
                    '" data-filter-category="all">All Categories</button>'
            ];
            categoryLabelMap.all = "All Categories";
            (entries || []).forEach(function (entry) {
                categoryLabelMap[entry.key] = entry.label;
                const isSelected = normalized === entry.key;
                optionsHtml.push(
                    '<button type="button" class="sort-option' + (isSelected ? " is-selected" : "") +
                    '" role="option" aria-selected="' + (isSelected ? "true" : "false") +
                    '" data-filter-category="' + escapeHtml(entry.key) + '">' + escapeHtml(entry.label) + "</button>"
                );
            });
            menu.innerHTML = optionsHtml.join("");
        }

        function getCategoryDropdownConfigs() {
            return [
                { dropdown: txCategoryDropdown, trigger: txCategoryTrigger, label: txCategoryLabel, menu: txCategoryMenu },
                { dropdown: analyticsCategoryDropdown, trigger: analyticsCategoryTrigger, label: analyticsCategoryLabel, menu: analyticsCategoryMenu }
            ];
        }

        function setCategoryDropdownAvailability(dropdown, trigger, hasOptions) {
            if (!dropdown) return;
            const available = Boolean(hasOptions);
            dropdown.hidden = !available;
            if (!available) {
                const menu = dropdown.querySelector(".sort-menu");
                dropdown.classList.remove("is-open", "is-dropup");
                resetFilterMenuPlacement(dropdown, menu);
                if (trigger) trigger.setAttribute("aria-expanded", "false");
            }
        }

        function syncCategoryDropdownSelection() {
            getCategoryDropdownConfigs().forEach(function (config) {
                if (!config.dropdown || !config.menu) return;
                const options = Array.from(config.menu.querySelectorAll(".sort-option[data-filter-category]"));
                let selectedLabel = "All Categories";
                let foundSelected = false;
                options.forEach(function (option) {
                    const key = option.getAttribute("data-filter-category") || "all";
                    const isSelected = key === activeCategory;
                    option.classList.toggle("is-selected", isSelected);
                    option.setAttribute("aria-selected", isSelected ? "true" : "false");
                    const optionLabel = (option.textContent || "").trim();
                    if (optionLabel) {
                        categoryLabelMap[key] = optionLabel;
                    }
                    if (isSelected) {
                        foundSelected = true;
                        selectedLabel = optionLabel || categoryLabelMap[key] || "All Categories";
                    }
                });
                if (!foundSelected) {
                    selectedLabel = categoryLabelMap[activeCategory] || "All Categories";
                }
                if (config.label) {
                    config.label.textContent = selectedLabel;
                }
                if (config.trigger) {
                    config.trigger.setAttribute("aria-label", "Filter category: " + selectedLabel);
                }
            });
        }

        function parseAmount(row) {
            const raw = row.getAttribute("data-raw-amount") || row.getAttribute("data-amount") || "0";
            const num = parseFloat(raw.replace(/[^0-9.\-]/g, ""));
            return Number.isNaN(num) ? 0 : num;
        }

        function extractTxFromRow(row) {
            const titleAttr = row.getAttribute("data-title") || "";
            const descAttr = row.getAttribute("data-description") || "";
            return {
                id: parseInt(row.getAttribute("data-id") || "0", 10) || null,
                title: titleAttr || descAttr,
                date: row.getAttribute("data-date") || "",
                iso_date: row.getAttribute("data-iso-date") || "",
                description: descAttr,
                category: row.getAttribute("data-category") || "",
                category_key: row.getAttribute("data-category-key") || "other",
                amount: parseAmount(row),
                formatted_amount: row.getAttribute("data-amount") || "",
                payment_method: row.getAttribute("data-payment-method") || "",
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
                    emptyStateTitleEl.textContent = "No matching expenses";
                }
                if (emptyStateSubEl) {
                    if (activeExactDate) {
                        emptyStateSubEl.textContent = "No expenses matched on " + (activeExactDateLabel || formatReadableIsoDate(activeExactDate)) + ".";
                    } else if (activeSearch.trim()) {
                        emptyStateSubEl.textContent = 'Nothing matched "' + activeSearch.trim() + '" in this view.';
                    } else {
                        emptyStateSubEl.textContent = "No recent expenses match the selected category.";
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

            const isMinimalList = Boolean(txTableWrap && txTableWrap.getAttribute("data-minimal-list") === "true");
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

            const visibleRows = [];
            const hiddenRows = [];

            sorted.forEach(function (row) {
                const rowCat = row.getAttribute("data-category-key") || "";
                const rowTitle = (row.getAttribute("data-title") || "").toLowerCase();
                const rowDesc = (row.getAttribute("data-description") || "").toLowerCase();
                const rowCatLabel = (row.getAttribute("data-category") || "").toLowerCase();
                const rowPayment = (row.getAttribute("data-payment-method") || "").toLowerCase();
                const rowAmount = (row.getAttribute("data-amount") || "").toLowerCase();

                const matchesCat = activeCategory === "all" || rowCat === activeCategory;
                const matchesSearch = !query ||
                    rowTitle.indexOf(query) !== -1 ||
                    rowDesc.indexOf(query) !== -1 ||
                    rowCatLabel.indexOf(query) !== -1 ||
                    rowPayment.indexOf(query) !== -1 ||
                    rowAmount.indexOf(query) !== -1;

                row.classList.remove("tx-row-enter", "tx-row-exit");
                if (matchesCat && matchesSearch) {
                    row.classList.remove("is-hidden-row");
                    if (!prefersReducedMotion()) {
                        void row.offsetWidth;
                        row.classList.add("tx-row-enter");
                    }
                    visibleRows.push(row);
                } else {
                    row.classList.add("is-hidden-row");
                    hiddenRows.push(row);
                }
            });

            tbody.innerHTML = "";
            if (visibleRows.length > 0) {
                if (isMinimalList || activeSort !== "newest") {
                    const surface = document.createElement("div");
                    surface.className = "tx-group-surface";
                    visibleRows.forEach(function (row) { surface.appendChild(row); });
                    tbody.appendChild(surface);
                } else {
                    let currentGroupDate = null;
                    let currentSurface = null;
                    visibleRows.forEach(function (row) {
                        const isoDate = row.getAttribute("data-iso-date") || "";
                        const displayDate = row.getAttribute("data-date") || "";
                        if (isoDate !== currentGroupDate || !currentSurface) {
                            currentGroupDate = isoDate;
                            const group = document.createElement("div");
                            group.className = "tx-date-group";
                            group.setAttribute("data-group-date", isoDate);

                            const sep = document.createElement("div");
                            sep.className = "tx-date-separator";
                            const sepLabel = document.createElement("span");
                            sepLabel.className = "tx-date-separator-label";
                            sepLabel.textContent = formatDateGroupLabel(isoDate, displayDate);
                            sep.appendChild(sepLabel);

                            currentSurface = document.createElement("div");
                            currentSurface.className = "tx-group-surface";

                            group.appendChild(sep);
                            group.appendChild(currentSurface);
                            tbody.appendChild(group);
                        }
                        currentSurface.appendChild(row);
                    });
                }
            }

            if (hiddenRows.length > 0) {
                const hiddenPool = document.createElement("div");
                hiddenPool.className = "tx-hidden-pool";
                hiddenPool.hidden = true;
                hiddenRows.forEach(function (row) { hiddenPool.appendChild(row); });
                tbody.appendChild(hiddenPool);
            }

            const visibleCount = visibleRows.length;

            if (txTableWrap) {
                txTableWrap.hidden = visibleCount === 0;
            }

            if (visibleCountEl) {
                visibleCountEl.textContent = query
                    ? visibleCount + " matching"
                    : visibleCount + " shown";
            }

            if (txLimitToggleBtn) {
                const shouldShowToggle = !query && !activeExactDate && totalPeriodExpenseCount > defaultLimit;
                txLimitToggleBtn.hidden = !shouldShowToggle;
                txLimitToggleBtn.textContent = showAllTransactions
                    ? ("Show recent " + defaultLimit)
                    : ("Show all (" + totalPeriodExpenseCount + ")");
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

        function syncCategoryFilterUI() {
            getFilterChips().forEach(function (chip) {
                const isMatch = chip.getAttribute("data-filter-category") === activeCategory;
                chip.classList.toggle("is-active", isMatch);
                chip.setAttribute("aria-pressed", isMatch ? "true" : "false");
            });

            getCategoryItems().forEach(function (item) {
                const isMatch = item.getAttribute("data-category-filter") === activeCategory;
                item.classList.toggle("is-active", isMatch);
            });

            syncCategoryDropdownSelection();

            if (window.SpendlySpendingCard && typeof window.SpendlySpendingCard.syncActiveFilter === "function") {
                window.SpendlySpendingCard.syncActiveFilter(activeCategory);
            }
            if (window.SpendlyDashboardCharts && typeof window.SpendlyDashboardCharts.setActiveCategory === "function") {
                window.SpendlyDashboardCharts.setActiveCategory(activeCategory);
            }
            if (txCategorySlider && typeof txCategorySlider.sync === "function") {
                txCategorySlider.sync(false);
            }

            applyFilterAndSort();
        }

        function setCategoryFilter(categoryKey, options) {
            const opts = options || {};
            activeCategory = categoryKey || "all";
            syncCategoryFilterUI();

            if (opts.skipFetch) return;
            const currentRowCount = getRows().length;
            const needsServerCategoryFetch =
                loadedServerCategory !== "all" ||
                (activeCategory !== "all" && totalPeriodExpenseCount > currentRowCount);
            if (needsServerCategoryFetch) {
                loadPeriodOverview(activePeriod, activeStartDate, activeEndDate, {
                    useSkeleton: false,
                    activeCategory: activeCategory
                });
            }
        }

        function bindFilterAndCategoryListeners() {
            getFilterChips().forEach(function (chip) {
                if (chip.getAttribute("data-filter-bound") === "1") return;
                chip.setAttribute("data-filter-bound", "1");
                chip.addEventListener("click", function () {
                    setCategoryFilter(chip.getAttribute("data-filter-category") || "all");
                });
            });

            getCategoryItems().forEach(function (item) {
                if (item.getAttribute("data-filter-bound") === "1") return;
                item.setAttribute("data-filter-bound", "1");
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
                if (seg.getAttribute("data-filter-bound") === "1") return;
                seg.setAttribute("data-filter-bound", "1");
                seg.addEventListener("click", function () {
                    const cat = seg.getAttribute("data-category-filter") || "all";
                    setCategoryFilter(activeCategory === cat ? "all" : cat);
                });
            });
        }

        /* -------------------------------------------------------------- */
        /* Sort Dropdown with Keyboard Navigation                         */
        /* -------------------------------------------------------------- */

        const MOBILE_FILTER_MQ = "(max-width: 600px)";

        function setDropdownAncestorState(dropdown, isOpen) {
            if (!dropdown || typeof dropdown.closest !== "function") return;
            const toolbar = dropdown.closest(".period-toolbar");
            if (toolbar && toolbar.classList) {
                toolbar.classList.toggle("has-dropdown-open", Boolean(isOpen));
            }
            const card = dropdown.closest(".profile-card");
            if (card && card.classList) {
                card.classList.toggle("has-dropdown-open", Boolean(isOpen));
            }
        }

        function resetFilterMenuPlacement(dropdown, menu) {
            if (dropdown) dropdown.classList.remove("is-dropup");
            setDropdownAncestorState(dropdown, false);
            if (menu && menu.style && typeof menu.style.removeProperty === "function") {
                menu.style.removeProperty("max-height");
                menu.style.removeProperty("left");
                menu.style.removeProperty("right");
            }
        }

        function updateFilterMenuPlacement(dropdown, trigger, menu) {
            if (!dropdown || !trigger || !menu) return;
            setDropdownAncestorState(dropdown, true);
            if (typeof trigger.getBoundingClientRect !== "function" || typeof menu.getBoundingClientRect !== "function") {
                return;
            }
            if (menu.style && typeof menu.style.removeProperty === "function") {
                menu.style.removeProperty("max-height");
                menu.style.removeProperty("left");
                menu.style.removeProperty("right");
            }
            const triggerRect = trigger.getBoundingClientRect();
            const menuRect = menu.getBoundingClientRect();
            const menuHeight = Math.max(
                Number(menu.scrollHeight) || 0,
                Number(menu.offsetHeight) || 0,
                Number(menuRect.height) || 0
            );
            const viewportHeight = window.innerHeight || (document.documentElement && document.documentElement.clientHeight) || 0;
            const viewportWidth = window.innerWidth || (document.documentElement && document.documentElement.clientWidth) || 0;
            const isMobile = typeof window.matchMedia === "function" && window.matchMedia(MOBILE_FILTER_MQ).matches;
            const gap = 8;
            const edgeMargin = 12;

            if (viewportHeight > 0 && menuHeight > 0) {
                const topClearance = 64 + gap;
                const dockClearance = (isMobile ? 96 : 88) + gap;
                const spaceBelow = viewportHeight - triggerRect.bottom - dockClearance;
                const spaceAbove = triggerRect.top - topClearance;
                const shouldOpenUp = spaceBelow < menuHeight + gap && spaceAbove > spaceBelow;
                dropdown.classList.toggle("is-dropup", shouldOpenUp);
                if (menu.style && typeof menu.style.setProperty === "function") {
                    if (shouldOpenUp) {
                        menu.style.setProperty("max-height", Math.max(140, Math.floor(spaceAbove)) + "px");
                    } else if (menuHeight + gap > spaceBelow) {
                        menu.style.setProperty("max-height", Math.max(140, Math.floor(spaceBelow)) + "px");
                    } else {
                        menu.style.removeProperty("max-height");
                    }
                }
            }

            if (
                viewportWidth > 0 &&
                menuRect.width > 0 &&
                typeof menuRect.left === "number" &&
                menu.style &&
                typeof menu.style.setProperty === "function"
            ) {
                const maxLeft = Math.max(edgeMargin, viewportWidth - edgeMargin - menuRect.width);
                const clampedLeft = Math.max(edgeMargin, Math.min(menuRect.left, maxLeft));
                if (Math.abs(clampedLeft - menuRect.left) > 0.5) {
                    const containerRect = typeof dropdown.getBoundingClientRect === "function"
                        ? dropdown.getBoundingClientRect()
                        : triggerRect;
                    const baseLeft = typeof containerRect.left === "number" ? containerRect.left : triggerRect.left;
                    menu.style.setProperty("right", "auto");
                    menu.style.setProperty("left", Math.round(clampedLeft - baseLeft) + "px");
                }
            }
        }

        function setDropdownOpen(isOpen) {
            if (!sortDropdown || !sortTrigger) return;
            const nextOpen = Boolean(isOpen);
            sortDropdown.classList.toggle("is-open", nextOpen);
            sortTrigger.setAttribute("aria-expanded", nextOpen ? "true" : "false");
            if (nextOpen) {
                updateFilterMenuPlacement(sortDropdown, sortTrigger, sortMenu);
            } else {
                resetFilterMenuPlacement(sortDropdown, sortMenu);
            }
        }

        function closeOtherFilterDropdowns(activeName) {
            if (activeName !== "sort") {
                setDropdownOpen(false);
            }
            if (activeName !== "pagePeriod" && pagePeriodController) {
                pagePeriodController.close();
            }
            if (activeName !== "txCategory" && txCategoryController) {
                txCategoryController.close();
            }
            if (activeName !== "analyticsCategory" && analyticsCategoryController) {
                analyticsCategoryController.close();
            }
            if (activeName !== "mobileCardPeriod") {
                setMobilePeriodDropdownOpen(false);
            }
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
            if (sortMenu) {
                sortMenu.addEventListener("pointerdown", function (event) {
                    event.stopPropagation();
                });
                sortMenu.addEventListener("click", function (event) {
                    event.stopPropagation();
                });
            }

            sortTrigger.addEventListener("click", function (event) {
                event.stopPropagation();
                const willOpen = !sortDropdown.classList.contains("is-open");
                if (willOpen) closeOtherFilterDropdowns("sort");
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
                    closeOtherFilterDropdowns("sort");
                    setDropdownOpen(true);
                    const targetOpt = event.key === "ArrowUp" ? sortOptions[sortOptions.length - 1] : sortOptions[0];
                    if (targetOpt) targetOpt.focus();
                } else if (event.key === "Escape" && sortDropdown.classList.contains("is-open")) {
                    event.preventDefault();
                    setDropdownOpen(false);
                }
            });

            sortOptions.forEach(function (option, idx) {
                option.addEventListener("click", function (event) {
                    event.stopPropagation();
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

            document.addEventListener("pointerdown", function (event) {
                if (sortDropdown.classList.contains("is-open") && !sortDropdown.contains(event.target)) {
                    setDropdownOpen(false);
                }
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

            const repositionSortMenu = function () {
                if (sortDropdown.classList.contains("is-open")) {
                    updateFilterMenuPlacement(sortDropdown, sortTrigger, sortMenu);
                }
            };
            window.addEventListener("resize", repositionSortMenu);
            window.addEventListener("scroll", repositionSortMenu, { passive: true });
        }

        /* -------------------------------------------------------------- */
        /* Mobile Compact Filter Dropdowns                                */
        /* -------------------------------------------------------------- */

        function createFilterDropdown(options) {
            const config = options || {};
            const dropdown = config.dropdown;
            const trigger = config.trigger;
            const menu = config.menu;
            const optionSelector = config.optionSelector || ".sort-option";
            const optionAttribute = config.optionAttribute || "data-value";
            if (!dropdown || !trigger || !menu) return null;

            function getOptions() {
                return Array.from(menu.querySelectorAll(optionSelector));
            }

            function findOption(target) {
                let current = target;
                while (current && current !== menu) {
                    if (current.getAttribute && current.getAttribute(optionAttribute) !== null) {
                        return current;
                    }
                    if (typeof current.closest === "function") {
                        const match = current.closest(optionSelector);
                        if (match && menu.contains(match)) return match;
                    }
                    current = current.parentNode;
                }
                return null;
            }

            function setOpen(isOpen) {
                const nextOpen = Boolean(isOpen);
                dropdown.classList.toggle("is-open", nextOpen);
                trigger.setAttribute("aria-expanded", nextOpen ? "true" : "false");
                if (nextOpen) {
                    updateFilterMenuPlacement(dropdown, trigger, menu);
                } else {
                    resetFilterMenuPlacement(dropdown, menu);
                }
            }

            function focusOption(option) {
                if (!option) return;
                try {
                    option.focus({ preventScroll: true });
                } catch (_err) {
                    option.focus();
                }
            }

            trigger.addEventListener("click", function (event) {
                event.stopPropagation();
                const willOpen = !dropdown.classList.contains("is-open");
                if (willOpen && typeof config.beforeOpen === "function") {
                    config.beforeOpen();
                }
                setOpen(willOpen);
                if (willOpen) {
                    const options = getOptions();
                    const selected = options.find(function (opt) {
                        return opt.classList.contains("is-selected");
                    }) || options[0];
                    if (selected) {
                        window.requestAnimationFrame(function () { focusOption(selected); });
                    }
                }
            });

            trigger.addEventListener("keydown", function (event) {
                if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
                event.preventDefault();
                if (typeof config.beforeOpen === "function") {
                    config.beforeOpen();
                }
                setOpen(true);
                const options = getOptions();
                const target = event.key === "ArrowUp" ? options[options.length - 1] : options[0];
                focusOption(target);
            });

            menu.addEventListener("pointerdown", function (event) {
                event.stopPropagation();
            });

            menu.addEventListener("click", function (event) {
                event.stopPropagation();
                const option = findOption(event.target);
                if (!option) return;
                setOpen(false);
                if (typeof config.onSelect === "function") {
                    config.onSelect(option);
                }
                trigger.focus();
            });

            menu.addEventListener("keydown", function (event) {
                const option = findOption(event.target);
                if (!option) return;
                const options = getOptions();
                const idx = options.indexOf(option);
                if (event.key === "ArrowDown") {
                    event.preventDefault();
                    focusOption(options[(idx + 1) % options.length]);
                } else if (event.key === "ArrowUp") {
                    event.preventDefault();
                    focusOption(options[(idx - 1 + options.length) % options.length]);
                } else if (event.key === "Home") {
                    event.preventDefault();
                    focusOption(options[0]);
                } else if (event.key === "End") {
                    event.preventDefault();
                    focusOption(options[options.length - 1]);
                } else if (event.key === "Escape") {
                    event.preventDefault();
                    setOpen(false);
                    trigger.focus();
                }
            });

            function closeFromOutside(event) {
                if (dropdown.classList.contains("is-open") && !dropdown.contains(event.target)) {
                    setOpen(false);
                }
            }

            document.addEventListener("pointerdown", closeFromOutside);
            document.addEventListener("click", closeFromOutside);
            document.addEventListener("keydown", function (event) {
                if (event.key === "Escape" && dropdown.classList.contains("is-open")) {
                    setOpen(false);
                    trigger.focus();
                }
            });

            if (window.matchMedia) {
                const desktopMq = window.matchMedia("(min-width: 601px)");
                const closeOnDesktop = function (event) {
                    if (event && event.matches) {
                        setOpen(false);
                    }
                };
                if (typeof desktopMq.addEventListener === "function") {
                    desktopMq.addEventListener("change", closeOnDesktop);
                } else if (typeof desktopMq.addListener === "function") {
                    desktopMq.addListener(closeOnDesktop);
                }
            }

            const repositionMenu = function () {
                if (dropdown.classList.contains("is-open")) {
                    updateFilterMenuPlacement(dropdown, trigger, menu);
                }
            };
            window.addEventListener("resize", repositionMenu);
            window.addEventListener("scroll", repositionMenu, { passive: true });

            return {
                open: function () { setOpen(true); },
                close: function () { setOpen(false); },
                toggle: function () { setOpen(!dropdown.classList.contains("is-open")); }
            };
        }

        pagePeriodController = createFilterDropdown({
            dropdown: pagePeriodDropdown,
            trigger: pagePeriodTrigger,
            menu: pagePeriodMenu,
            optionSelector: ".sort-option[data-period]",
            optionAttribute: "data-period",
            beforeOpen: function () { closeOtherFilterDropdowns("pagePeriod"); },
            onSelect: function (option) {
                selectPeriod(option.getAttribute("data-period") || "all");
            }
        });

        txCategoryController = createFilterDropdown({
            dropdown: txCategoryDropdown,
            trigger: txCategoryTrigger,
            menu: txCategoryMenu,
            optionSelector: ".sort-option[data-filter-category]",
            optionAttribute: "data-filter-category",
            beforeOpen: function () { closeOtherFilterDropdowns("txCategory"); },
            onSelect: function (option) {
                setCategoryFilter(option.getAttribute("data-filter-category") || "all");
            }
        });

        analyticsCategoryController = createFilterDropdown({
            dropdown: analyticsCategoryDropdown,
            trigger: analyticsCategoryTrigger,
            menu: analyticsCategoryMenu,
            optionSelector: ".sort-option[data-filter-category]",
            optionAttribute: "data-filter-category",
            beforeOpen: function () { closeOtherFilterDropdowns("analyticsCategory"); },
            onSelect: function (option) {
                setCategoryFilter(option.getAttribute("data-filter-category") || "all");
            }
        });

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

            const titleText = activeDetailTx.title || activeDetailTx.description || activeDetailTx.category;
            const noteText = activeDetailTx.description || "";
            const hasDistinctNote = Boolean(noteText && noteText.toLowerCase() !== titleText.toLowerCase());

            if (detailAmount) detailAmount.textContent = activeDetailTx.formatted_amount;
            if (detailTitle) detailTitle.textContent = titleText;
            if (detailDesc) detailDesc.textContent = hasDistinctNote ? noteText : "—";
            if (detailDescRow) detailDescRow.hidden = !hasDistinctNote;
            if (detailDate) detailDate.textContent = activeDetailTx.date;
            if (detailCat) {
                detailCat.textContent = activeDetailTx.category;
                detailCat.className = "category-badge category-" + activeDetailTx.category_key;
            }
            if (detailPaymentRow && detailPayment) {
                const pm = activeDetailTx.payment_method || "";
                detailPayment.textContent = pm;
                detailPaymentRow.hidden = !pm;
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

                    const row = tbody ? tbody.querySelector('.tx-row[data-id="' + tx.id + '"]') : null;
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
                    const deletedName = tx.title || tx.description || "Expense";
                    notify("success", "Deleted " + deletedName + " (" + tx.formatted_amount + ")", {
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
                    title: snap.title || "",
                    amount: snap.amount,
                    category: snap.category,
                    date: snap.iso_date,
                    description: snap.description || "",
                    payment_method: snap.payment_method || ""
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
                        (restored.title || restored.description || snap.title || snap.description) + " · " + (restored.formatted_amount || snap.formatted_amount),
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
                    const labelName = activeDetailTx.title || activeDetailTx.description || "Expense";
                    deleteConfirmText.textContent = "Delete " + activeDetailTx.formatted_amount + " (" + labelName + ")?";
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
            if (expenseTitleInput) expenseTitleInput.classList.remove("is-invalid");
            if (expenseAmountInput) expenseAmountInput.classList.remove("is-invalid");
            if (expenseDateInput) expenseDateInput.classList.remove("is-invalid");
            if (!expenseFormError) return;
            expenseFormError.textContent = "";
            expenseFormError.hidden = true;
        }

        function setCategorySuggestChip(mode, categoryName) {
            if (!expenseCategorySuggestChip) return;
            if (!categoryName || !mode) {
                expenseCategorySuggestChip.hidden = true;
                expenseCategorySuggestChip.textContent = "";
                expenseCategorySuggestChip.classList.remove("is-auto");
                expenseCategorySuggestChip.removeAttribute("data-suggested-category");
                return;
            }
            expenseCategorySuggestChip.setAttribute("data-suggested-category", categoryName);
            expenseCategorySuggestChip.hidden = false;
            if (mode === "auto") {
                expenseCategorySuggestChip.classList.add("is-auto");
                expenseCategorySuggestChip.textContent = "Auto-suggested: " + categoryName;
            } else {
                expenseCategorySuggestChip.classList.remove("is-auto");
                expenseCategorySuggestChip.textContent = "Suggested: " + categoryName + " · Apply";
            }
        }

        function selectExpenseCategoryPill(categoryName, options) {
            const opts = options || {};
            const pills = expenseCategoryGrid
                ? Array.from(expenseCategoryGrid.querySelectorAll(".expense-cat-pill[data-category-value]"))
                : [];
            const rawCat = String(categoryName || "").trim();
            const targetKey = normalizeCategoryKey(rawCat);
            let matched = false;

            pills.forEach(function (pill) {
                const val = pill.getAttribute("data-category-value") || "";
                const pillKey = normalizeCategoryKey(val);
                const isMatch = val.toLowerCase() === rawCat.toLowerCase() || (rawCat && pillKey === targetKey);
                pill.classList.remove("is-suggested");
                if (isMatch && !matched) {
                    matched = true;
                    pill.classList.add("is-selected");
                    if (opts.isAuto) pill.classList.add("is-suggested");
                    pill.setAttribute("aria-checked", "true");
                    if (expenseCategoryInput) {
                        expenseCategoryInput.value = val;
                    }
                } else {
                    pill.classList.remove("is-selected");
                    pill.setAttribute("aria-checked", "false");
                }
            });

            if (!matched) {
                if (opts.preserveCustom && rawCat) {
                    if (expenseCategoryInput) {
                        expenseCategoryInput.value = rawCat;
                    }
                } else if (pills.length) {
                    pills[0].classList.add("is-selected");
                    pills[0].setAttribute("aria-checked", "true");
                    if (expenseCategoryInput) {
                        expenseCategoryInput.value = pills[0].getAttribute("data-category-value") || "Food & Dining";
                    }
                }
            }
        }

        function syncCategorySuggestion() {
            const titleVal = expenseTitleInput ? expenseTitleInput.value : "";
            const descVal = expenseDescInput ? expenseDescInput.value : "";
            const suggested = suggestCategoryFromText(titleVal, descVal);
            currentSuggestedCategory = suggested;

            if (!suggested) {
                setCategorySuggestChip(null, null);
                if (expenseCategoryGrid) {
                    expenseCategoryGrid.querySelectorAll(".expense-cat-pill.is-suggested").forEach(function (p) {
                        p.classList.remove("is-suggested");
                    });
                }
                return;
            }

            if (!isEditMode && !categoryOverriddenByUser) {
                selectExpenseCategoryPill(suggested, { isAuto: true });
                setCategorySuggestChip("auto", suggested);
                return;
            }

            const currentVal = expenseCategoryInput ? expenseCategoryInput.value : "";
            if (normalizeCategoryKey(suggested) !== normalizeCategoryKey(currentVal)) {
                setCategorySuggestChip("offer", suggested);
            } else {
                setCategorySuggestChip(null, null);
            }
        }

        function syncDescCounter() {
            if (!expenseDescInput || !expenseDescCounter) return;
            const len = expenseDescInput.value.length;
            expenseDescCounter.textContent = len + " / 160";
            expenseDescCounter.classList.toggle("is-near-limit", len >= 135);
        }

        function resolveIsoDateForModal(txData) {
            if (!txData) return todayIso();
            if (txData.iso_date && /^\d{4}-\d{2}-\d{2}$/.test(txData.iso_date)) {
                return txData.iso_date;
            }
            if (txData.date && /^\d{4}-\d{2}-\d{2}$/.test(txData.date)) {
                return txData.date;
            }
            return todayIso();
        }

        function selectPaymentMethodOption(value) {
            if (!expensePaymentMethodInput) return;
            const raw = String(value || "").trim();
            if (!raw) {
                expensePaymentMethodInput.value = "";
                return;
            }
            const opts = Array.from(expensePaymentMethodInput.options || []);
            const match = opts.find(function (o) {
                return o.value.toLowerCase() === raw.toLowerCase();
            });
            expensePaymentMethodInput.value = match ? match.value : "";
        }

        function openExpenseModal(mode, txData) {
            if (!expenseController || !expenseForm) return;
            clearExpenseFormError();
            resetPendingReceiptState();

            const isEdit = mode === "edit" && txData && txData.id;
            isEditMode = Boolean(isEdit);
            categoryOverriddenByUser = Boolean(isEdit);
            currentSuggestedCategory = null;
            setCategorySuggestChip(null, null);

            editingExpenseId = isEdit ? txData.id : null;
            editingExpenseHadReceipt = Boolean(isEdit && txData.has_receipt && txData.receipt_url);

            if (expenseTitleInput) {
                expenseTitleInput.value = isEdit ? (txData.title || txData.description || "") : "";
            }
            if (expenseAmountInput) {
                expenseAmountInput.value = isEdit ? String(txData.amount || "") : "";
            }
            syncExpenseAmountSliderFromInput();
            if (expenseDateInput) {
                expenseDateInput.value = resolveIsoDateForModal(txData);
            }
            selectPaymentMethodOption(isEdit ? txData.payment_method : "");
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

            if (isEdit && txData.category) {
                lastExpenseCategory = txData.category;
            } else if (!isEdit) {
                lastExpenseCategory = "Food & Dining";
            }

            if (expenseCategoryGroup) {
                expenseCategoryGroup.hidden = false;
            }
            if (expenseTitleLabel) {
                expenseTitleLabel.textContent = "Expense Title";
            }
            if (expenseTitleInput) {
                expenseTitleInput.placeholder = "e.g. Dinner with Friends, Uber to College";
            }
            if (expenseModalTitle) {
                expenseModalTitle.textContent = isEditMode ? "Edit Expense" : "Add Expense";
            }
            if (expenseSubmitLabel) {
                expenseSubmitLabel.textContent = isEditMode ? "Save Changes" : "Add Expense";
            }

            selectExpenseCategoryPill(isEdit ? txData.category : "Food & Dining", {
                preserveCustom: Boolean(isEdit)
            });
            if (isEdit) {
                syncCategorySuggestion();
            }
            expenseController.open();
            if (window.SpendlyLiquidRangeSlider && typeof window.SpendlyLiquidRangeSlider.syncAll === "function") {
                window.SpendlyLiquidRangeSlider.syncAll();
            }

            window.requestAnimationFrame(function () {
                if (expenseTitleInput) {
                    expenseTitleInput.focus();
                    if (isEdit) expenseTitleInput.select();
                } else if (expenseAmountInput) {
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
                openExpenseModal("create");
            });
        });

        if (expenseCategoryGrid) {
            expenseCategoryGrid.querySelectorAll(".expense-cat-pill[data-category-value]").forEach(function (pill) {
                pill.addEventListener("click", function () {
                    categoryOverriddenByUser = true;
                    const chosenCat = pill.getAttribute("data-category-value");
                    if (chosenCat) lastExpenseCategory = chosenCat;
                    selectExpenseCategoryPill(chosenCat, { isAuto: false });
                    if (currentSuggestedCategory && normalizeCategoryKey(currentSuggestedCategory) !== normalizeCategoryKey(pill.getAttribute("data-category-value"))) {
                        setCategorySuggestChip("offer", currentSuggestedCategory);
                    } else {
                        setCategorySuggestChip(null, null);
                    }
                });
            });
        }

        if (expenseCategorySuggestChip) {
            expenseCategorySuggestChip.addEventListener("click", function () {
                const suggested = expenseCategorySuggestChip.getAttribute("data-suggested-category");
                if (!suggested || expenseCategorySuggestChip.classList.contains("is-auto")) return;
                categoryOverriddenByUser = true;
                selectExpenseCategoryPill(suggested, { isAuto: false });
                setCategorySuggestChip(null, null);
            });
        }

        function syncExpenseAmountSliderFromInput() {
            if (!expenseAmountSlider) return;
            const raw = parseFloat(expenseAmountInput && expenseAmountInput.value ? expenseAmountInput.value : "0");
            const clean = Number.isFinite(raw) && raw > 0 ? raw : 0;
            const sliderVal = Math.min(10000, Math.max(0, clean));
            expenseAmountSlider.value = String(sliderVal);
            if (expenseAmountSliderReadout) {
                expenseAmountSliderReadout.textContent = "₹" + Math.round(clean).toLocaleString("en-IN");
            }
            try {
                expenseAmountSlider.dispatchEvent(new Event("spendly:range-sync"));
            } catch (_err) {
                /* Optional in restricted environments */
            }
        }

        if (expenseAmountSlider && expenseAmountInput) {
            expenseAmountSlider.addEventListener("input", function () {
                const val = parseFloat(expenseAmountSlider.value || "0") || 0;
                expenseAmountInput.value = val > 0 ? String(val) : "";
                expenseAmountInput.classList.remove("is-invalid");
                clearExpenseFormError();
                if (expenseAmountSliderReadout) {
                    expenseAmountSliderReadout.textContent = "₹" + Math.round(val).toLocaleString("en-IN");
                }
            });
            expenseAmountInput.addEventListener("input", syncExpenseAmountSliderFromInput);
            syncExpenseAmountSliderFromInput();
        }

        document.querySelectorAll(".amount-preset-chip[data-amount-add]").forEach(function (chip) {
            chip.addEventListener("click", function () {
                if (!expenseAmountInput) return;
                const delta = parseFloat(chip.getAttribute("data-amount-add") || "0");
                const current = parseFloat(expenseAmountInput.value || "0") || 0;
                const next = Math.max(0, current + delta);
                expenseAmountInput.value = Number.isInteger(next) ? String(next) : next.toFixed(2);
                syncExpenseAmountSliderFromInput();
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

        [expenseTitleInput, expenseAmountInput, expenseDateInput].forEach(function (fieldEl) {
            if (!fieldEl) return;
            fieldEl.addEventListener("input", function () {
                fieldEl.classList.remove("is-invalid");
                clearExpenseFormError();
            });
        });

        if (expenseTitleInput) {
            expenseTitleInput.addEventListener("input", syncCategorySuggestion);
        }

        if (expenseDescInput) {
            expenseDescInput.addEventListener("input", function () {
                syncDescCounter();
                syncCategorySuggestion();
            });
        }

        if (expenseForm) {
            expenseForm.addEventListener("submit", function (event) {
                event.preventDefault();
                if (savingExpense) return;
                clearExpenseFormError();

                const title = expenseTitleInput ? expenseTitleInput.value.trim() : "";
                const rawAmount = parseFloat(expenseAmountInput ? expenseAmountInput.value : "");
                const category = expenseCategoryInput ? expenseCategoryInput.value.trim() : "";
                const isoDate = expenseDateInput ? expenseDateInput.value.trim() : "";
                const paymentMethod = expensePaymentMethodInput ? expensePaymentMethodInput.value.trim() : "";
                const description = expenseDescInput ? expenseDescInput.value.trim() : "";

                if (title.length > 100) {
                    if (expenseTitleInput) {
                        expenseTitleInput.classList.add("is-invalid");
                        expenseTitleInput.focus();
                    }
                    showExpenseFormError("Title must be 100 characters or fewer.");
                    return;
                }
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
                        title: title,
                        amount: rawAmount,
                        category: category,
                        date: isoDate,
                        payment_method: paymentMethod,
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
                            if (isEdit && activeCategory !== "all" && normalizeCategoryKey(savedExpense.category || category) !== activeCategory) {
                                activeCategory = "all";
                            }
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
                            const savedLabel = savedExpense.title || savedExpense.description || savedExpense.category || "Expense";

                            if (outsidePeriod) {
                                notify(
                                    "info",
                                    savedLabel + " saved on " + (savedExpense.date || savedIso) + " (outside " + currentPeriodLabel + ").",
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
                                    savedLabel + " · " + (savedExpense.formatted_amount || ""),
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
                    '<button type="button" class="insight-pill insight-pill--' + tone + '" data-stagger-item' +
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

            if (window.SpendlyMotion && typeof window.SpendlyMotion.refreshScroll === "function") {
                window.SpendlyMotion.refreshScroll();
            }
        }

        function renderOverview(data, requestedCategory) {
            if (!data) return;
            loadedServerCategory = requestedCategory || "all";
            if (data.period) {
                activePeriod = data.period;
                if (dashboardSection) {
                    dashboardSection.setAttribute("data-active-period", activePeriod);
                }
                syncPeriodSelectorsUI(activePeriod);
            }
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

            if (statTotalSpentBento) {
                const nextTotal = summary.formatted_total_spent || "₹0.00";
                if (window.SpendlyMotion && typeof window.SpendlyMotion.animateTextValue === "function") {
                    window.SpendlyMotion.animateTextValue(statTotalSpentBento, nextTotal);
                } else {
                    statTotalSpentBento.textContent = nextTotal;
                }
            }
            if (statExpenseCountBento) {
                const unitLabel = totalPeriodExpenseCount === 1 ? "expense" : "expenses";
                const periodTxt = data.period_label || "All time";
                statExpenseCountBento.textContent = totalPeriodExpenseCount + " " + unitLabel + " · " + periodTxt;
            }
            if (data.weekly_activity) {
                if (weeklyActivityTotal) {
                    const nextWeekTotal = data.weekly_activity.formatted_total || "₹0.00";
                    if (window.SpendlyMotion && typeof window.SpendlyMotion.animateTextValue === "function") {
                        window.SpendlyMotion.animateTextValue(weeklyActivityTotal, nextWeekTotal);
                    } else {
                        weeklyActivityTotal.textContent = nextWeekTotal;
                    }
                }
                if (weeklyActivityBars && Array.isArray(data.weekly_activity.days)) {
                    weeklyActivityBars.innerHTML = data.weekly_activity.days.map(function (day) {
                        const pct = Math.max(0, Math.min(100, Number(day.pct || 0)));
                        const step = Math.floor(pct / 10) * 10;
                        const catKey = escapeHtml(day.category_key || "default");
                        const todayCls = day.is_today ? " is-today" : "";
                        return (
                            '<div class="wallet-bar-col' + todayCls + '" title="' + escapeHtml((day.short_date || "") + ": " + (day.formatted_total || "₹0.00")) + '">' +
                                '<div class="wallet-bar-track">' +
                                    '<span class="wallet-bar-fill wallet-bar-cat-' + catKey + '" data-pct="' + pct + '" data-step="' + step + '"></span>' +
                                '</div>' +
                                '<span class="wallet-bar-day" aria-hidden="true">' + escapeHtml(day.day_letter || "") + "</span>" +
                            "</div>"
                        );
                    }).join("");
                    weeklyActivityBars.querySelectorAll(".wallet-bar-fill[data-pct]").forEach(function (bar) {
                        bar.style.height = bar.getAttribute("data-pct") + "%";
                    });
                }
            }

            if (statAvgExpense) {
                const nextAvg = summary.formatted_avg_expense || "₹0.00";
                if (window.SpendlyMotion && typeof window.SpendlyMotion.animateTextValue === "function") {
                    window.SpendlyMotion.animateTextValue(statAvgExpense, nextAvg);
                } else {
                    statAvgExpense.textContent = nextAvg;
                }
            }
            if (statExpenseSummary) {
                const unitLabel = totalPeriodExpenseCount === 1 ? "expense" : "expenses";
                const periodTxt = data.period_label || "All time";
                if (statExpenseCount) {
                    statExpenseSummary.innerHTML = '<span id="statExpenseCount" class="profile-tabular">' + totalPeriodExpenseCount + "</span> " + unitLabel + " · " + escapeHtml(periodTxt);
                } else {
                    statExpenseSummary.textContent = totalPeriodExpenseCount + " " + unitLabel + " · " + periodTxt;
                }
            } else if (statExpenseCount) {
                if (window.SpendlyMotion && typeof window.SpendlyMotion.animateTextValue === "function") {
                    window.SpendlyMotion.animateTextValue(statExpenseCount, String(totalPeriodExpenseCount));
                } else {
                    statExpenseCount.textContent = String(totalPeriodExpenseCount);
                }
            }
            if (statRemainingBudget && data.budgets && data.budgets.overall) {
                const ov = data.budgets.overall;
                const hasLimit = Number(ov.limit || 0) > 0;
                const remText = hasLimit
                    ? ((ov.is_over ? "Over " : "") + (ov.formatted_remaining || "₹0.00"))
                    : "Not set";
                statRemainingBudget.textContent = remText;
                statRemainingBudget.classList.toggle("is-negative-val", Boolean(hasLimit && ov.is_over));
                if (statBudgetIndicator) {
                    const cls = !hasLimit ? "is-neutral" : (ov.is_over ? "is-negative" : (ov.status === "warn" ? "is-warn" : "is-positive"));
                    statBudgetIndicator.className = "dash-indicator-pill " + cls;
                    statBudgetIndicator.textContent = !hasLimit ? "Not set" : (ov.is_over ? "Exceeded" : (ov.status === "warn" ? "Near cap" : "On track"));
                }
                if (statBudgetCaption) {
                    statBudgetCaption.textContent = hasLimit
                        ? ((ov.formatted_spent || "₹0.00") + " spent of " + (ov.formatted_limit || "₹0.00") + " (" + (data.budgets.month_label || "") + ")")
                        : ("No budget configured for " + (data.budgets.month_label || "this month"));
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
            if (window.SpendlyRecapCalendar && typeof window.SpendlyRecapCalendar.refresh === "function") {
                window.SpendlyRecapCalendar.refresh();
            }
            if (data.recurring && window.SpendlyRecurring && typeof window.SpendlyRecurring.render === "function") {
                window.SpendlyRecurring.render(data.recurring);
            }
            if (window.SpendlyMotion && typeof window.SpendlyMotion.refreshScroll === "function") {
                window.SpendlyMotion.refreshScroll();
            }

            if (dashCategoryCountText) {
                dashCategoryCountText.textContent = categories.length === 1
                    ? "1 category"
                    : categories.length + " categories";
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
                    true,
                    Array.isArray(data.monthly_timeline) ? data.monthly_timeline : [],
                    Array.isArray(data.weekly_timeline) ? data.weekly_timeline : []
                );
            }

            const transactions = Array.isArray(data.transactions) ? data.transactions : [];
            const filterEntries = collectCategoryOptionEntries(categories.length ? categories : transactions);
            if (activeCategory !== "all") {
                const stillPresent = categories.some(function (c) { return c.key === activeCategory; }) ||
                    filterEntries.some(function (e) { return e.key === activeCategory; });
                if (!stillPresent) {
                    if (loadedServerCategory === "all") {
                        activeCategory = "all";
                    } else {
                        filterEntries.push({
                            key: activeCategory,
                            label: categoryLabelMap[activeCategory] || activeCategory
                        });
                    }
                }
            }

            const isMinimalList = Boolean(txTableWrap && txTableWrap.getAttribute("data-minimal-list") === "true");
            if (isMinimalList && categoryChartWrap && categoryEmptyState) {
                const hasTrendPoints = Array.isArray(data.monthly_timeline) && data.monthly_timeline.length > 0;
                const hasSpendingData = categories.length > 0 || hasTrendPoints;
                categoryChartWrap.hidden = !hasSpendingData;
                categoryEmptyState.hidden = hasSpendingData;
            }

            const hasFilterOptions = filterEntries.length > 0;
            if (txFilterBar) {
                if (!hasFilterOptions) {
                    txFilterBar.hidden = true;
                } else {
                    txFilterBar.hidden = false;
                    const desiredKeys = ["all"].concat(filterEntries.map(function (entry) { return entry.key; }));
                    const existingChips = Array.from(txFilterBar.querySelectorAll(".tx-filter-chip[data-filter-category]"));
                    const existingKeys = existingChips.map(function (chip) {
                        return chip.getAttribute("data-filter-category") || "all";
                    });
                    const hasPill = Boolean(txFilterBar.querySelector(".liquid-slider-pill"));
                    const sameChipSet = hasPill &&
                        existingKeys.length === desiredKeys.length &&
                        desiredKeys.every(function (key, idx) { return existingKeys[idx] === key; });

                    if (!sameChipSet) {
                        const chipsHtml = [
                            '<span class="liquid-slider-pill" aria-hidden="true"></span>',
                            '<button type="button" class="tx-filter-chip liquid-slider-option' + (activeCategory === "all" ? " is-active" : "") + '" aria-pressed="' + (activeCategory === "all" ? "true" : "false") + '" data-filter-category="all">All Categories</button>'
                        ];
                        filterEntries.forEach(function (entry) {
                            chipsHtml.push(
                                '<button type="button" class="tx-filter-chip liquid-slider-option' + (activeCategory === entry.key ? " is-active" : "") + '" aria-pressed="' + (activeCategory === entry.key ? "true" : "false") + '" data-filter-category="' + escapeHtml(entry.key) + '">' + escapeHtml(entry.label) + "</button>"
                            );
                        });
                        txFilterBar.innerHTML = chipsHtml.join("");
                        if (txCategorySlider) txCategorySlider.refresh();
                    }
                }
            }

            if (txCategoryDropdown) {
                setCategoryDropdownAvailability(txCategoryDropdown, txCategoryTrigger, hasFilterOptions);
                if (hasFilterOptions) {
                    renderCategoryDropdownOptions(txCategoryMenu, filterEntries, activeCategory);
                }
            }

            if (analyticsCategoryDropdown) {
                const hasAnalyticsCategories = categories.length > 0;
                setCategoryDropdownAvailability(analyticsCategoryDropdown, analyticsCategoryTrigger, hasAnalyticsCategories);
                if (hasAnalyticsCategories) {
                    renderCategoryDropdownOptions(analyticsCategoryMenu, collectCategoryOptionEntries(categories), activeCategory);
                }
            }

            if (txTableWrap && tbody) {
                const displayTransactions = isMinimalList ? transactions.slice(0, 5) : transactions;
                if (displayTransactions.length === 0) {
                    txTableWrap.hidden = true;
                    tbody.innerHTML = "";
                } else {
                    txTableWrap.hidden = false;
                    const chevronSvg = '<svg class="tx-row-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>';
                    const buildRowHtml = function (tx, index) {
                        const key = escapeHtml(tx.category_key || "other");
                        const flashClass = (pendingHighlightExpenseId && Number(tx.id) === Number(pendingHighlightExpenseId))
                            ? " is-just-updated"
                            : "";
                        const txTitle = tx.title || tx.description || tx.category || "Expense";
                        const txDesc = tx.description || "";
                        const paymentMethod = tx.payment_method || "";
                        const hasReceipt = Boolean(tx.has_receipt && tx.receipt_url);
                        const iconSvg = CATEGORY_SVGS[tx.category_key] || CATEGORY_SVGS.other;
                        const rowAttrs =
                            'class="tx-row tx-row--native' + flashClass + '" role="listitem" tabindex="0" data-index="' + index + '"' +
                            ' data-id="' + escapeHtml(tx.id) + '"' +
                            ' data-title="' + escapeHtml(txTitle) + '"' +
                            ' data-iso-date="' + escapeHtml(tx.iso_date || "") + '"' +
                            ' data-date="' + escapeHtml(tx.date) + '"' +
                            ' data-description="' + escapeHtml(txDesc) + '"' +
                            ' data-category="' + escapeHtml(tx.category) + '"' +
                            ' data-category-key="' + key + '"' +
                            ' data-raw-amount="' + escapeHtml(tx.amount) + '"' +
                            ' data-amount="' + escapeHtml(tx.formatted_amount) + '"' +
                            ' data-payment-method="' + escapeHtml(paymentMethod) + '"' +
                            ' data-has-receipt="' + (hasReceipt ? "1" : "0") + '"' +
                            ' data-receipt-url="' + escapeHtml(tx.receipt_url || "") + '"';
                        const rowActionsHtml =
                            '<span class="tx-row-actions">' +
                                '<button type="button" class="tx-row-action-btn tx-row-edit-btn" data-row-action="edit" aria-label="Edit ' + escapeHtml(txTitle) + '" title="Edit expense">' + ACTION_SVGS.edit + "</button>" +
                                '<button type="button" class="tx-row-action-btn tx-row-action-btn--danger" data-row-action="delete" aria-label="Delete ' + escapeHtml(txTitle) + '" title="Delete expense">' + ACTION_SVGS.delete + "</button>" +
                            "</span>";

                        if (isMinimalList) {
                            const displayRelDate = formatDateGroupLabel(tx.iso_date, tx.relative_date || tx.date);
                            return (
                                "<div " + rowAttrs + ">" +
                                    '<span class="tx-row-icon category-icon-' + key + '" aria-hidden="true">' + iconSvg + "</span>" +
                                    '<div class="tx-row-main">' +
                                        '<span class="tx-title-main">' + escapeHtml(txTitle) + "</span>" +
                                        '<span class="tx-row-sub">' + escapeHtml(tx.category) + " · " + escapeHtml(displayRelDate) + "</span>" +
                                    "</div>" +
                                    '<div class="tx-row-end profile-tabular">' +
                                        '<span class="tx-amount-value">' + escapeHtml(tx.formatted_amount) + "</span>" +
                                        rowActionsHtml +
                                        chevronSvg +
                                    "</div>" +
                                "</div>"
                            );
                        }

                        const hasDistinctNote = Boolean(txDesc && txDesc.toLowerCase() !== txTitle.toLowerCase());
                        const paymentTag = paymentMethod
                            ? '<span class="tx-payment-tag">' + escapeHtml(paymentMethod) + "</span>"
                            : "";
                        const receiptChip = hasReceipt
                            ? '<span class="tx-receipt-tag" title="Receipt attached" aria-label="Receipt attached"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>Receipt</span>'
                            : "";
                        const subNoteHtml = hasDistinctNote
                            ? '<span class="tx-sub-note">· ' + escapeHtml(txDesc) + "</span>"
                            : "";
                        return (
                            "<div " + rowAttrs + ">" +
                                '<span class="tx-row-icon category-icon-' + key + '" aria-hidden="true">' + iconSvg + "</span>" +
                                '<div class="tx-row-main">' +
                                    '<div class="tx-title-line"><span class="tx-title-main">' + escapeHtml(txTitle) + "</span>" + paymentTag + receiptChip + "</div>" +
                                    '<div class="tx-row-meta-line"><span class="tx-row-category-text">' + escapeHtml(tx.category) + "</span>" + subNoteHtml + "</div>" +
                                "</div>" +
                                '<div class="tx-row-end profile-tabular">' +
                                    '<div class="tx-amount-stack">' +
                                        '<span class="tx-amount-value">' + escapeHtml(tx.formatted_amount) + "</span>" +
                                        '<span class="tx-row-date-sub">' + escapeHtml(tx.date) + "</span>" +
                                    "</div>" +
                                    rowActionsHtml +
                                    chevronSvg +
                                "</div>" +
                            "</div>"
                        );
                    };

                    if (isMinimalList || activeSort !== "newest") {
                        tbody.innerHTML = '<div class="tx-group-surface">' + displayTransactions.map(buildRowHtml).join("") + "</div>";
                    } else {
                        const groupsHtml = [];
                        let openDate = null;
                        displayTransactions.forEach(function (tx, index) {
                            const iso = tx.iso_date || "";
                            if (iso !== openDate) {
                                if (openDate !== null) groupsHtml.push("</div></div>");
                                openDate = iso;
                                groupsHtml.push(
                                    '<div class="tx-date-group" data-group-date="' + escapeHtml(iso) + '">' +
                                        '<div class="tx-date-separator">' +
                                            '<span class="tx-date-separator-label">' + escapeHtml(formatDateGroupLabel(iso, tx.date)) + "</span>" +
                                        "</div>" +
                                        '<div class="tx-group-surface">'
                                );
                            }
                            groupsHtml.push(buildRowHtml(tx, index));
                        });
                        if (openDate !== null) groupsHtml.push("</div></div>");
                        tbody.innerHTML = groupsHtml.join("");
                    }
                }
            }

            pendingHighlightExpenseId = null;

            bindFilterAndCategoryListeners();
            bindRowListeners();
            syncCategoryFilterUI();
        }

        function loadPeriodOverview(period, startDate, endDate, options) {
            if (!dashboardSection) {
                return Promise.resolve(null);
            }
            const opts = options || {};
            activePeriod = period || "all";
            activeStartDate = startDate || "";
            activeEndDate = endDate || "";
            if (opts.activeCategory !== undefined) {
                activeCategory = opts.activeCategory || "all";
            }
            const requestedCategory = activeCategory || "all";

            dashboardSection.setAttribute("data-active-period", activePeriod);

            if (overviewAbortCtrl && typeof overviewAbortCtrl.abort === "function") {
                overviewAbortCtrl.abort();
            }
            overviewAbortCtrl = typeof AbortController === "function" ? new AbortController() : null;

            const params = new URLSearchParams();
            params.set("period", activePeriod);
            if (requestedCategory) {
                params.set("category", requestedCategory);
            }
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
                params.set("limit", String(defaultLimit));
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
                    if (data) renderOverview(data, requestedCategory);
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
                    setCategoryFilter("all", { skipFetch: true });
                    loadPeriodOverview(activePeriod, activeStartDate, activeEndDate, {
                        useSkeleton: false,
                        activeCategory: "all"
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

        function setMobilePeriodDropdownOpen(isOpen) {
            if (!mobilePeriodDropdown || !mobilePeriodTrigger) return;
            const nextOpen = Boolean(isOpen);
            mobilePeriodDropdown.classList.toggle("is-open", nextOpen);
            mobilePeriodTrigger.setAttribute("aria-expanded", nextOpen ? "true" : "false");
            if (spendingCardShowcase) spendingCardShowcase.classList.toggle("has-period-dropdown-open", nextOpen);
            if (spendingCardStage) spendingCardStage.classList.toggle("has-period-dropdown-open", nextOpen);
            if (dynamicSpendingCard) dynamicSpendingCard.classList.toggle("has-period-dropdown-open", nextOpen);
            if (nextOpen) {
                updateFilterMenuPlacement(mobilePeriodDropdown, mobilePeriodTrigger, mobilePeriodMenu);
            } else {
                resetFilterMenuPlacement(mobilePeriodDropdown, mobilePeriodMenu);
            }
        }

        function syncPeriodSelectorsUI(period) {
            const normalized = period || "all";
            periodPills.forEach(function (btn) {
                const active = (btn.getAttribute("data-period") || "all") === normalized;
                btn.classList.toggle("is-active", active);
                btn.setAttribute("aria-pressed", active ? "true" : "false");
            });
            positionPeriodIndicator(false);

            const periodLabel = PERIOD_UI_LABELS[normalized] || "All Time";

            if (pagePeriodDropdown) {
                if (pagePeriodLabel) {
                    pagePeriodLabel.textContent = periodLabel;
                }
                if (pagePeriodTrigger) {
                    pagePeriodTrigger.setAttribute("aria-label", "Filter duration: " + periodLabel);
                }
                if (pagePeriodMenu) {
                    pagePeriodMenu.querySelectorAll(".sort-option[data-period]").forEach(function (opt) {
                        const selected = (opt.getAttribute("data-period") || "all") === normalized;
                        opt.classList.toggle("is-selected", selected);
                        opt.setAttribute("aria-selected", selected ? "true" : "false");
                    });
                }
            }

            if (mobilePeriodDropdown) {
                if (mobilePeriodLabel) {
                    mobilePeriodLabel.textContent = periodLabel;
                }
                if (mobilePeriodTrigger) {
                    mobilePeriodTrigger.setAttribute("aria-label", "Filter duration: " + periodLabel);
                }
                mobilePeriodOptions.forEach(function (opt) {
                    const selected = (opt.getAttribute("data-period") || "all") === normalized;
                    opt.classList.toggle("is-selected", selected);
                    opt.setAttribute("aria-selected", selected ? "true" : "false");
                });
            }
        }

        function selectPeriod(period) {
            const nextPeriod = period || "all";
            activeExactDate = "";
            activeExactDateLabel = "";
            syncDayFilterPill();
            syncPeriodSelectorsUI(nextPeriod);

            if (customRangeBox) {
                const isCustom = nextPeriod === "custom";
                customRangeBox.hidden = !isCustom;
                customRangeBox.classList.toggle("is-open", isCustom);
            }

            if (nextPeriod === "custom") {
                activePeriod = "custom";
                if (dashboardSection) {
                    dashboardSection.setAttribute("data-active-period", "custom");
                }
                if (startInput && endInput && (startInput.value || endInput.value)) {
                    loadPeriodOverview("custom", startInput.value, endInput.value, { useSkeleton: true, activeCategory: activeCategory });
                }
                return;
            }

            loadPeriodOverview(nextPeriod, "", "", { useSkeleton: true, activeCategory: activeCategory });
        }

        periodPills.forEach(function (pill) {
            pill.addEventListener("click", function () {
                const period = pill.getAttribute("data-period") || "all";
                setMobilePeriodDropdownOpen(false);
                if (pagePeriodController) pagePeriodController.close();
                selectPeriod(period);
            });
        });

        if (mobilePeriodTrigger && mobilePeriodDropdown) {
            mobilePeriodDropdown.addEventListener("pointerdown", function (event) {
                event.stopPropagation();
            });

            mobilePeriodDropdown.addEventListener("click", function (event) {
                event.stopPropagation();
            });

            mobilePeriodTrigger.addEventListener("click", function (event) {
                event.stopPropagation();
                const willOpen = !mobilePeriodDropdown.classList.contains("is-open");
                if (willOpen) closeOtherFilterDropdowns("mobileCardPeriod");
                setMobilePeriodDropdownOpen(willOpen);
                if (willOpen && event.detail === 0) {
                    const selectedOpt = mobilePeriodOptions.find(function (o) {
                        return o.classList.contains("is-selected");
                    }) || mobilePeriodOptions[0];
                    if (selectedOpt) {
                        window.requestAnimationFrame(function () { selectedOpt.focus(); });
                    }
                }
            });

            mobilePeriodTrigger.addEventListener("keydown", function (event) {
                if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                    event.preventDefault();
                    closeOtherFilterDropdowns("mobileCardPeriod");
                    setMobilePeriodDropdownOpen(true);
                    const targetOpt = event.key === "ArrowUp"
                        ? mobilePeriodOptions[mobilePeriodOptions.length - 1]
                        : mobilePeriodOptions[0];
                    if (targetOpt) targetOpt.focus();
                } else if (event.key === "Escape" && mobilePeriodDropdown.classList.contains("is-open")) {
                    event.preventDefault();
                    setMobilePeriodDropdownOpen(false);
                }
            });

            mobilePeriodOptions.forEach(function (option, idx) {
                option.addEventListener("click", function (event) {
                    event.stopPropagation();
                    const period = option.getAttribute("data-period") || "all";
                    setMobilePeriodDropdownOpen(false);
                    if (period === activePeriod && period !== "custom" && !activeExactDate) {
                        return;
                    }
                    selectPeriod(period);
                });

                option.addEventListener("keydown", function (event) {
                    if (event.key === "ArrowDown") {
                        event.preventDefault();
                        mobilePeriodOptions[(idx + 1) % mobilePeriodOptions.length].focus();
                    } else if (event.key === "ArrowUp") {
                        event.preventDefault();
                        mobilePeriodOptions[(idx - 1 + mobilePeriodOptions.length) % mobilePeriodOptions.length].focus();
                    } else if (event.key === "Home") {
                        event.preventDefault();
                        mobilePeriodOptions[0].focus();
                    } else if (event.key === "End") {
                        event.preventDefault();
                        mobilePeriodOptions[mobilePeriodOptions.length - 1].focus();
                    } else if (event.key === "Escape") {
                        event.preventDefault();
                        setMobilePeriodDropdownOpen(false);
                        mobilePeriodTrigger.focus();
                    }
                });
            });

            document.addEventListener("pointerdown", function (event) {
                if (mobilePeriodDropdown.classList.contains("is-open") && !mobilePeriodDropdown.contains(event.target)) {
                    setMobilePeriodDropdownOpen(false);
                }
            });

            document.addEventListener("click", function (event) {
                if (mobilePeriodDropdown.classList.contains("is-open") && !mobilePeriodDropdown.contains(event.target)) {
                    setMobilePeriodDropdownOpen(false);
                }
            });

            document.addEventListener("keydown", function (event) {
                if (event.key === "Escape" && mobilePeriodDropdown.classList.contains("is-open")) {
                    setMobilePeriodDropdownOpen(false);
                    mobilePeriodTrigger.focus();
                }
            });

            if (window.matchMedia) {
                const desktopMq = window.matchMedia("(min-width: 601px)");
                const closeOnDesktop = function (e) {
                    if (e && e.matches) {
                        setMobilePeriodDropdownOpen(false);
                    }
                };
                if (typeof desktopMq.addEventListener === "function") {
                    desktopMq.addEventListener("change", closeOnDesktop);
                } else if (typeof desktopMq.addListener === "function") {
                    desktopMq.addListener(closeOnDesktop);
                }
            }

            const repositionMobileCardPeriodMenu = function () {
                if (mobilePeriodDropdown.classList.contains("is-open")) {
                    updateFilterMenuPlacement(mobilePeriodDropdown, mobilePeriodTrigger, mobilePeriodMenu);
                }
            };
            window.addEventListener("resize", repositionMobileCardPeriodMenu);
            window.addEventListener("scroll", repositionMobileCardPeriodMenu, { passive: true });
        }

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
                        perform: function () { openExpenseModal("create"); },
                    },
                ];

                if (searchInput) {
                    actions.push({
                        id: "action-search-tx",
                        group: "Quick Actions",
                        icon: "⌕",
                        title: "Search expenses",
                        subtitle: "Filter your expenses by title, category, or amount",
                        tag: "Focus",
                        keywords: "search find filter expenses",
                        perform: function () {
                            searchInput.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "center" });
                            searchInput.focus();
                        },
                    });
                }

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
            if (!dashboardSection || dashboardSection.id !== "profileDashboard") {
                return;
            }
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
        syncCategoryDropdownSelection();
        initDockScrollSync();

        if (txLimitToggleBtn) {
            txLimitToggleBtn.hidden = totalPeriodExpenseCount <= defaultLimit;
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
            openEditModal: function (txData) {
                if (txData && txData.id) {
                    openExpenseModal("edit", txData);
                }
            },
        };

        (function checkDeepLinkEditExpense() {
            const params = new URLSearchParams(window.location.search);
            const openCreate = params.get("add_expense") === "1";
            const editId = parseInt(params.get("edit_expense") || "", 10);
            if (!openCreate && !editId) return;
            params.delete("add_expense");
            params.delete("edit_expense");
            const cleanSearch = params.toString();
            const cleanUrl = window.location.pathname + (cleanSearch ? ("?" + cleanSearch) : "") + window.location.hash;
            if (window.history && typeof window.history.replaceState === "function") {
                window.history.replaceState(null, "", cleanUrl);
            }
            if (openCreate) {
                openExpenseModal("create");
                return;
            }
            const existingRow = tbody ? tbody.querySelector('.tx-row[data-id="' + editId + '"]') : null;
            if (existingRow) {
                openExpenseModal("edit", extractTxFromRow(existingRow));
                return;
            }
            fetch("/api/expenses/" + editId, { headers: { Accept: "application/json" } })
                .then(function (resp) { return resp.ok ? resp.json() : null; })
                .then(function (body) {
                    if (body && body.expense) {
                        openExpenseModal("edit", body.expense);
                    }
                })
                .catch(function () {});
        })();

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

    if (document.querySelector("[data-financial-app]") || document.getElementById("profileDashboard") || document.getElementById("expenseFormModal")) {
        initDashboardExperience();
    } else if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initDashboardExperience);
    } else {
        initDashboardExperience();
    }
})();
