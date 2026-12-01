(function () {
    "use strict";

    const reducedMotionQuery = window.matchMedia
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;

    function prefersReducedMotion() {
        return Boolean(reducedMotionQuery && reducedMotionQuery.matches);
    }

    /* ------------------------------------------------------------------ */
    /* Navbar scroll elevation                                            */
    /* ------------------------------------------------------------------ */

    function initNavbarScroll() {
        const navbar = document.querySelector(".navbar");
        if (!navbar) return;

        function syncNavbar() {
            navbar.classList.toggle("is-scrolled", window.scrollY > 8);
        }

        syncNavbar();
        window.addEventListener("scroll", syncNavbar, { passive: true });
    }

    /* ------------------------------------------------------------------ */
    /* Smooth page navigation transitions                                 */
    /* ------------------------------------------------------------------ */

    function initPageTransitions() {
        const mainContent = document.querySelector(".main-content");
        if (!mainContent) return;

        window.addEventListener("pageshow", function () {
            mainContent.classList.remove("is-leaving");
            document.querySelectorAll(".btn-submit.is-loading").forEach(function (btn) {
                btn.classList.remove("is-loading");
                if (btn.dataset.originalText) {
                    btn.textContent = btn.dataset.originalText;
                }
            });
        });

        document.addEventListener("click", function (event) {
            if (prefersReducedMotion()) return;
            if (event.defaultPrevented || event.button !== 0) return;
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

            const link = event.target.closest("a[href]");
            if (!link) return;
            if (link.closest(".liquid-dock")) return;
            if (link.target === "_blank" || link.hasAttribute("download")) return;

            const rawHref = link.getAttribute("href") || "";
            if (!rawHref || rawHref.startsWith("#") || rawHref.startsWith("mailto:") || rawHref.startsWith("tel:")) {
                return;
            }

            let targetUrl;
            try {
                targetUrl = new URL(link.href, window.location.href);
            } catch (_err) {
                return;
            }

            if (targetUrl.origin !== window.location.origin) return;
            if (
                targetUrl.pathname === window.location.pathname &&
                targetUrl.search === window.location.search &&
                targetUrl.hash
            ) {
                return;
            }

            event.preventDefault();
            mainContent.classList.add("is-leaving");

            window.setTimeout(function () {
                window.location.href = targetUrl.href;
            }, 150);
        });
    }

    /* ------------------------------------------------------------------ */
    /* Scroll reveal (Intersection Observer)                              */
    /* ------------------------------------------------------------------ */

    function initScrollReveals() {
        const targets = document.querySelectorAll("[data-reveal]");
        if (!targets.length) return;

        if (prefersReducedMotion() || !("IntersectionObserver" in window)) {
            targets.forEach(function (el) {
                el.classList.add("is-visible");
            });
            return;
        }

        const observer = new IntersectionObserver(
            function (entries, obs) {
                entries.forEach(function (entry) {
                    if (!entry.isIntersecting) return;
                    entry.target.classList.add("is-visible");
                    obs.unobserve(entry.target);
                });
            },
            {
                threshold: 0.12,
                rootMargin: "0px 0px -28px 0px",
            }
        );

        targets.forEach(function (el) {
            observer.observe(el);
        });
    }

    /* ------------------------------------------------------------------ */
    /* Number count-up animations                                         */
    /* ------------------------------------------------------------------ */

    function parseFormattedNumber(rawText) {
        const text = (rawText || "").trim();
        const match = text.match(/^([^\d\-+]*)([\-+]?[\d,]+(?:\.\d+)?)(.*)$/);
        if (!match) return null;

        const prefix = match[1];
        const numericPart = match[2];
        const suffix = match[3];
        const targetValue = parseFloat(numericPart.replace(/,/g, ""));
        if (Number.isNaN(targetValue)) return null;

        const decimalMatch = numericPart.split(".");
        const decimals = decimalMatch.length > 1 ? decimalMatch[1].length : 0;
        const hasCommas = numericPart.indexOf(",") !== -1;

        return {
            prefix: prefix,
            suffix: suffix,
            target: targetValue,
            decimals: decimals,
            hasCommas: hasCommas,
            original: text,
        };
    }

    function formatAnimatedNumber(value, spec) {
        const fixed = value.toFixed(spec.decimals);
        if (!spec.hasCommas) {
            return spec.prefix + fixed + spec.suffix;
        }
        const parts = fixed.split(".");
        const locale = spec.prefix.indexOf("₹") !== -1 ? "en-IN" : "en-US";
        parts[0] = Number(parts[0]).toLocaleString(locale);
        return spec.prefix + parts.join(".") + spec.suffix;
    }

    function animateSingleNumber(el) {
        if (el.dataset.counted === "true") return;
        el.dataset.counted = "true";

        const spec = parseFormattedNumber(el.textContent);
        if (!spec || spec.target === 0) return;

        if (prefersReducedMotion()) {
            el.textContent = spec.original;
            return;
        }

        const duration = parseInt(el.getAttribute("data-count-duration") || "720", 10);
        const startTime = performance.now();

        function step(now) {
            const elapsed = now - startTime;
            const progress = Math.min(1, elapsed / duration);
            const eased = 1 - Math.pow(1 - progress, 4);
            const current = spec.target * eased;

            if (progress < 1) {
                el.textContent = formatAnimatedNumber(current, spec);
                window.requestAnimationFrame(step);
            } else {
                el.textContent = spec.original;
            }
        }

        el.textContent = formatAnimatedNumber(0, spec);
        window.requestAnimationFrame(step);
    }

    function initCountUp() {
        const elements = document.querySelectorAll("[data-count-up]");
        if (!elements.length) return;

        if (prefersReducedMotion() || !("IntersectionObserver" in window)) {
            return;
        }

        const observer = new IntersectionObserver(
            function (entries, obs) {
                entries.forEach(function (entry) {
                    if (!entry.isIntersecting) return;
                    const delay = parseInt(entry.target.getAttribute("data-count-delay") || "0", 10);
                    if (delay > 0) {
                        window.setTimeout(function () {
                            animateSingleNumber(entry.target);
                        }, delay);
                    } else {
                        animateSingleNumber(entry.target);
                    }
                    obs.unobserve(entry.target);
                });
            },
            { threshold: 0.2 }
        );

        elements.forEach(function (el) {
            observer.observe(el);
        });
    }

    /* ------------------------------------------------------------------ */
    /* Forms: focus feedback, password toggle, submit loading state       */
    /* ------------------------------------------------------------------ */

    function initForms() {
        document.querySelectorAll(".password-toggle[data-target]").forEach(function (btn) {
            btn.addEventListener("click", function () {
                const input = document.getElementById(btn.getAttribute("data-target"));
                if (!input) return;

                const isPassword = input.getAttribute("type") === "password";
                input.setAttribute("type", isPassword ? "text" : "password");
                btn.textContent = isPassword ? "Hide" : "Show";
                btn.setAttribute("aria-pressed", isPassword ? "true" : "false");
                btn.setAttribute("aria-label", isPassword ? "Hide password" : "Show password");
            });
        });

        document.querySelectorAll("form[data-loading-form]").forEach(function (form) {
            const inputs = form.querySelectorAll(".form-input");
            inputs.forEach(function (input) {
                input.addEventListener("invalid", function () {
                    input.classList.add("is-invalid");
                });
                input.addEventListener("input", function () {
                    if (input.classList.contains("is-invalid") && input.validity.valid) {
                        input.classList.remove("is-invalid");
                    }
                });
            });

            form.addEventListener("submit", function () {
                if (!form.checkValidity()) return;
                const submitBtn = form.querySelector(".btn-submit");
                if (!submitBtn || submitBtn.classList.contains("is-loading")) return;

                submitBtn.dataset.originalText = submitBtn.textContent.trim();
                const loadingText = submitBtn.getAttribute("data-loading-text");
                if (loadingText) {
                    submitBtn.textContent = loadingText;
                }
                submitBtn.classList.add("is-loading");
                submitBtn.setAttribute("aria-busy", "true");
            });
        });
    }

    /* ------------------------------------------------------------------ */
    /* Accessible Modal Helper                                            */
    /* ------------------------------------------------------------------ */

    function createModalController(modalEl) {
        if (!modalEl) return null;
        let lastFocused = null;

        function open() {
            lastFocused = document.activeElement;
            modalEl.classList.add("is-open");
            modalEl.setAttribute("aria-hidden", "false");
            document.body.style.overflow = "hidden";

            const closeBtn = modalEl.querySelector("[data-modal-close]");
            if (closeBtn) {
                window.requestAnimationFrame(function () {
                    closeBtn.focus();
                });
            }
        }

        function close() {
            modalEl.classList.remove("is-open");
            modalEl.setAttribute("aria-hidden", "true");
            document.body.style.overflow = "";
            if (lastFocused && typeof lastFocused.focus === "function") {
                lastFocused.focus();
            }
        }

        modalEl.querySelectorAll("[data-modal-close]").forEach(function (btn) {
            btn.addEventListener("click", close);
        });

        modalEl.addEventListener("click", function (event) {
            if (event.target === modalEl) {
                close();
            }
        });

        document.addEventListener("keydown", function (event) {
            if (event.key === "Escape" && modalEl.classList.contains("is-open")) {
                close();
            }
        });

        return { open: open, close: close };
    }

    function animateTextValue(el, nextText) {
        if (!el) return;
        const spec = parseFormattedNumber(nextText);
        if (!spec || prefersReducedMotion()) {
            el.textContent = nextText;
            return;
        }

        const currentSpec = parseFormattedNumber(el.textContent);
        const startVal = currentSpec ? currentSpec.target : 0;
        if (startVal === spec.target) {
            el.textContent = spec.original;
            return;
        }

        const duration = 520;
        const startTime = performance.now();

        function step(now) {
            const elapsed = now - startTime;
            const progress = Math.min(1, elapsed / duration);
            const eased = 1 - Math.pow(1 - progress, 4);
            const current = startVal + (spec.target - startVal) * eased;

            if (progress < 1) {
                el.textContent = formatAnimatedNumber(current, spec);
                window.requestAnimationFrame(step);
            } else {
                el.textContent = spec.original;
            }
        }

        window.requestAnimationFrame(step);
    }

    function setDominantCategory(categoryKey) {
        if (!document.body) return;
        document.body.setAttribute("data-dominant-category", categoryKey || "default");
    }

    window.SpendlyMotion = {
        prefersReducedMotion: prefersReducedMotion,
        createModalController: createModalController,
        animateTextValue: animateTextValue,
        setDominantCategory: setDominantCategory,
    };

    document.addEventListener("DOMContentLoaded", function () {
        initNavbarScroll();
        initPageTransitions();
        initScrollReveals();
        initCountUp();
        initForms();
    });
})();
