(function () {
    "use strict";

    const reducedMotionQuery = window.matchMedia
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;

    function prefersReducedMotion() {
        return Boolean(reducedMotionQuery && reducedMotionQuery.matches);
    }

    function escapeHtml(text) {
        const div = document.createElement("div");
        div.textContent = text == null ? "" : String(text);
        return div.innerHTML;
    }

    function getCsrfToken() {
        const meta = document.querySelector('meta[name="csrf-token"]');
        return meta ? (meta.getAttribute("content") || "").trim() : "";
    }

    if (typeof window.fetch === "function") {
        const nativeFetch = window.fetch.bind(window);
        window.fetch = function (resource, init) {
            const opts = init ? Object.assign({}, init) : {};
            const method = String(opts.method || (resource && resource.method) || "GET").toUpperCase();
            if (method === "POST" || method === "PUT" || method === "PATCH" || method === "DELETE") {
                const urlStr = typeof resource === "string" ? resource : (resource && resource.url) || "";
                const isSameOrigin = !/^https?:\/\//i.test(urlStr) || urlStr.indexOf(window.location.origin) === 0;
                if (isSameOrigin) {
                    const token = getCsrfToken();
                    if (token) {
                        const headers = new Headers(opts.headers || (resource && resource.headers) || {});
                        if (!headers.has("X-CSRFToken") && !headers.has("X-CSRF-Token")) {
                            headers.set("X-CSRFToken", token);
                        }
                        opts.headers = headers;
                    }
                }
            }
            return nativeFetch(resource, opts);
        };
    }

    /* ------------------------------------------------------------------ */
    /* Navbar scroll elevation & subtle spotlight                         */
    /* ------------------------------------------------------------------ */

    function initNavbarScroll() {
        const header = document.querySelector(".top-utility-header");
        if (!header) return;

        function syncHeader() {
            header.classList.toggle("is-scrolled", window.scrollY > 8);
        }

        syncHeader();
        window.addEventListener("scroll", syncHeader, { passive: true });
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
                btn.removeAttribute("aria-busy");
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
    /* Scroll Reveal, Word Split & Staggered Card Choreography            */
    /* ------------------------------------------------------------------ */

    function splitElementWords(el) {
        if (!el || el.dataset.wordsSplit === "true") return;
        el.dataset.wordsSplit = "true";

        let wordIndex = 0;

        function wrapTextNode(textNode) {
            const text = textNode.nodeValue || "";
            if (!text.trim()) return null;

            const frag = document.createDocumentFragment();
            const tokens = text.split(/(\s+)/);
            tokens.forEach(function (tok) {
                if (!tok) return;
                if (/^\s+$/.test(tok)) {
                    frag.appendChild(document.createTextNode(tok));
                    return;
                }
                const mask = document.createElement("span");
                mask.className = "reveal-word-mask";
                const word = document.createElement("span");
                word.className = "reveal-word";
                word.style.setProperty("--word-i", String(wordIndex));
                word.textContent = tok;
                wordIndex += 1;
                mask.appendChild(word);
                frag.appendChild(mask);
            });
            return frag;
        }

        function walk(node) {
            const children = Array.from(node.childNodes);
            children.forEach(function (child) {
                if (child.nodeType === Node.TEXT_NODE) {
                    const replacement = wrapTextNode(child);
                    if (replacement) {
                        node.replaceChild(replacement, child);
                    }
                } else if (child.nodeType === Node.ELEMENT_NODE && child.tagName !== "BR") {
                    walk(child);
                }
            });
        }

        walk(el);
    }

    function initTextReveals() {
        const targets = document.querySelectorAll("[data-reveal-words]");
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
                threshold: 0.15,
                rootMargin: "0px 0px -16px 0px",
            }
        );

        targets.forEach(function (el) {
            splitElementWords(el);
            if (el.hasAttribute("data-reveal-immediate")) {
                window.requestAnimationFrame(function () {
                    window.requestAnimationFrame(function () {
                        el.classList.add("is-visible");
                    });
                });
            } else {
                observer.observe(el);
            }
        });
    }

    function prepareStaggerGroups() {
        document.querySelectorAll("[data-stagger-group]").forEach(function (group) {
            const items = Array.from(group.querySelectorAll("[data-stagger-item]"));
            const targets = items.length ? items : Array.from(group.children);
            const total = targets.length;

            targets.forEach(function (item, idx) {
                item.style.setProperty("--stagger-i", String(idx));
                if (total === 3) {
                    const pos = idx === 0 ? "left" : (idx === 1 ? "center" : "right");
                    item.setAttribute("data-stagger-pos", pos);
                }
            });
        });
    }

    let revealObserver = null;
    let staggerObserver = null;

    function observeReveals(root) {
        const scope = root || document;
        const targets = scope.querySelectorAll("[data-reveal]:not(.is-visible)");
        const groups = scope.querySelectorAll("[data-stagger-group]:not(.is-visible)");

        if (prefersReducedMotion() || !("IntersectionObserver" in window)) {
            targets.forEach(function (el) {
                el.classList.add("is-visible");
            });
            groups.forEach(function (group) {
                group.classList.add("is-visible");
                const items = group.querySelectorAll("[data-stagger-item]");
                (items.length ? items : Array.from(group.children)).forEach(function (child) {
                    child.classList.add("is-visible");
                });
            });
            return;
        }

        if (!revealObserver) {
            revealObserver = new IntersectionObserver(
                function (entries, obs) {
                    entries.forEach(function (entry) {
                        if (!entry.isIntersecting) return;
                        entry.target.classList.add("is-visible");
                        obs.unobserve(entry.target);
                    });
                },
                {
                    threshold: 0.1,
                    rootMargin: "0px 0px -28px 0px",
                }
            );
        }

        if (!staggerObserver) {
            staggerObserver = new IntersectionObserver(
                function (entries, obs) {
                    entries.forEach(function (entry) {
                        if (!entry.isIntersecting) return;
                        const group = entry.target;
                        group.classList.add("is-visible");
                        const items = group.querySelectorAll("[data-stagger-item]");
                        (items.length ? items : Array.from(group.children)).forEach(function (child) {
                            child.classList.add("is-visible");
                        });
                        obs.unobserve(group);
                    });
                },
                {
                    threshold: 0.12,
                    rootMargin: "0px 0px -32px 0px",
                }
            );
        }

        targets.forEach(function (el) {
            revealObserver.observe(el);
        });
        groups.forEach(function (group) {
            staggerObserver.observe(group);
        });

        /* Reveal newly injected items inside already-visible stagger groups */
        scope.querySelectorAll("[data-stagger-group].is-visible").forEach(function (group) {
            const items = Array.from(group.querySelectorAll("[data-stagger-item]:not(.is-visible)"));
            if (!items.length) return;
            window.requestAnimationFrame(function () {
                items.forEach(function (item) {
                    item.classList.add("is-visible");
                });
            });
        });
    }

    function initScrollReveals() {
        prepareStaggerGroups();
        observeReveals(document);
    }

    /* ------------------------------------------------------------------ */
    /* Continuous rAF Scroll-Scrubbed Parallax, Progress & Section Tones  */
    /* ------------------------------------------------------------------ */

    function clamp(val, min, max) {
        return Math.max(min, Math.min(max, val));
    }

    let scrollChoreographyController = null;

    function initScrollChoreography() {
        const progressBar = document.getElementById("scrollProgressBar");
        const docEl = document.documentElement;

        if (prefersReducedMotion()) {
            if (progressBar) progressBar.style.transform = "scaleX(0)";
            return;
        }

        let rafPending = false;
        let lastActiveTone = "";

        function updateScrollFrame() {
            rafPending = false;
            const winH = window.innerHeight || 800;
            const winW = window.innerWidth || 1200;
            const scrollY = window.scrollY || window.pageYOffset || 0;
            const maxScroll = Math.max(1, (docEl ? docEl.scrollHeight : 0) - winH);
            const pageProgress = clamp(scrollY / maxScroll, 0, 1);

            /* 1. Batch DOM Reads */
            const scrubEls = Array.from(document.querySelectorAll("[data-scroll-scrub]"));
            const toneEls = Array.from(document.querySelectorAll("[data-section-tone]"));
            const readingEls = Array.from(document.querySelectorAll("[data-reading-focus]"));

            const scrubMeasurements = scrubEls.map(function (el) {
                const rect = el.getBoundingClientRect();
                const centerY = rect.top + rect.height / 2;
                const centerNorm = clamp((winH / 2 - centerY) / (winH * 0.72), -1.25, 1.25);
                const enterNorm = clamp((winH - rect.top) / (winH * 0.78), 0, 1);
                return { el: el, centerNorm: centerNorm, enterNorm: enterNorm };
            });

            let bestTone = "";
            let bestToneDist = Infinity;
            const toneAnchorY = winH * 0.44;
            toneEls.forEach(function (el) {
                const rect = el.getBoundingClientRect();
                if (rect.bottom < 0 || rect.top > winH) return;
                const dist = Math.abs((rect.top + rect.height / 2) - toneAnchorY);
                if (dist < bestToneDist) {
                    bestToneDist = dist;
                    bestTone = el.getAttribute("data-section-tone") || "";
                }
            });

            let bestReadingEl = null;
            let bestReadingDist = Infinity;
            const readingAnchorY = winH * 0.42;
            readingEls.forEach(function (el) {
                const rect = el.getBoundingClientRect();
                if (rect.bottom < winH * 0.15 || rect.top > winH * 0.85) return;
                const dist = Math.abs((rect.top + rect.height / 2) - readingAnchorY);
                if (dist < bestReadingDist) {
                    bestReadingDist = dist;
                    bestReadingEl = el;
                }
            });

            /* 2. Batch DOM Writes */
            const mobileDampen = winW < 600 ? 0.45 : 1;
            if (docEl) {
                docEl.style.setProperty("--page-scroll-p", pageProgress.toFixed(4));
                docEl.style.setProperty("--scroll-y", (Math.min(scrollY, 2200) * mobileDampen).toFixed(1) + "px");
            }
            if (progressBar) {
                progressBar.style.transform = "scaleX(" + pageProgress.toFixed(4) + ")";
            }

            scrubMeasurements.forEach(function (m) {
                m.el.style.setProperty("--scroll-center", (m.centerNorm * mobileDampen).toFixed(4));
                m.el.style.setProperty("--scroll-enter", m.enterNorm.toFixed(4));
            });

            if (bestTone && bestTone !== lastActiveTone && document.body) {
                lastActiveTone = bestTone;
                document.body.setAttribute("data-scroll-tone", bestTone);
            }

            if (readingEls.length) {
                readingEls.forEach(function (el) {
                    el.classList.toggle("is-reading-active", el === bestReadingEl);
                });
            }
        }

        function requestScrollUpdate() {
            if (!rafPending) {
                rafPending = true;
                window.requestAnimationFrame(updateScrollFrame);
            }
        }

        window.addEventListener("scroll", requestScrollUpdate, { passive: true });
        window.addEventListener("resize", requestScrollUpdate, { passive: true });
        updateScrollFrame();

        scrollChoreographyController = {
            refresh: requestScrollUpdate,
        };
    }

    /* ------------------------------------------------------------------ */
    /* Number count-up & smooth text swap animations                      */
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

    function animateTextValue(el, nextText) {
        if (!el) return;
        if (el._spendlyCountRaf) {
            window.cancelAnimationFrame(el._spendlyCountRaf);
            el._spendlyCountRaf = null;
        }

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

        el.classList.add("is-value-updating");
        const duration = 500;
        const startTime = performance.now();

        function step(now) {
            const elapsed = now - startTime;
            const progress = Math.min(1, elapsed / duration);
            const eased = 1 - Math.pow(1 - progress, 4);
            const current = startVal + (spec.target - startVal) * eased;

            if (progress < 1) {
                el.textContent = formatAnimatedNumber(current, spec);
                el._spendlyCountRaf = window.requestAnimationFrame(step);
            } else {
                el.textContent = spec.original;
                el._spendlyCountRaf = null;
                el.classList.remove("is-value-updating");
            }
        }

        el._spendlyCountRaf = window.requestAnimationFrame(step);
    }

    function swapText(el, nextText) {
        if (!el) return;
        const value = nextText == null ? "" : String(nextText);
        if (el.textContent.trim() === value.trim()) {
            el.textContent = value;
            return;
        }
        if (prefersReducedMotion()) {
            el.textContent = value;
            return;
        }
        el.classList.add("is-text-swapping");
        window.setTimeout(function () {
            el.textContent = value;
            el.classList.remove("is-text-swapping");
        }, 120);
    }

    /* ------------------------------------------------------------------ */
    /* Forms: password toggle, strength meter, validation & loading state */
    /* ------------------------------------------------------------------ */

    function evaluatePasswordStrength(pw) {
        const val = String(pw || "");
        if (!val) return { score: 0, label: "", level: "" };
        if (val.length < 8 || !val.trim()) {
            return { score: 1, label: "Min. 8 chars", level: "weak" };
        }
        let checks = 1;
        if (val.length >= 10) checks += 1;
        if (/[A-Z]/.test(val) && /[a-z]/.test(val)) checks += 1;
        if (/[0-9]/.test(val) || /[^A-Za-z0-9]/.test(val)) checks += 1;
        if (checks <= 2) return { score: 2, label: "Fair", level: "fair" };
        if (checks === 3) return { score: 3, label: "Good", level: "good" };
        return { score: 4, label: "Strong", level: "strong" };
    }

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

        document.querySelectorAll("[data-password-strength]").forEach(function (input) {
            const containerId = input.getAttribute("data-password-strength");
            const meter = containerId ? document.getElementById(containerId) : null;
            if (!meter) return;

            const fill = meter.querySelector("[data-strength-fill]");
            const labelEl = meter.querySelector("[data-strength-label]");

            function syncStrength() {
                const res = evaluatePasswordStrength(input.value);
                meter.setAttribute("data-level", res.level || "empty");
                meter.hidden = !input.value;
                if (fill) {
                    fill.style.transform = "scaleX(" + (res.score / 4) + ")";
                }
                if (labelEl) {
                    labelEl.textContent = res.label;
                }
            }

            input.addEventListener("input", syncStrength);
            syncStrength();
        });

        document.querySelectorAll("form[data-loading-form]").forEach(function (form) {
            const inputs = form.querySelectorAll(".form-input");
            inputs.forEach(function (input) {
                const hintId = input.getAttribute("data-hint-target");
                const hintEl = hintId ? document.getElementById(hintId) : null;

                function syncHint() {
                    if (!hintEl) return;
                    if (input.validity.valid) {
                        input.classList.remove("is-invalid");
                        hintEl.textContent = "";
                        hintEl.hidden = true;
                        return;
                    }
                    let msg = input.validationMessage || "Please check this field.";
                    if (input.type === "email" && input.value.trim()) {
                        msg = "Please enter a valid email address.";
                    } else if (input.id === "password" && input.minLength > 0 && input.value.length > 0 && input.value.length < input.minLength) {
                        msg = "Password must be at least " + input.minLength + " characters long.";
                    }
                    input.classList.add("is-invalid");
                    hintEl.textContent = msg;
                    hintEl.hidden = false;
                }

                input.addEventListener("invalid", function () {
                    input.classList.add("is-invalid");
                    if (hintEl) syncHint();
                });

                input.addEventListener("blur", function () {
                    if (input.value.trim() !== "") {
                        syncHint();
                    }
                });

                input.addEventListener("input", function () {
                    if (input.classList.contains("is-invalid") && input.validity.valid) {
                        input.classList.remove("is-invalid");
                        if (hintEl) {
                            hintEl.textContent = "";
                            hintEl.hidden = true;
                        }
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

        /* Tactile pointer spotlight for primary & ghost buttons */
        const finePointer = window.matchMedia && window.matchMedia("(pointer: fine)").matches;
        if (finePointer && !prefersReducedMotion()) {
            document.addEventListener("pointermove", function (event) {
                const btn = event.target.closest(".btn-primary, .hero-btn:not(.hero-btn-secondary), .btn-submit");
                if (!btn) return;
                const rect = btn.getBoundingClientRect();
                if (!rect.width || !rect.height) return;
                const x = ((event.clientX - rect.left) / rect.width) * 100;
                const y = ((event.clientY - rect.top) / rect.height) * 100;
                btn.style.setProperty("--btn-glow-x", x.toFixed(1) + "%");
                btn.style.setProperty("--btn-glow-y", y.toFixed(1) + "%");
            }, { passive: true });
        }
    }

    /* ------------------------------------------------------------------ */
    /* Body Scroll Lock & Accessible Modal Controller with Focus Trap     */
    /* ------------------------------------------------------------------ */

    let activeModalLockCount = 0;

    function lockBodyScroll() {
        if (activeModalLockCount === 0) {
            const scrollbarW = Math.max(0, window.innerWidth - document.documentElement.clientWidth);
            if (scrollbarW > 0) {
                document.body.style.paddingRight = scrollbarW + "px";
            }
            document.documentElement.classList.add("has-modal-open");
            document.body.classList.add("has-modal-open");
            document.body.style.overflow = "hidden";
        }
        activeModalLockCount += 1;
    }

    function unlockBodyScroll() {
        activeModalLockCount = Math.max(0, activeModalLockCount - 1);
        if (activeModalLockCount === 0) {
            document.documentElement.classList.remove("has-modal-open");
            document.body.classList.remove("has-modal-open");
            document.body.style.overflow = "";
            document.body.style.paddingRight = "";
        }
    }

    function getFocusableElements(container) {
        const selectors = [
            'a[href]:not([disabled]):not([tabindex="-1"])',
            'button:not([disabled]):not([tabindex="-1"])',
            'input:not([disabled]):not([type="hidden"]):not([tabindex="-1"])',
            'select:not([disabled]):not([tabindex="-1"])',
            'textarea:not([disabled]):not([tabindex="-1"])',
            '[tabindex]:not([tabindex="-1"]):not([disabled])',
        ].join(",");

        return Array.from(container.querySelectorAll(selectors)).filter(function (el) {
            return !el.hidden && !el.closest("[hidden]") && el.offsetParent !== null;
        });
    }

    function createModalController(modalEl, options) {
        if (!modalEl) return null;
        const opts = options || {};
        let lastFocused = null;
        let isOpen = modalEl.classList.contains("is-open");

        function open() {
            if (isOpen) return;
            isOpen = true;
            lastFocused = document.activeElement;
            modalEl.classList.add("is-open");
            modalEl.setAttribute("aria-hidden", "false");
            lockBodyScroll();

            if (typeof opts.onOpen === "function") {
                opts.onOpen();
            }

            window.requestAnimationFrame(function () {
                modalEl.querySelectorAll("[data-liquid-slider]").forEach(function (sliderEl) {
                    const ctrl = window.SpendlyLiquidSlider && window.SpendlyLiquidSlider.get(sliderEl);
                    if (ctrl) ctrl.refresh();
                });
                const focusTarget = modalEl.querySelector("[data-modal-initial-focus]") || modalEl.querySelector("[data-modal-close]");
                if (focusTarget) {
                    focusTarget.focus();
                }
            });
        }

        function close() {
            if (!isOpen) return;
            isOpen = false;
            modalEl.classList.remove("is-open");
            modalEl.setAttribute("aria-hidden", "true");
            unlockBodyScroll();

            if (typeof opts.onClose === "function") {
                opts.onClose();
            }

            if (lastFocused && typeof lastFocused.focus === "function" && document.contains(lastFocused)) {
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
            if (!isOpen) return;
            if (event.key === "Escape") {
                close();
                return;
            }
            if (event.key === "Tab") {
                const focusables = getFocusableElements(modalEl);
                if (!focusables.length) return;
                const first = focusables[0];
                const last = focusables[focusables.length - 1];
                if (event.shiftKey && (document.activeElement === first || !modalEl.contains(document.activeElement))) {
                    event.preventDefault();
                    last.focus();
                } else if (!event.shiftKey && document.activeElement === last) {
                    event.preventDefault();
                    first.focus();
                }
            }
        });

        return {
            open: open,
            close: close,
            isOpen: function () { return isOpen; },
        };
    }

    /* ------------------------------------------------------------------ */
    /* Floating Liquid Glass Toast Notification Manager                   */
    /* ------------------------------------------------------------------ */

    const TOAST_ICONS = {
        success: '<svg viewBox="0 0 24 24" class="toast-svg-check"><circle cx="12" cy="12" r="9.5" class="toast-svg-ring"/><path d="M8.5 12.4l2.4 2.4 4.8-5.2" class="toast-svg-mark"/></svg>',
        error: '<svg viewBox="0 0 24 24" class="toast-svg-error"><circle cx="12" cy="12" r="9.5" class="toast-svg-ring"/><path d="M12 8v4.5"/><circle cx="12" cy="16" r="0.8" fill="currentColor" stroke="none"/></svg>',
        info: '<svg viewBox="0 0 24 24" class="toast-svg-info"><circle cx="12" cy="12" r="9.5" class="toast-svg-ring"/><path d="M12 11.5v5"/><circle cx="12" cy="8" r="0.8" fill="currentColor" stroke="none"/></svg>',
    };

    function getToastRegion() {
        let region = document.getElementById("spendlyToastRegion");
        if (!region && document.body) {
            region = document.createElement("div");
            region.id = "spendlyToastRegion";
            region.className = "spendly-toast-region";
            region.setAttribute("aria-live", "polite");
            region.setAttribute("aria-atomic", "false");
            document.body.appendChild(region);
        }
        return region;
    }

    function dismissToast(toastEl) {
        if (!toastEl || toastEl.dataset.dismissed === "true") return;
        toastEl.dataset.dismissed = "true";
        if (toastEl._dismissTimer) {
            window.clearTimeout(toastEl._dismissTimer);
            toastEl._dismissTimer = null;
        }
        toastEl.classList.remove("is-visible");
        toastEl.classList.add("is-leaving");

        const delay = prefersReducedMotion() ? 10 : 240;
        window.setTimeout(function () {
            if (toastEl.parentNode) {
                toastEl.parentNode.removeChild(toastEl);
            }
        }, delay);
    }

    function showToast(input, options) {
        const region = getToastRegion();
        if (!region) return null;

        const cfg = typeof input === "string"
            ? Object.assign({ message: input }, options || {})
            : Object.assign({}, input || {});

        const type = cfg.type === "error" || cfg.type === "info" ? cfg.type : "success";
        const duration = typeof cfg.duration === "number" ? cfg.duration : (type === "error" ? 5200 : 3800);
        const title = cfg.title ? String(cfg.title) : "";
        const message = cfg.message ? String(cfg.message) : "";
        if (!title && !message) return null;

        const existing = Array.from(region.querySelectorAll(".spendly-toast:not(.is-leaving)"));
        if (existing.length >= 3) {
            dismissToast(existing[0]);
        }

        const toast = document.createElement("div");
        toast.className = "spendly-toast spendly-toast--" + type + " glass-elevated";
        toast.setAttribute("role", type === "error" ? "alert" : "status");

        const iconHtml = TOAST_ICONS[type] || TOAST_ICONS.info;
        const bodyHtml =
            (title ? '<p class="spendly-toast-title">' + escapeHtml(title) + "</p>" : "") +
            (message ? '<p class="spendly-toast-message">' + escapeHtml(message) + "</p>" : "");

        const actionHtml = cfg.actionLabel
            ? '<button type="button" class="spendly-toast-action">' + escapeHtml(cfg.actionLabel) + "</button>"
            : "";

        toast.innerHTML =
            '<span class="spendly-toast-icon" aria-hidden="true">' + iconHtml + "</span>" +
            '<div class="spendly-toast-body">' + bodyHtml + "</div>" +
            actionHtml +
            '<button type="button" class="spendly-toast-close" aria-label="Dismiss notification">&times;</button>' +
            '<span class="spendly-toast-progress" aria-hidden="true"></span>';

        const closeBtn = toast.querySelector(".spendly-toast-close");
        if (closeBtn) {
            closeBtn.addEventListener("click", function () {
                dismissToast(toast);
            });
        }

        const actionBtn = toast.querySelector(".spendly-toast-action");
        if (actionBtn && typeof cfg.onAction === "function") {
            actionBtn.addEventListener("click", function () {
                cfg.onAction();
                dismissToast(toast);
            });
        }

        const progressEl = toast.querySelector(".spendly-toast-progress");
        let remaining = duration;
        let timerStart = 0;

        function startTimer() {
            if (remaining <= 0) return;
            timerStart = performance.now();
            if (progressEl && !prefersReducedMotion()) {
                progressEl.style.transition = "transform " + remaining + "ms linear";
                void progressEl.offsetWidth;
                progressEl.style.transform = "scaleX(0)";
            }
            toast._dismissTimer = window.setTimeout(function () {
                dismissToast(toast);
            }, remaining);
        }

        function pauseTimer() {
            if (!toast._dismissTimer) return;
            window.clearTimeout(toast._dismissTimer);
            toast._dismissTimer = null;
            const elapsed = performance.now() - timerStart;
            remaining = Math.max(400, remaining - elapsed);
            if (progressEl && !prefersReducedMotion()) {
                const ratio = remaining / duration;
                progressEl.style.transition = "none";
                progressEl.style.transform = "scaleX(" + ratio.toFixed(3) + ")";
            }
        }

        toast.addEventListener("mouseenter", pauseTimer);
        toast.addEventListener("mouseleave", startTimer);
        toast.addEventListener("focusin", pauseTimer);
        toast.addEventListener("focusout", startTimer);

        region.appendChild(toast);
        void toast.offsetWidth;
        window.requestAnimationFrame(function () {
            toast.classList.add("is-visible");
            startTimer();
        });

        return toast;
    }

    window.SpendlyToast = {
        show: showToast,
        success: function (message, options) {
            return showToast(message, Object.assign({}, options || {}, { type: "success" }));
        },
        error: function (message, options) {
            return showToast(message, Object.assign({}, options || {}, { type: "error" }));
        },
        info: function (message, options) {
            return showToast(message, Object.assign({}, options || {}, { type: "info" }));
        },
    };

    function setDominantCategory(categoryKey) {
        if (!document.body) return;
        document.body.setAttribute("data-dominant-category", categoryKey || "default");
    }

    /* ------------------------------------------------------------------ */
    /* Light / Dark / System Theme System                                 */
    /* ------------------------------------------------------------------ */

    const THEME_STORAGE_KEY = "spendly_theme_preference";
    let themeSwitchTimer = 0;

    function normalizeThemePref(raw) {
        const val = String(raw || "light").trim().toLowerCase();
        return (val === "light" || val === "dark" || val === "system") ? val : "light";
    }

    function resolveThemeMode(pref) {
        if (pref === "light" || pref === "dark") return pref;
        const sysDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
        return sysDark ? "dark" : "light";
    }

    function formatThemeLabel(pref, resolved) {
        if (pref === "dark") return "Dark";
        if (pref === "light") return "Light";
        return "System (" + (resolved === "dark" ? "Dark" : "Light") + ")";
    }

    function syncThemeControls(pref, resolved) {
        document.querySelectorAll("[data-theme-option]").forEach(function (btn) {
            const opt = btn.getAttribute("data-theme-option");
            const active = opt === pref;
            btn.classList.toggle("is-active", active);
            btn.setAttribute("aria-pressed", active ? "true" : "false");
        });
        const infoThemeEl = document.getElementById("infoThemeStatus");
        if (infoThemeEl) {
            infoThemeEl.textContent = formatThemeLabel(pref, resolved);
        }
        if (window.SpendlyLiquidSlider && typeof window.SpendlyLiquidSlider.syncAll === "function") {
            window.SpendlyLiquidSlider.syncAll(true);
        }
    }

    function applyTheme(pref, options) {
        const opts = options || {};
        const normalized = normalizeThemePref(pref);
        const resolved = resolveThemeMode(normalized);
        const root = document.documentElement;
        const prevResolved = root.getAttribute("data-resolved-theme");

        if (opts.animate !== false && prevResolved && prevResolved !== resolved && !prefersReducedMotion()) {
            root.classList.add("is-theme-switching");
            if (themeSwitchTimer) window.clearTimeout(themeSwitchTimer);
            themeSwitchTimer = window.setTimeout(function () {
                root.classList.remove("is-theme-switching");
            }, 420);
        }

        root.setAttribute("data-theme-preference", normalized);
        root.setAttribute("data-resolved-theme", resolved);
        root.style.colorScheme = resolved;
        if (document.body) {
            document.body.setAttribute("data-theme-preference", normalized);
        }

        try {
            localStorage.setItem(THEME_STORAGE_KEY, normalized);
        } catch (_err) {
            // Storage optional in private browsing
        }

        syncThemeControls(normalized, resolved);

        document.dispatchEvent(new CustomEvent("spendly:theme-change", {
            detail: { preference: normalized, resolved: resolved }
        }));

        const isAuthed = document.body && document.body.getAttribute("data-authenticated") === "true";
        if (isAuthed && opts.persist !== false) {
            fetch("/api/profile/theme", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Accept": "application/json"
                },
                body: JSON.stringify({ theme_preference: normalized })
            }).catch(function () {
                // Keep UI responsive even on transient offline state
            });
        }

        return resolved;
    }

    function initThemeSystem() {
        const root = document.documentElement;
        const currentPref = normalizeThemePref(root.getAttribute("data-theme-preference"));
        const resolved = resolveThemeMode(currentPref);
        root.setAttribute("data-resolved-theme", resolved);
        root.style.colorScheme = resolved;
        syncThemeControls(currentPref, resolved);

        document.addEventListener("click", function (event) {
            const btn = event.target.closest("[data-theme-option]");
            if (!btn) return;
            const chosen = normalizeThemePref(btn.getAttribute("data-theme-option"));
            applyTheme(chosen, { persist: true, animate: true });
        });

        if (window.matchMedia) {
            const mq = window.matchMedia("(prefers-color-scheme: dark)");
            const onSystemChange = function () {
                const activePref = normalizeThemePref(document.documentElement.getAttribute("data-theme-preference"));
                if (activePref === "system") {
                    applyTheme("system", { persist: false, animate: true });
                }
            };
            if (typeof mq.addEventListener === "function") {
                mq.addEventListener("change", onSystemChange);
            } else if (typeof mq.addListener === "function") {
                mq.addListener(onSystemChange);
            }
        }
    }

    window.SpendlyTheme = {
        getPreference: function () {
            return normalizeThemePref(document.documentElement.getAttribute("data-theme-preference"));
        },
        getResolvedTheme: function () {
            return document.documentElement.getAttribute("data-resolved-theme") === "dark" ? "dark" : "light";
        },
        setPreference: function (pref, options) {
            return applyTheme(pref, options);
        },
    };

    /* ------------------------------------------------------------------ */
    /* Keyboard-Accessible Global Command Palette (Cmd/Ctrl+K)            */
    /* ------------------------------------------------------------------ */

    let commandPaletteApi = null;

    function initCommandPalette() {
        const modalEl = document.getElementById("commandPaletteModal");
        const inputEl = document.getElementById("cmdPaletteInput");
        const resultsEl = document.getElementById("cmdPaletteResults");
        const triggerBtn = document.getElementById("openCommandPaletteBtn");
        const kbdEl = document.getElementById("navCmdKbd");
        if (!modalEl || !inputEl || !resultsEl) return;

        const isMac = /mac|iphone|ipad|ipod/i.test(navigator.platform || navigator.userAgent || "");
        if (kbdEl) {
            kbdEl.textContent = isMac ? "⌘K" : "Ctrl K";
        }

        let extraActionProviders = [];
        let visibleItems = [];
        let selectedIndex = 0;

        function buildDefaultCommands() {
            const isAuthed = document.body && document.body.getAttribute("data-authenticated") === "true";
            const items = [];

            if (isAuthed) {
                items.push(
                    {
                        id: "nav-dashboard",
                        group: "Navigation",
                        icon: "⌂",
                        title: "Home Dashboard",
                        subtitle: "Total spending card, overview & recent expenses",
                        tag: "Page",
                        keywords: "home dashboard spending overview summary",
                        perform: function () {
                            if (window.location.pathname === "/dashboard") {
                                window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
                            } else {
                                window.location.href = "/dashboard";
                            }
                        },
                    },
                    {
                        id: "nav-expenses",
                        group: "Navigation",
                        icon: "☰",
                        title: "All Expenses",
                        subtitle: "Search, filter, and manage your recorded expenses",
                        tag: "Page",
                        keywords: "expenses history list ledger spend",
                        perform: function () {
                            if (window.location.pathname === "/expenses") {
                                window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
                            } else {
                                window.location.href = "/expenses";
                            }
                        },
                    },
                    {
                        id: "nav-analytics",
                        group: "Navigation",
                        icon: "◔",
                        title: "Analytics & Insights",
                        subtitle: "Category breakdown, trends, atmosphere & calendar",
                        tag: "Page",
                        keywords: "analytics charts graph category donut trend calendar recap",
                        perform: function () {
                            if (window.location.pathname === "/analytics") {
                                window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
                            } else {
                                window.location.href = "/analytics";
                            }
                        },
                    },
                    {
                        id: "nav-budgets",
                        group: "Navigation",
                        icon: "◎",
                        title: "Monthly Budgets",
                        subtitle: "Budget limits, alerts & recurring schedules",
                        tag: "Page",
                        keywords: "budgets monthly limit cap recurring bills goals",
                        perform: function () {
                            if (window.location.pathname === "/budgets") {
                                window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
                            } else {
                                window.location.href = "/budgets";
                            }
                        },
                    },
                    {
                        id: "nav-profile",
                        group: "Account",
                        icon: "◈",
                        title: "Profile & Account Settings",
                        subtitle: "Personal details, avatar, password & theme preferences",
                        tag: "Account",
                        keywords: "profile account settings password security avatar logout",
                        perform: function () {
                            if (window.location.pathname === "/profile") {
                                window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
                            } else {
                                window.location.href = "/profile";
                            }
                        },
                    }
                );
            } else {
                items.push(
                    {
                        id: "nav-login",
                        group: "Navigation",
                        icon: "→",
                        title: "Sign in to Spendly",
                        subtitle: "Open your personal expense dashboard",
                        tag: "Auth",
                        keywords: "login signin account",
                        perform: function () { window.location.href = "/login"; },
                    },
                    {
                        id: "nav-register",
                        group: "Navigation",
                        icon: "+",
                        title: "Create a free account",
                        subtitle: "Start tracking every rupee in seconds",
                        tag: "Auth",
                        keywords: "register signup join",
                        perform: function () { window.location.href = "/register"; },
                    }
                );
            }

            items.push(
                {
                    id: "nav-home",
                    group: "Pages",
                    icon: "⌂",
                    title: isAuthed ? "Product showcase" : "Landing page",
                    subtitle: "Spendly showcase and product tour",
                    tag: "Page",
                    keywords: "welcome landing tour product",
                    perform: function () { window.location.href = isAuthed ? "/welcome" : "/"; },
                },
                {
                    id: "nav-terms",
                    group: "Pages",
                    icon: "§",
                    title: "Terms & Conditions",
                    subtitle: "Usage guidelines and terms",
                    tag: "Legal",
                    keywords: "terms legal",
                    perform: function () { window.location.href = "/terms"; },
                },
                {
                    id: "nav-privacy",
                    group: "Pages",
                    icon: "◐",
                    title: "Privacy Policy",
                    subtitle: "How Spendly protects your data",
                    tag: "Legal",
                    keywords: "privacy security",
                    perform: function () { window.location.href = "/privacy"; },
                }
            );

            if (isAuthed) {
                items.push({
                    id: "nav-logout",
                    group: "Account",
                    icon: "↗",
                    title: "Log out",
                    subtitle: "Sign out of this Spendly session",
                    tag: "Session",
                    keywords: "logout signout exit",
                    perform: function () { window.location.href = "/logout"; },
                });
            }

            const activePref = normalizeThemePref(document.documentElement.getAttribute("data-theme-preference"));
            items.push(
                {
                    id: "theme-dark",
                    group: "Appearance",
                    icon: "◐",
                    title: "Theme: Dark mode",
                    subtitle: activePref === "dark" ? "Currently active" : "Deep slate fintech palette",
                    tag: activePref === "dark" ? "Active" : "Theme",
                    keywords: "dark mode theme night obsidian",
                    perform: function () { applyTheme("dark", { persist: true, animate: true }); },
                },
                {
                    id: "theme-light",
                    group: "Appearance",
                    icon: "☀",
                    title: "Theme: Light mode",
                    subtitle: activePref === "light" ? "Currently active" : "Warm paper daylight palette",
                    tag: activePref === "light" ? "Active" : "Theme",
                    keywords: "light mode theme day bright",
                    perform: function () { applyTheme("light", { persist: true, animate: true }); },
                },
                {
                    id: "theme-system",
                    group: "Appearance",
                    icon: "◎",
                    title: "Theme: Match System",
                    subtitle: activePref === "system" ? "Currently active" : "Follow your OS appearance",
                    tag: activePref === "system" ? "Active" : "Theme",
                    keywords: "system auto theme preference os",
                    perform: function () { applyTheme("system", { persist: true, animate: true }); },
                }
            );

            return items;
        }

        function collectCommands() {
            const extra = [];
            extraActionProviders.forEach(function (provider) {
                try {
                    const provided = provider();
                    if (Array.isArray(provided)) {
                        provided.forEach(function (item) {
                            if (item && item.title && typeof item.perform === "function") {
                                extra.push(item);
                            }
                        });
                    }
                } catch (_err) {
                    // Keep palette resilient if a page provider throws
                }
            });
            return extra.concat(buildDefaultCommands());
        }

        function createCommandIconSvg(item) {
            const svgNs = "http://www.w3.org/2000/svg";
            const id = (item && item.id) || "";
            const iconKey = (item && item.icon) || "";
            const svg = document.createElementNS(svgNs, "svg");
            svg.setAttribute("viewBox", "0 0 24 24");
            svg.setAttribute("aria-hidden", "true");

            function addShape(tag, attrs) {
                const node = document.createElementNS(svgNs, tag);
                Object.keys(attrs).forEach(function (k) {
                    node.setAttribute(k, attrs[k]);
                });
                svg.appendChild(node);
            }

            if (id === "nav-dashboard" || id === "nav-home" || iconKey === "⌂") {
                addShape("path", { d: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" });
            } else if (id === "nav-expenses" || id === "nav-transactions" || iconKey === "☰") {
                addShape("path", { d: "M4 6h16" });
                addShape("path", { d: "M4 12h16" });
                addShape("path", { d: "M4 18h10" });
            } else if (id === "nav-analytics" || iconKey === "◔") {
                addShape("path", { d: "M21.21 15.89A10 10 0 1 1 8 2.83" });
                addShape("path", { d: "M22 12A10 10 0 0 0 12 2v10z" });
            } else if (id === "nav-profile" || iconKey === "◈") {
                addShape("circle", { cx: "12", cy: "8", r: "4" });
                addShape("path", { d: "M4 20c1.8-3.8 5-5.5 8-5.5s6.2 1.7 8 5.5" });
            } else if (iconKey === "+") {
                addShape("path", { d: "M12 5v14" });
                addShape("path", { d: "M5 12h14" });
            } else if (iconKey === "↑") {
                addShape("path", { d: "M12 19V5" });
                addShape("path", { d: "m5 12 7-7 7 7" });
            } else if (iconKey === "₹") {
                addShape("path", { d: "M6 3h12" });
                addShape("path", { d: "M6 8h12" });
                addShape("path", { d: "M6 13l8.5 8" });
                addShape("path", { d: "M6 13h3a4 4 0 0 0 0-8" });
            } else if (iconKey === "⌕") {
                addShape("circle", { cx: "11", cy: "11", r: "7" });
                addShape("path", { d: "m20 20-3.5-3.5" });
            } else if (iconKey === "↺" || iconKey === "↻") {
                addShape("path", { d: "M21 12a9 9 0 1 1-3-6.7" });
                addShape("path", { d: "M21 3v6h-6" });
            } else if (iconKey === "◷" || iconKey === "▤") {
                addShape("rect", { x: "3", y: "4", width: "18", height: "17", rx: "3" });
                addShape("path", { d: "M8 2v4" });
                addShape("path", { d: "M16 2v4" });
                addShape("path", { d: "M3 10h18" });
            } else if (id === "theme-dark") {
                addShape("path", { d: "M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" });
            } else if (id === "theme-light" || iconKey === "☀") {
                addShape("circle", { cx: "12", cy: "12", r: "4" });
                addShape("path", { d: "M12 2v2" });
                addShape("path", { d: "M12 20v2" });
                addShape("path", { d: "m4.93 4.93 1.41 1.41" });
                addShape("path", { d: "m17.66 17.66 1.41 1.41" });
                addShape("path", { d: "M2 12h2" });
                addShape("path", { d: "M20 12h2" });
            } else if (id === "theme-system") {
                addShape("rect", { x: "3", y: "4", width: "18", height: "12", rx: "2" });
                addShape("path", { d: "M8 20h8" });
                addShape("path", { d: "M12 16v4" });
            } else if (id === "nav-privacy" || iconKey === "◐") {
                addShape("path", { d: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" });
            } else if (iconKey === "§") {
                addShape("path", { d: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" });
                addShape("path", { d: "M14 2v6h6" });
            } else if (iconKey === "↗" || iconKey === "→") {
                addShape("path", { d: "M5 12h14" });
                addShape("path", { d: "m13 6 6 6-6 6" });
            } else {
                addShape("circle", { cx: "12", cy: "12", r: "8" });
            }

            return svg;
        }

        function renderList(queryText) {
            const query = (queryText || "").trim().toLowerCase();
            const allItems = collectCommands();
            visibleItems = allItems.filter(function (item) {
                if (!query) return true;
                const haystack = [item.title, item.subtitle, item.group, item.tag, item.keywords]
                    .filter(Boolean)
                    .join(" ")
                    .toLowerCase();
                return query.split(/\s+/).every(function (token) {
                    return haystack.indexOf(token) !== -1;
                });
            });

            selectedIndex = Math.min(selectedIndex, Math.max(0, visibleItems.length - 1));
            resultsEl.innerHTML = "";

            if (!visibleItems.length) {
                const empty = document.createElement("div");
                empty.className = "cmd-palette-empty";
                empty.textContent = query
                    ? 'No matching commands for "' + queryText.trim() + '".'
                    : "No commands available.";
                resultsEl.appendChild(empty);
                return;
            }

            let lastGroup = null;
            visibleItems.forEach(function (item, idx) {
                const groupName = item.group || "Actions";
                if (groupName !== lastGroup) {
                    lastGroup = groupName;
                    const groupLabel = document.createElement("div");
                    groupLabel.className = "cmd-palette-group-label";
                    groupLabel.textContent = groupName;
                    resultsEl.appendChild(groupLabel);
                }

                const btn = document.createElement("button");
                btn.type = "button";
                btn.className = "cmd-palette-item" + (idx === selectedIndex ? " is-selected" : "");
                btn.setAttribute("role", "option");
                btn.setAttribute("aria-selected", idx === selectedIndex ? "true" : "false");
                btn.dataset.cmdIndex = String(idx);

                const main = document.createElement("span");
                main.className = "cmd-palette-item-main";

                const badge = document.createElement("span");
                badge.className = "cmd-palette-item-badge";
                badge.setAttribute("aria-hidden", "true");
                badge.appendChild(createCommandIconSvg(item));

                const textWrap = document.createElement("span");
                textWrap.className = "cmd-palette-item-text";

                const titleEl = document.createElement("span");
                titleEl.className = "cmd-palette-item-title";
                titleEl.textContent = item.title;
                textWrap.appendChild(titleEl);

                if (item.subtitle) {
                    const subEl = document.createElement("span");
                    subEl.className = "cmd-palette-item-sub";
                    subEl.textContent = item.subtitle;
                    textWrap.appendChild(subEl);
                }

                main.appendChild(badge);
                main.appendChild(textWrap);
                btn.appendChild(main);

                if (item.tag) {
                    const tagEl = document.createElement("span");
                    tagEl.className = "cmd-palette-item-tag";
                    tagEl.textContent = item.tag;
                    btn.appendChild(tagEl);
                }

                btn.addEventListener("mouseenter", function () {
                    if (selectedIndex === idx) return;
                    selectedIndex = idx;
                    syncSelectionClasses();
                });

                btn.addEventListener("click", function () {
                    executeItem(idx);
                });

                resultsEl.appendChild(btn);
            });
        }

        function syncSelectionClasses() {
            resultsEl.querySelectorAll(".cmd-palette-item").forEach(function (el) {
                const isSelected = Number(el.dataset.cmdIndex) === selectedIndex;
                el.classList.toggle("is-selected", isSelected);
                el.setAttribute("aria-selected", isSelected ? "true" : "false");
                if (isSelected) {
                    el.scrollIntoView({ block: "nearest" });
                }
            });
        }

        const controller = createModalController(modalEl, {
            onOpen: function () {
                inputEl.value = "";
                selectedIndex = 0;
                renderList("");
            },
        });

        function executeItem(idx) {
            const item = visibleItems[idx];
            if (!item || typeof item.perform !== "function") return;
            controller.close();
            window.setTimeout(function () {
                item.perform();
            }, 25);
        }

        inputEl.addEventListener("input", function () {
            selectedIndex = 0;
            renderList(inputEl.value);
        });

        inputEl.addEventListener("keydown", function (event) {
            if (!visibleItems.length) return;
            if (event.key === "ArrowDown") {
                event.preventDefault();
                selectedIndex = (selectedIndex + 1) % visibleItems.length;
                syncSelectionClasses();
            } else if (event.key === "ArrowUp") {
                event.preventDefault();
                selectedIndex = (selectedIndex - 1 + visibleItems.length) % visibleItems.length;
                syncSelectionClasses();
            } else if (event.key === "Enter") {
                event.preventDefault();
                executeItem(selectedIndex);
            }
        });

        if (triggerBtn) {
            triggerBtn.addEventListener("click", function () {
                controller.open();
            });
        }

        document.addEventListener("keydown", function (event) {
            if ((event.metaKey || event.ctrlKey) && !event.altKey && String(event.key).toLowerCase() === "k") {
                event.preventDefault();
                if (controller.isOpen()) {
                    controller.close();
                } else {
                    controller.open();
                }
            }
        });

        commandPaletteApi = {
            open: function () { controller.open(); },
            close: function () { controller.close(); },
            registerActions: function (provider) {
                if (typeof provider === "function") {
                    extraActionProviders.push(provider);
                }
            },
        };

        window.SpendlyCommandPalette = commandPaletteApi;
    }

    window.SpendlyMotion = {
        prefersReducedMotion: prefersReducedMotion,
        createModalController: createModalController,
        animateTextValue: animateTextValue,
        swapText: swapText,
        setDominantCategory: setDominantCategory,
        lockBodyScroll: lockBodyScroll,
        unlockBodyScroll: unlockBodyScroll,
        observeReveals: observeReveals,
        refreshScroll: function () {
            prepareStaggerGroups();
            observeReveals(document);
            if (scrollChoreographyController) {
                scrollChoreographyController.refresh();
            }
        },
    };

    function initNavbarAccountMenu() {
        const container = document.getElementById("navAccountMenu");
        const trigger = document.getElementById("navAccountMenuBtn");
        const dropdown = document.getElementById("navAccountDropdown");
        const mobileToggle = document.getElementById("navMobileToggle");
        const mobileDrawer = document.getElementById("navMobileDrawer");

        if (trigger && dropdown) {
            let isOpen = false;
            const setDropdownOpen = function (open) {
                isOpen = Boolean(open);
                trigger.setAttribute("aria-expanded", String(isOpen));
                if (isOpen) {
                    dropdown.hidden = false;
                    requestAnimationFrame(function () {
                        dropdown.classList.add("is-open");
                    });
                } else {
                    dropdown.classList.remove("is-open");
                    dropdown.hidden = true;
                }
            };

            trigger.addEventListener("click", function (event) {
                event.stopPropagation();
                setDropdownOpen(!isOpen);
            });

            document.addEventListener("click", function (event) {
                if (isOpen && container && !container.contains(event.target)) {
                    setDropdownOpen(false);
                }
            });

            document.addEventListener("keydown", function (event) {
                if (event.key === "Escape" && isOpen) {
                    setDropdownOpen(false);
                    trigger.focus();
                }
            });

            dropdown.addEventListener("click", function (event) {
                if (event.target.closest("a")) {
                    setDropdownOpen(false);
                }
            });
        }

        if (mobileToggle && mobileDrawer) {
            mobileToggle.addEventListener("click", function () {
                const nextOpen = mobileToggle.getAttribute("aria-expanded") !== "true";
                mobileToggle.setAttribute("aria-expanded", String(nextOpen));
                mobileDrawer.hidden = !nextOpen;
            });

            mobileDrawer.addEventListener("click", function (event) {
                if (event.target.closest("a")) {
                    mobileToggle.setAttribute("aria-expanded", "false");
                    mobileDrawer.hidden = true;
                }
            });
        }
    }

    function initPwaSupport() {
        const retryBtn = document.getElementById("offlineRetryBtn");
        if (retryBtn) {
            retryBtn.addEventListener("click", function () {
                window.location.reload();
            });
        }

        if ("serviceWorker" in navigator) {
            window.addEventListener("load", function () {
                try {
                    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(function () {});
                } catch (_err) {
                    /* Graceful no-op where service workers are restricted */
                }
            });
        }
    }

    document.addEventListener("DOMContentLoaded", function () {
        if (document.body && document.getElementById("mobileFabAddExpense")) {
            document.body.classList.add("has-mobile-fab");
        }
        const desktopDockAddBtn = document.getElementById("desktopDockAddExpenseBtn");
        if (desktopDockAddBtn && !document.getElementById("expenseFormModal")) {
            desktopDockAddBtn.addEventListener("click", function () {
                window.location.href = "/expenses?add_expense=1";
            });
        }
        initThemeSystem();
        initNavbarScroll();
        initNavbarAccountMenu();
        initPageTransitions();
        initTextReveals();
        initScrollReveals();
        initScrollChoreography();
        initCountUp();
        initForms();
        initCommandPalette();
        initPwaSupport();
    });
})();
