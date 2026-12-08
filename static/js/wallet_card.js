(function () {
    "use strict";

    const MASK_STORAGE_KEY = "spendly_wallet_spending_masked";
    const MASK_PLACEHOLDER = "₹ ••••••";

    function clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
    }

    function prefersReducedMotion() {
        return Boolean(
            window.SpendlyMotion &&
            typeof window.SpendlyMotion.prefersReducedMotion === "function" &&
            window.SpendlyMotion.prefersReducedMotion()
        );
    }

    function readMaskedPref() {
        try {
            return window.sessionStorage.getItem(MASK_STORAGE_KEY) === "true";
        } catch (_err) {
            return false;
        }
    }

    function saveMaskedPref(masked) {
        try {
            window.sessionStorage.setItem(MASK_STORAGE_KEY, masked ? "true" : "false");
        } catch (_err) {
            /* Storage unavailable */
        }
    }

    function initWalletCard() {
        const stage = document.getElementById("walletCardStage");
        const card = document.getElementById("walletBalanceCard");
        if (!stage || !card) return;

        const spendingEl = document.getElementById("statTotalSpent");
        const privacyBtn = document.getElementById("walletBalancePrivacyBtn");
        const detailsBtn = document.getElementById("walletCardDetailsToggle");
        const detailsLabel = document.getElementById("walletCardDetailsLabel");
        const drawerEl = document.getElementById("walletCardDrawer");
        const periodPillEl = document.getElementById("walletCardPeriodLabel");
        const topCatEl = document.getElementById("walletCardTopCat");
        const topAmountEl = document.getElementById("walletCardTopAmount");
        const avgSpendEl = document.getElementById("walletCardAvgSpend");
        const entryCountEl = document.getElementById("walletCardEntryCount");

        let isMasked = readMaskedPref();
        let isDetailsOpen = false;
        let rawSpending = spendingEl
            ? (spendingEl.getAttribute("data-raw-spending") || spendingEl.textContent || "₹0.00").trim()
            : "₹0.00";

        function applyMaskState(masked) {
            isMasked = Boolean(masked);
            card.setAttribute("data-balance-masked", isMasked ? "true" : "false");
            if (privacyBtn) {
                privacyBtn.setAttribute("aria-pressed", isMasked ? "true" : "false");
                privacyBtn.setAttribute("aria-label", isMasked ? "Show total spending" : "Hide total spending");
            }
            if (!spendingEl) return;

            if (isMasked) {
                if (spendingEl._spendlyCountRaf) {
                    window.cancelAnimationFrame(spendingEl._spendlyCountRaf);
                    spendingEl._spendlyCountRaf = null;
                }
                spendingEl.dataset.counted = "true";
                spendingEl.textContent = MASK_PLACEHOLDER;
            } else {
                spendingEl.textContent = rawSpending;
            }
        }

        function setDetailsOpen(open) {
            isDetailsOpen = Boolean(open);
            card.classList.toggle("is-details-open", isDetailsOpen);
            if (drawerEl) {
                drawerEl.hidden = !isDetailsOpen;
            }
            if (detailsBtn) {
                detailsBtn.setAttribute("aria-expanded", isDetailsOpen ? "true" : "false");
            }
            if (detailsLabel) {
                detailsLabel.textContent = isDetailsOpen ? "Hide" : "Details";
            }
        }

        if (isMasked) {
            applyMaskState(true);
        }

        if (privacyBtn) {
            privacyBtn.addEventListener("click", function (event) {
                event.stopPropagation();
                const nextMasked = !isMasked;
                saveMaskedPref(nextMasked);
                applyMaskState(nextMasked);
            });
        }

        if (detailsBtn) {
            detailsBtn.addEventListener("click", function (event) {
                event.stopPropagation();
                setDetailsOpen(!isDetailsOpen);
            });
        }

        card.addEventListener("click", function (event) {
            if (event.target.closest("button, a")) return;
            setDetailsOpen(!isDetailsOpen);
        });

        document.addEventListener("keydown", function (event) {
            if (event.key === "Escape" && isDetailsOpen) {
                setDetailsOpen(false);
                if (detailsBtn) detailsBtn.focus();
            }
        });

        const finePointer = window.matchMedia && window.matchMedia("(pointer: fine)").matches;
        if (!prefersReducedMotion()) {
            card.addEventListener("pointerdown", function (event) {
                if (event.target.closest("button, a")) return;
                card.classList.add("is-pressed");
            });

            const clearPressed = function () {
                card.classList.remove("is-pressed");
            };
            card.addEventListener("pointerup", clearPressed);
            card.addEventListener("pointerleave", clearPressed);
            card.addEventListener("pointercancel", clearPressed);
        }

        if (finePointer && !prefersReducedMotion()) {
            let rafId = null;
            const state = {
                tiltX: 0,
                tiltY: 0,
                shiftX: 0,
                shiftY: 0,
                lightX: 28,
                lightY: 20,
            };

            function commitFrame() {
                card.style.setProperty("--wallet-tilt-x", state.tiltX.toFixed(2) + "deg");
                card.style.setProperty("--wallet-tilt-y", state.tiltY.toFixed(2) + "deg");
                card.style.setProperty("--wallet-shift-x", state.shiftX.toFixed(2) + "px");
                card.style.setProperty("--wallet-shift-y", state.shiftY.toFixed(2) + "px");
                card.style.setProperty("--wallet-light-x", state.lightX.toFixed(1) + "%");
                card.style.setProperty("--wallet-light-y", state.lightY.toFixed(1) + "%");
                rafId = null;
            }

            function scheduleFrame() {
                if (!rafId) {
                    rafId = window.requestAnimationFrame(commitFrame);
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

                state.tiltY = cx * 7.6;
                state.tiltX = -cy * 6.4;
                state.shiftX = -cx * 10;
                state.shiftY = -cy * 8;
                state.lightX = nx * 100;
                state.lightY = ny * 100;
                scheduleFrame();
            });

            function resetPointer() {
                card.classList.remove("is-tilting");
                state.tiltX = 0;
                state.tiltY = 0;
                state.shiftX = 0;
                state.shiftY = 0;
                state.lightX = 28;
                state.lightY = 20;
                scheduleFrame();
            }

            card.addEventListener("pointerleave", resetPointer);
            card.addEventListener("pointercancel", resetPointer);
        }

        function updateFromOverview(data) {
            const summary = (data && data.summary) || data || {};
            rawSpending = summary.formatted_total_spent || rawSpending || "₹0.00";
            if (spendingEl) {
                spendingEl.setAttribute("data-raw-spending", rawSpending);
                if (isMasked) {
                    spendingEl.textContent = MASK_PLACEHOLDER;
                }
            }

            if (periodPillEl) {
                periodPillEl.textContent = (data && data.period_label) || "All time";
            }

            const expCount = Number(summary.expense_count || 0);
            if (entryCountEl) {
                entryCountEl.textContent = expCount + (expCount === 1 ? " expense" : " expenses");
            }

            if (avgSpendEl) {
                avgSpendEl.textContent = summary.formatted_avg_expense || "₹0.00";
            }

            if (topCatEl) {
                topCatEl.textContent = summary.top_category_name || "No expenses yet";
            }

            if (topAmountEl) {
                topAmountEl.textContent = summary.formatted_top_category_amount || "₹0.00";
            }
        }

        window.SpendlyWalletCard = {
            isMasked: function () { return isMasked; },
            update: updateFromOverview,
        };
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initWalletCard);
    } else {
        initWalletCard();
    }
})();
