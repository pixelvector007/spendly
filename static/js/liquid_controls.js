(function () {
    "use strict";

    function clamp(val, min, max) {
        return Math.max(min, Math.min(max, val));
    }

    function prefersReducedMotion() {
        return Boolean(
            (window.SpendlyMotion &&
                typeof window.SpendlyMotion.prefersReducedMotion === "function" &&
                window.SpendlyMotion.prefersReducedMotion()) ||
                (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches)
        );
    }

    const MOBILE_TAP_ONLY_QUERY = "(max-width: 600px)";

    function matchesMobileTapQuery() {
        if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
        try {
            return Boolean(window.matchMedia(MOBILE_TAP_ONLY_QUERY).matches);
        } catch (_err) {
            return false;
        }
    }

    function isMobileTapOnlyControl(container) {
        if (!container || typeof container.getAttribute !== "function") return false;
        const flag = container.getAttribute("data-slider-mobile-tap");
        if (flag === null || (flag !== "" && flag !== "true" && flag !== "1")) return false;
        return matchesMobileTapQuery();
    }

    const controllers = new WeakMap();
    const allControllers = new Set();

    function createSliderController(container, userOptions) {
        const opts = Object.assign(
            {
                optionSelector: ".liquid-slider-option",
                activeClass: container.getAttribute("data-slider-active-class") || "",
                axis: container.getAttribute("data-slider-axis") || "auto",
                onSelect: null,
            },
            userOptions || {}
        );

        let pill = container.querySelector(".liquid-slider-pill");
        if (!pill) {
            pill = document.createElement("span");
            pill.className = "liquid-slider-pill";
            pill.setAttribute("aria-hidden", "true");
            container.insertBefore(pill, container.firstChild);
        }

        const state = {
            initialized: false,
            isDragging: false,
            gesturePending: false,
            hasMoved: false,
            pointerId: null,
            startClientX: 0,
            startClientY: 0,
            grabOffsetX: 0,
            activeIdx: -1,
            hoverIdx: -1,
            slots: [],
            isMultiRow: false,
            insideActive: false,
            lastClientX: 0,
            lastClientY: 0,
            lastHandledEvent: null,
            x: 0,
            y: 0,
            w: 0,
            h: 0,
            vx: 0,
            vy: 0,
            targetX: 0,
            targetY: 0,
            targetW: 0,
            targetH: 0,
            scale: 1,
            targetScale: 1,
            rafId: null,
            lastTs: 0,
            suppressClickUntil: 0,
            bypassClickOnce: false,
            destroyed: false,
        };

        function resolveActiveClass(optionEls) {
            if (opts.activeClass) return opts.activeClass;
            if (optionEls.some(function (el) { return el.classList.contains("is-selected"); })) {
                return "is-selected";
            }
            return "is-active";
        }

        function isOptionActive(el) {
            if (!el) return false;
            if (opts.activeClass) return el.classList.contains(opts.activeClass);
            return (
                el.classList.contains("is-active") ||
                el.classList.contains("is-selected") ||
                el.getAttribute("aria-pressed") === "true" ||
                el.getAttribute("aria-checked") === "true" ||
                el.getAttribute("aria-selected") === "true"
            );
        }

        function getOptionElements() {
            const nodes = Array.from(container.querySelectorAll(opts.optionSelector));
            return nodes.filter(function (el) {
                return el !== pill && !el.hidden && el.offsetWidth > 0 && el.offsetHeight > 0;
            });
        }

        let pillOptics = null;

        function ensurePillElement() {
            if (!pill || !container.contains(pill)) {
                if (pillOptics && typeof pillOptics.destroy === "function") {
                    pillOptics.destroy();
                }
                pillOptics = null;
                const existing = container.querySelector(".liquid-slider-pill");
                if (existing) {
                    pill = existing;
                } else {
                    if (!pill) {
                        pill = document.createElement("span");
                        pill.className = "liquid-slider-pill";
                        pill.setAttribute("aria-hidden", "true");
                    }
                    container.insertBefore(pill, container.firstChild);
                }
            }
            if (
                pill &&
                !pillOptics &&
                typeof window !== "undefined" &&
                window.SpendlyLiquidRangeSlider &&
                typeof window.SpendlyLiquidRangeSlider.enhancePill === "function"
            ) {
                pillOptics = window.SpendlyLiquidRangeSlider.enhancePill(pill);
            }
        }

        function measureSlots() {
            ensurePillElement();
            const optionEls = getOptionElements();
            const measured = [];
            let firstTop = null;
            let multiRow = false;

            optionEls.forEach(function (el) {
                el.setAttribute("draggable", "false");
                const left = el.offsetLeft;
                const top = el.offsetTop;
                const width = el.offsetWidth;
                const height = el.offsetHeight;
                if (width <= 0 || height <= 0) return;

                if (firstTop === null) {
                    firstTop = top;
                } else if (Math.abs(top - firstTop) > Math.max(8, height * 0.45)) {
                    multiRow = true;
                }

                measured.push({
                    el: el,
                    left: left,
                    top: top,
                    width: width,
                    height: height,
                    centerX: left + width / 2,
                    centerY: top + height / 2,
                });
            });

            state.slots = measured;
            state.isMultiRow = opts.axis === "2d" ? true : (opts.axis === "x" ? false : multiRow);
            container.classList.toggle("is-multi-row", state.isMultiRow);

            const foundActive = measured.findIndex(function (s) {
                return isOptionActive(s.el);
            });
            state.activeIdx = foundActive;
        }

        function keepOptionVisible(el, immediate) {
            if (!el || state.isMultiRow) return;
            const maxScroll = Math.max(0, container.scrollWidth - container.clientWidth);
            if (maxScroll <= 1) return;

            const pad = 12;
            const left = el.offsetLeft;
            const right = left + el.offsetWidth;
            const viewLeft = container.scrollLeft;
            const viewRight = viewLeft + container.clientWidth;

            let nextScroll = viewLeft;
            if (left - pad < viewLeft) {
                nextScroll = Math.max(0, left - pad);
            } else if (right + pad > viewRight) {
                nextScroll = Math.min(maxScroll, right + pad - container.clientWidth);
            } else {
                return;
            }

            if (immediate || prefersReducedMotion() || typeof container.scrollTo !== "function") {
                container.scrollLeft = nextScroll;
            } else {
                container.scrollTo({ left: nextScroll, behavior: "smooth" });
            }
        }

        function renderPill() {
            if (!state.slots.length || state.w <= 0 || state.h <= 0) {
                pill.classList.remove("is-ready");
                container.classList.remove("has-sliding-pill");
                return;
            }

            const reduced = prefersReducedMotion();
            const scale = reduced ? 1 : state.scale;
            const leftPx = state.x - state.w / 2;
            const topPx = state.y - state.h / 2;
            const speed = reduced ? 0 : Math.hypot(state.vx, state.vy);
            const stretchAmt = reduced ? 0 : clamp(speed / 2400, 0, 0.14);
            const sx = scale * (1 + (Math.abs(state.vx) >= Math.abs(state.vy) ? stretchAmt : -stretchAmt * 0.45));
            const sy = scale * (1 + (Math.abs(state.vy) > Math.abs(state.vx) ? stretchAmt : -stretchAmt * 0.45));

            pill.style.width = state.w.toFixed(2) + "px";
            pill.style.height = state.h.toFixed(2) + "px";
            pill.style.transform =
                "translate3d(" + leftPx.toFixed(2) + "px, " + topPx.toFixed(2) + "px, 0) scale(" + sx.toFixed(4) + ", " + sy.toFixed(4) + ")";

            if (pillOptics && typeof pillOptics.setMotion === "function") {
                pillOptics.setMotion(speed, state.isDragging);
            }

            pill.classList.add("is-ready");
            pill.classList.toggle("is-grabbing", state.isDragging);
            container.classList.add("has-sliding-pill");

            state.slots.forEach(function (slot, idx) {
                slot.el.classList.toggle("is-drag-target", state.isDragging && state.hoverIdx === idx);
            });
        }

        function stopLoop() {
            if (state.rafId && window.cancelAnimationFrame) {
                window.cancelAnimationFrame(state.rafId);
            }
            state.rafId = null;
            state.lastTs = 0;
        }

        function stepPhysics(ts) {
            if (state.destroyed) {
                stopLoop();
                return;
            }

            if (!state.lastTs) state.lastTs = ts;
            const rawDt = Math.min(0.05, Math.max(0.001, (ts - state.lastTs) / 1000));
            state.lastTs = ts;

            if (prefersReducedMotion()) {
                state.x = state.targetX;
                state.y = state.targetY;
                state.w = state.targetW;
                state.h = state.targetH;
                state.vx = 0;
                state.vy = 0;
                state.scale = 1;
                state.targetScale = 1;
                renderPill();
                stopLoop();
                return;
            }

            if (state.isDragging) {
                const panned = panContainerWhileDragging(state.lastClientX, rawDt);
                if (panned) {
                    const coords = getLocalCoords(state.lastClientX, state.lastClientY);
                    const nearestIdx = findNearestSlotIdx(coords.x - state.grabOffsetX, coords.y);
                    const nearestSlot = state.slots[nearestIdx];
                    if (nearestSlot) {
                        state.hoverIdx = nearestIdx;
                        state.targetW = nearestSlot.width;
                        state.targetH = nearestSlot.height;
                        state.targetY = nearestSlot.centerY;
                        const firstSlot = state.slots[0];
                        const lastSlot = state.slots[state.slots.length - 1];
                        if (!state.isMultiRow && firstSlot && lastSlot) {
                            state.targetX = clamp(coords.x - state.grabOffsetX, firstSlot.centerX, lastSlot.centerX);
                        }
                    }
                }
                const followAlpha = 1 - Math.exp(-36 * rawDt);
                const prevX = state.x;
                const prevY = state.y;
                state.x += (state.targetX - state.x) * followAlpha;
                state.y += (state.targetY - state.y) * followAlpha;
                state.w += (state.targetW - state.w) * followAlpha;
                state.h += (state.targetH - state.h) * followAlpha;
                state.vx = (state.x - prevX) / rawDt;
                state.vy = (state.y - prevY) / rawDt;

                const scaleAlpha = 1 - Math.exp(-24 * rawDt);
                state.scale += (state.targetScale - state.scale) * scaleAlpha;
            } else {
                const steps = Math.max(1, Math.ceil(rawDt / 0.004));
                const subDt = rawDt / steps;
                const stiffness = 440;
                const damping = 42;

                for (let s = 0; s < steps; s += 1) {
                    const fx = (state.targetX - state.x) * stiffness - state.vx * damping;
                    const fy = (state.targetY - state.y) * stiffness - state.vy * damping;
                    state.vx += fx * subDt;
                    state.vy += fy * subDt;
                    state.x += state.vx * subDt;
                    state.y += state.vy * subDt;
                }

                const sizeAlpha = 1 - Math.exp(-28 * rawDt);
                state.w += (state.targetW - state.w) * sizeAlpha;
                state.h += (state.targetH - state.h) * sizeAlpha;
                state.scale += (1 - state.scale) * sizeAlpha;
            }

            renderPill();

            const posSettled =
                Math.abs(state.targetX - state.x) < 0.08 &&
                Math.abs(state.targetY - state.y) < 0.08;
            const sizeSettled =
                Math.abs(state.targetW - state.w) < 0.08 &&
                Math.abs(state.targetH - state.h) < 0.08;
            const velSettled = !state.isDragging && Math.abs(state.vx) < 1.5 && Math.abs(state.vy) < 1.5;
            const scaleSettled = Math.abs(state.targetScale - state.scale) < 0.001;

            if (state.isDragging && posSettled && sizeSettled && scaleSettled) {
                state.x = state.targetX;
                state.y = state.targetY;
                state.w = state.targetW;
                state.h = state.targetH;
                state.vx = 0;
                state.vy = 0;
                state.scale = state.targetScale;
                renderPill();
                stopLoop();
                return;
            }

            if (!state.isDragging && posSettled && velSettled && sizeSettled && scaleSettled) {
                state.x = state.targetX;
                state.y = state.targetY;
                state.w = state.targetW;
                state.h = state.targetH;
                state.vx = 0;
                state.vy = 0;
                state.scale = 1;
                renderPill();
                stopLoop();
                return;
            }

            state.rafId = window.requestAnimationFrame(stepPhysics);
        }

        function ensureLoop() {
            if (!state.rafId && window.requestAnimationFrame) {
                state.lastTs = 0;
                state.rafId = window.requestAnimationFrame(stepPhysics);
            }
        }

        function setTargetToSlot(slot, immediate) {
            if (!slot) {
                pill.classList.remove("is-ready");
                return;
            }

            state.targetX = slot.centerX;
            state.targetY = slot.centerY;
            state.targetW = slot.width;
            state.targetH = slot.height;

            if (!state.initialized || immediate || prefersReducedMotion()) {
                stopLoop();
                state.x = slot.centerX;
                state.y = slot.centerY;
                state.w = slot.width;
                state.h = slot.height;
                state.vx = 0;
                state.vy = 0;
                state.scale = 1;
                state.targetScale = 1;
                state.initialized = true;
                renderPill();
            } else {
                ensureLoop();
            }
        }

        function sync(immediate) {
            if (isTapOnlyMode()) {
                clearSliderVisualState();
                return;
            }
            measureSlots();
            if (!state.slots.length || state.activeIdx < 0) {
                stopLoop();
                pill.classList.remove("is-ready");
                return;
            }
            const activeSlot = state.slots[state.activeIdx];
            setTargetToSlot(activeSlot, immediate);
            keepOptionVisible(activeSlot.el, immediate);
        }

        function getLocalCoords(clientX, clientY) {
            const rect = container.getBoundingClientRect();
            const originLeft = rect.left + (container.clientLeft || 0);
            const originTop = rect.top + (container.clientTop || 0);
            const scaleX = rect.width ? (container.clientWidth / rect.width) : 1;
            const scaleY = rect.height ? (container.clientHeight / rect.height) : 1;
            return {
                x: (clientX - originLeft) * scaleX + (container.scrollLeft || 0),
                y: (clientY - originTop) * scaleY + (container.scrollTop || 0),
            };
        }

        function findNearestSlotIdx(localX, localY) {
            let bestIdx = 0;
            let bestScore = Infinity;
            state.slots.forEach(function (slot, idx) {
                const dx = localX - slot.centerX;
                const dy = state.isMultiRow ? (localY - slot.centerY) * 1.45 : 0;
                const score = dx * dx + dy * dy;
                if (score < bestScore) {
                    bestScore = score;
                    bestIdx = idx;
                }
            });
            return bestIdx;
        }

        function panContainerWhileDragging(clientX, dtSec) {
            if (state.isMultiRow) return false;
            const maxScroll = Math.max(0, container.scrollWidth - container.clientWidth);
            if (maxScroll <= 1) return false;
            const rect = container.getBoundingClientRect();
            const edgeZone = Math.min(20, Math.max(12, Math.round(rect.width * 0.06)));
            const stepPx = dtSec ? clamp(260 * dtSec, 2, 16) : 10;
            const prevScroll = container.scrollLeft;
            if (clientX < rect.left + edgeZone && prevScroll > 0) {
                container.scrollLeft = Math.max(0, prevScroll - stepPx);
                return container.scrollLeft !== prevScroll;
            }
            if (clientX > rect.right - edgeZone && prevScroll < maxScroll) {
                container.scrollLeft = Math.min(maxScroll, prevScroll + stepPx);
                return container.scrollLeft !== prevScroll;
            }
            return false;
        }

        function releasePointer() {
            if (typeof container.releasePointerCapture === "function" && state.pointerId !== null) {
                try {
                    if (container.hasPointerCapture && container.hasPointerCapture(state.pointerId)) {
                        container.releasePointerCapture(state.pointerId);
                    }
                } catch (_err) {
                    /* Ignore synthetic pointer cleanup edge cases */
                }
            }
        }

        function unbindWindowTracking() {
            if (typeof window.removeEventListener !== "function") return;
            window.removeEventListener("pointermove", onPointerMove);
            window.removeEventListener("pointerup", onWindowPointerUp);
            window.removeEventListener("pointercancel", onWindowPointerCancel);
            window.removeEventListener("touchmove", onTouchMove);
        }

        function bindWindowTracking() {
            if (typeof window.addEventListener !== "function") return;
            unbindWindowTracking();
            window.addEventListener("pointermove", onPointerMove);
            window.addEventListener("pointerup", onWindowPointerUp);
            window.addEventListener("pointercancel", onWindowPointerCancel);
            window.addEventListener("touchmove", onTouchMove, { passive: false });
        }

        function resetGestureClasses() {
            container.classList.remove("is-dragging");
            pill.classList.remove("is-grabbing");
            state.slots.forEach(function (s) {
                s.el.classList.remove("is-drag-target");
            });
        }

        function isTapOnlyMode() {
            return isMobileTapOnlyControl(container);
        }

        function clearSliderVisualState() {
            stopLoop();
            releasePointer();
            unbindWindowTracking();
            state.gesturePending = false;
            state.isDragging = false;
            state.hasMoved = false;
            state.pointerId = null;
            state.insideActive = false;
            state.hoverIdx = -1;
            state.targetScale = 1;
            resetGestureClasses();
            pill.classList.remove("is-ready", "is-grabbing");
            container.classList.remove("has-sliding-pill", "is-dragging");
        }

        function abortGesture() {
            releasePointer();
            unbindWindowTracking();
            state.gesturePending = false;
            state.isDragging = false;
            state.hasMoved = false;
            state.pointerId = null;
            state.insideActive = false;
            state.hoverIdx = -1;
            state.targetScale = 1;
            resetGestureClasses();
            sync(false);
        }

        function onTouchMove(event) {
            if (state.isDragging && event && event.cancelable && typeof event.preventDefault === "function") {
                event.preventDefault();
            }
        }

        function onWindowPointerUp(event) {
            finishGesture(event, false);
        }

        function onWindowPointerCancel(event) {
            finishGesture(event, true);
        }

        function onPointerDown(event) {
            if (isTapOnlyMode()) return;
            if (event.button !== undefined && event.button !== 0) return;

            measureSlots();
            if (state.slots.length < 2) return;

            const coords = getLocalCoords(event.clientX, event.clientY);
            const activeSlot = state.activeIdx >= 0 ? state.slots[state.activeIdx] : state.slots[0];
            const insideActive =
                coords.x >= activeSlot.left - 4 &&
                coords.x <= activeSlot.left + activeSlot.width + 4 &&
                coords.y >= activeSlot.top - 4 &&
                coords.y <= activeSlot.top + activeSlot.height + 4;

            state.gesturePending = true;
            state.isDragging = false;
            state.hasMoved = false;
            state.pointerId = event.pointerId !== undefined ? event.pointerId : null;
            state.insideActive = insideActive;
            state.startClientX = event.clientX;
            state.startClientY = event.clientY;
            state.lastClientX = event.clientX;
            state.lastClientY = event.clientY;
            state.lastHandledEvent = event;
            state.grabOffsetX = insideActive ? clamp(coords.x - state.x, -activeSlot.width / 2, activeSlot.width / 2) : 0;
            bindWindowTracking();
        }

        function updateDragTarget(clientX, clientY) {
            panContainerWhileDragging(clientX);
            const coords = getLocalCoords(clientX, clientY);
            const nearestIdx = findNearestSlotIdx(coords.x - state.grabOffsetX, coords.y);
            const nearestSlot = state.slots[nearestIdx];

            state.hoverIdx = nearestIdx;
            state.targetW = nearestSlot.width;
            state.targetH = nearestSlot.height;
            state.targetY = nearestSlot.centerY;

            const firstSlot = state.slots[0];
            const lastSlot = state.slots[state.slots.length - 1];
            if (state.isMultiRow) {
                const rowSlots = state.slots.filter(function (s) {
                    return Math.abs(s.top - nearestSlot.top) <= 8;
                });
                const rowFirst = rowSlots.length ? rowSlots[0] : nearestSlot;
                const rowLast = rowSlots.length ? rowSlots[rowSlots.length - 1] : nearestSlot;
                state.targetX = clamp(coords.x - state.grabOffsetX, rowFirst.centerX, rowLast.centerX);
            } else {
                const minCenter = firstSlot.centerX;
                const maxCenter = lastSlot.centerX;
                state.targetX = clamp(coords.x - state.grabOffsetX, minCenter, maxCenter);
            }

            ensureLoop();
        }

        function onPointerMove(event) {
            if (event && event === state.lastHandledEvent) return;
            state.lastHandledEvent = event || null;
            if (!state.gesturePending && !state.isDragging) return;
            if (state.pointerId !== null && event.pointerId !== undefined && event.pointerId !== state.pointerId) {
                return;
            }
            if (event.pointerType === "mouse" && event.buttons === 0) {
                finishGesture(event, false);
                return;
            }

            state.lastClientX = event.clientX;
            state.lastClientY = event.clientY;
            const dx = event.clientX - state.startClientX;
            const dy = event.clientY - state.startClientY;

            if (!state.isDragging) {
                const absX = Math.abs(dx);
                const absY = Math.abs(dy);
                const isTouchLike = event.pointerType === "touch" || event.pointerType === "pen";
                if (isTouchLike) {
                    const singleRowTouchScroll = !state.isMultiRow && absY > 7 && absY > absX * 1.1;
                    const multiRowTouchScroll =
                        state.isMultiRow &&
                        ((!state.insideActive && absY > 7 && absY > absX * 1.3) ||
                         (opts.axis === "auto" && absY > 7 && absY > absX * 1.3));
                    if (singleRowTouchScroll || multiRowTouchScroll) {
                        /* Vertical swipe intended for page scroll: abort immediately */
                        unbindWindowTracking();
                        state.gesturePending = false;
                        state.pointerId = null;
                        state.insideActive = false;
                        return;
                    }
                }
                const movedEnough = (state.isMultiRow || !isTouchLike)
                    ? (absX > 5 || absY > 5)
                    : (absX > 5 && absX >= absY * 0.95);
                if (!movedEnough) return;

                state.isDragging = true;
                state.hasMoved = true;
                state.targetScale = 1.03;
                container.classList.add("is-dragging");
                pill.classList.add("is-grabbing");

                if (typeof container.setPointerCapture === "function" && state.pointerId !== null) {
                    try {
                        container.setPointerCapture(state.pointerId);
                    } catch (_err) {
                        /* Ignore if synthetic event lacks capture handle */
                    }
                }
            }

            if (typeof event.preventDefault === "function" && event.cancelable) {
                event.preventDefault();
            }
            updateDragTarget(event.clientX, event.clientY);
        }

        function commitSelection(targetIdx) {
            const slot = state.slots[targetIdx];
            if (!slot) return;
            const targetEl = slot.el;
            const activeCls = resolveActiveClass(state.slots.map(function (s) { return s.el; }));

            state.slots.forEach(function (s, idx) {
                const match = idx === targetIdx;
                s.el.classList.toggle(activeCls, match);
                if (s.el.hasAttribute("aria-pressed")) {
                    s.el.setAttribute("aria-pressed", match ? "true" : "false");
                }
                if (s.el.hasAttribute("aria-checked")) {
                    s.el.setAttribute("aria-checked", match ? "true" : "false");
                }
                if (s.el.hasAttribute("aria-selected")) {
                    s.el.setAttribute("aria-selected", match ? "true" : "false");
                }
            });

            state.activeIdx = targetIdx;
            setTargetToSlot(slot, false);
            keepOptionVisible(targetEl, false);

            if (typeof opts.onSelect === "function") {
                opts.onSelect(targetEl, targetIdx);
            } else {
                state.bypassClickOnce = true;
                targetEl.click();
                state.bypassClickOnce = false;
            }
        }

        function finishGesture(event, cancelled) {
            if (event && event === state.lastHandledEvent) return;
            if (event) state.lastHandledEvent = event;
            if (!state.gesturePending && !state.isDragging) return;
            if (event && state.pointerId !== null && event.pointerId !== undefined && event.pointerId !== state.pointerId) {
                return;
            }

            const dragged = state.isDragging && state.hasMoved;
            const pointerTarget = event ? event.target : null;
            state.gesturePending = false;
            state.isDragging = false;
            state.hasMoved = false;
            unbindWindowTracking();
            releasePointer();

            state.pointerId = null;
            state.insideActive = false;
            state.targetScale = 1;

            if (!dragged) {
                resetGestureClasses();
                if (!cancelled && event && typeof event.clientX === "number" && (pointerTarget === container || pointerTarget === pill)) {
                    const clickCoords = getLocalCoords(event.clientX, event.clientY);
                    const clickDestIdx = findNearestSlotIdx(clickCoords.x, clickCoords.y);
                    if (clickDestIdx >= 0 && state.slots[clickDestIdx]) {
                        state.suppressClickUntil = performance.now() + 140;
                        commitSelection(clickDestIdx);
                    }
                }
                return;
            }

            state.suppressClickUntil = performance.now() + 140;

            let destIdx = state.activeIdx;
            if (!cancelled) {
                if (event && typeof event.clientX === "number" && typeof event.clientY === "number") {
                    const coords = getLocalCoords(event.clientX, event.clientY);
                    destIdx = findNearestSlotIdx(coords.x - state.grabOffsetX, coords.y);
                } else if (state.hoverIdx >= 0) {
                    destIdx = state.hoverIdx;
                }
            }

            state.hoverIdx = -1;
            resetGestureClasses();

            if (cancelled || destIdx < 0 || !state.slots[destIdx]) {
                sync(false);
                return;
            }

            state.vx *= 0.25;
            state.vy *= 0.25;
            commitSelection(destIdx);
        }

        function onCaptureClick(event) {
            if (state.bypassClickOnce || isTapOnlyMode()) return;
            if (performance.now() < state.suppressClickUntil) {
                state.suppressClickUntil = 0;
                event.preventDefault();
                event.stopPropagation();
                return;
            }
            const optionEl = event.target.closest(opts.optionSelector);
            if (!optionEl || !container.contains(optionEl) || optionEl === pill) return;
            window.requestAnimationFrame(function () {
                if (!state.isDragging) sync(false);
            });
        }

        function onDragStart(event) {
            event.preventDefault();
        }

        function onWindowBlur() {
            if (state.gesturePending || state.isDragging) {
                abortGesture();
            }
        }

        container.addEventListener("pointerdown", onPointerDown);
        container.addEventListener("pointermove", onPointerMove);
        container.addEventListener("touchmove", onTouchMove, { passive: false });
        container.addEventListener("pointerup", function (event) {
            finishGesture(event, false);
        });
        container.addEventListener("pointercancel", function (event) {
            finishGesture(event, true);
        });
        container.addEventListener("lostpointercapture", function (event) {
            /* Touch implicit-capture transfer fires lostpointercapture on child/container mid-drag;
               window-level pointerup/pointercancel handles real release reliably without premature abort. */
            if (event && event.pointerType === "touch") return;
            if (event && event.target !== container) return;
            if (state.isDragging) finishGesture(event, false);
        });
        container.addEventListener("click", onCaptureClick, true);
        container.addEventListener("dragstart", onDragStart);
        window.addEventListener("blur", onWindowBlur);

        let resizeObserver = null;
        if ("ResizeObserver" in window) {
            resizeObserver = new ResizeObserver(function () {
                if (!state.isDragging) sync(true);
            });
            resizeObserver.observe(container);
        } else {
            window.addEventListener("resize", function () {
                if (!state.isDragging) sync(true);
            });
        }

        let lastObservedSig = "";
        function computeSnapshotSignature() {
            const optionEls = getOptionElements();
            const activeIdx = optionEls.findIndex(function (el) {
                return isOptionActive(el);
            });
            return optionEls.length + ":" + activeIdx;
        }

        let mutationObserver = null;
        if ("MutationObserver" in window) {
            lastObservedSig = computeSnapshotSignature();
            mutationObserver = new MutationObserver(function (records) {
                if (state.isDragging) return;
                const childChanged = records.some(function (r) {
                    return r.type === "childList" && r.target !== pill;
                });
                const nextSig = computeSnapshotSignature();
                if (!childChanged && nextSig === lastObservedSig) {
                    return;
                }
                lastObservedSig = nextSig;
                sync(childChanged);
            });
            mutationObserver.observe(container, {
                subtree: true,
                childList: true,
                attributes: true,
                attributeFilter: ["class", "aria-pressed", "aria-checked", "aria-selected", "hidden"],
            });
        }

        sync(true);

        const controller = {
            sync: sync,
            refresh: function () {
                sync(true);
            },
            getState: function () {
                return {
                    isDragging: state.isDragging,
                    activeIdx: state.activeIdx,
                    x: state.x,
                    y: state.y,
                    w: state.w,
                    h: state.h,
                    slotCount: state.slots.length,
                    isReady: pill.classList.contains("is-ready"),
                };
            },
            setOnSelect: function (fn) {
                opts.onSelect = typeof fn === "function" ? fn : null;
            },
            destroy: function () {
                state.destroyed = true;
                stopLoop();
                unbindWindowTracking();
                if (resizeObserver) resizeObserver.disconnect();
                if (mutationObserver) mutationObserver.disconnect();
                if (pillOptics && typeof pillOptics.destroy === "function") {
                    pillOptics.destroy();
                    pillOptics = null;
                }
                if (typeof window.removeEventListener === "function") {
                    window.removeEventListener("blur", onWindowBlur);
                }
                controllers.delete(container);
                allControllers.delete(controller);
            },
        };

        controllers.set(container, controller);
        allControllers.add(controller);
        return controller;
    }

    function attach(container, options) {
        if (!container) return null;
        const existing = controllers.get(container);
        if (existing) {
            if (options && typeof options.onSelect === "function") {
                existing.setOnSelect(options.onSelect);
            }
            existing.refresh();
            return existing;
        }
        return createSliderController(container, options);
    }

    const rangeControllers = new WeakMap();
    const allRangeControllers = new Set();

    function countDecimals(num) {
        const s = String(num);
        const idx = s.indexOf(".");
        return idx >= 0 ? s.length - idx - 1 : 0;
    }

    function enhanceRangeSlider(inputEl) {
        if (!inputEl) return null;
        if (
            typeof window !== "undefined" &&
            window.SpendlyLiquidRangeSlider &&
            typeof window.SpendlyLiquidRangeSlider.enhanceInput === "function"
        ) {
            const liquidCtrl = window.SpendlyLiquidRangeSlider.enhanceInput(inputEl);
            if (liquidCtrl) {
                rangeControllers.set(inputEl, liquidCtrl);
                allRangeControllers.add(liquidCtrl);
                return liquidCtrl;
            }
        }
        const existing = rangeControllers.get(inputEl);
        if (existing) {
            existing.sync();
            return existing;
        }

        const rangeState = {
            scrubbing: false,
            pointerId: null,
            startValue: "",
            lastEvent: null,
        };

        function getBounds() {
            const min = Number.isFinite(parseFloat(inputEl.min)) ? parseFloat(inputEl.min) : 0;
            const max = Number.isFinite(parseFloat(inputEl.max)) ? parseFloat(inputEl.max) : 100;
            const rawStep = parseFloat(inputEl.step);
            const step = (Number.isFinite(rawStep) && rawStep > 0) ? rawStep : 1;
            return { min: min, max: max > min ? max : min + 1, step: step };
        }

        function syncProgress() {
            const bounds = getBounds();
            const val = clamp(Number.isFinite(parseFloat(inputEl.value)) ? parseFloat(inputEl.value) : bounds.min, bounds.min, bounds.max);
            const pct = ((val - bounds.min) / (bounds.max - bounds.min)) * 100;
            inputEl.style.setProperty("--range-pct", clamp(pct, 0, 100).toFixed(2) + "%");
        }

        function applyClientX(clientX, dispatchInput) {
            if (inputEl.disabled) return false;
            const rect = inputEl.getBoundingClientRect();
            if (!rect || !rect.width) return false;
            const bounds = getBounds();
            const thumbRadius = Math.min(13, rect.width * 0.08);
            const usable = Math.max(1, rect.width - thumbRadius * 2);
            const ratio = clamp((clientX - (rect.left + thumbRadius)) / usable, 0, 1);
            const raw = bounds.min + ratio * (bounds.max - bounds.min);
            const snapped = bounds.min + Math.round((raw - bounds.min) / bounds.step) * bounds.step;
            const clamped = clamp(snapped, bounds.min, bounds.max);
            const decimals = countDecimals(bounds.step);
            const formatted = decimals > 0 ? clamped.toFixed(decimals) : String(Math.round(clamped));

            if (inputEl.value !== formatted) {
                inputEl.value = formatted;
                syncProgress();
                if (dispatchInput && typeof inputEl.dispatchEvent === "function" && typeof Event === "function") {
                    inputEl.dispatchEvent(new Event("input", { bubbles: true }));
                }
                return true;
            }
            syncProgress();
            return false;
        }

        function unbindRangeWindow() {
            if (typeof window.removeEventListener !== "function") return;
            window.removeEventListener("pointermove", onRangePointerMove);
            window.removeEventListener("pointerup", onRangePointerEnd);
            window.removeEventListener("pointercancel", onRangePointerCancel);
            window.removeEventListener("touchmove", onRangeTouchMove);
        }

        function bindRangeWindow() {
            if (typeof window.addEventListener !== "function") return;
            unbindRangeWindow();
            window.addEventListener("pointermove", onRangePointerMove);
            window.addEventListener("pointerup", onRangePointerEnd);
            window.addEventListener("pointercancel", onRangePointerCancel);
            window.addEventListener("touchmove", onRangeTouchMove, { passive: false });
        }

        function onRangeTouchMove(event) {
            if (rangeState.scrubbing && event && event.cancelable && typeof event.preventDefault === "function") {
                event.preventDefault();
            }
        }

        function onRangePointerDown(event) {
            if (inputEl.disabled) return;
            if (event.button !== undefined && event.button !== 0) return;

            rangeState.scrubbing = true;
            rangeState.pointerId = event.pointerId !== undefined ? event.pointerId : null;
            rangeState.startValue = inputEl.value;
            rangeState.lastEvent = event;
            inputEl.classList.add("is-scrubbing");

            if (typeof inputEl.setPointerCapture === "function" && rangeState.pointerId !== null) {
                try {
                    inputEl.setPointerCapture(rangeState.pointerId);
                } catch (_err) {
                    /* Optional in synthetic/non-capturing browsers */
                }
            }
            bindRangeWindow();
            if (typeof event.preventDefault === "function" && event.cancelable) {
                event.preventDefault();
            }
            applyClientX(event.clientX, true);
        }

        function onRangePointerMove(event) {
            if (event && event === rangeState.lastEvent) return;
            rangeState.lastEvent = event || null;
            if (!rangeState.scrubbing) return;
            if (rangeState.pointerId !== null && event.pointerId !== undefined && event.pointerId !== rangeState.pointerId) {
                return;
            }
            if (event.pointerType === "mouse" && event.buttons === 0) {
                stopScrub(event, false);
                return;
            }
            if (typeof event.preventDefault === "function" && event.cancelable) {
                event.preventDefault();
            }
            applyClientX(event.clientX, true);
        }

        function stopScrub(event, cancelled) {
            if (event && event === rangeState.lastEvent) return;
            if (event) rangeState.lastEvent = event;
            if (!rangeState.scrubbing) return;
            if (event && rangeState.pointerId !== null && event.pointerId !== undefined && event.pointerId !== rangeState.pointerId) {
                return;
            }

            if (typeof inputEl.releasePointerCapture === "function" && rangeState.pointerId !== null) {
                try {
                    if (inputEl.hasPointerCapture && inputEl.hasPointerCapture(rangeState.pointerId)) {
                        inputEl.releasePointerCapture(rangeState.pointerId);
                    }
                } catch (_err) {
                    /* Ignore cleanup error */
                }
            }

            unbindRangeWindow();
            rangeState.scrubbing = false;
            rangeState.pointerId = null;
            inputEl.classList.remove("is-scrubbing");

            if (!cancelled && event && typeof event.clientX === "number") {
                applyClientX(event.clientX, true);
            }
            if (inputEl.value !== rangeState.startValue && typeof inputEl.dispatchEvent === "function" && typeof Event === "function") {
                inputEl.dispatchEvent(new Event("change", { bubbles: true }));
            }
        }

        function onRangePointerEnd(event) {
            stopScrub(event, false);
        }

        function onRangePointerCancel(event) {
            stopScrub(event, true);
        }

        inputEl.addEventListener("pointerdown", onRangePointerDown);
        inputEl.addEventListener("pointermove", onRangePointerMove);
        inputEl.addEventListener("touchmove", onRangeTouchMove, { passive: false });
        inputEl.addEventListener("pointerup", onRangePointerEnd);
        inputEl.addEventListener("pointercancel", onRangePointerCancel);
        inputEl.addEventListener("lostpointercapture", function (event) {
            if (rangeState.scrubbing) stopScrub(event, false);
        });
        inputEl.addEventListener("input", syncProgress);
        inputEl.addEventListener("change", syncProgress);
        inputEl.addEventListener("spendly:range-sync", syncProgress);

        syncProgress();

        const ctrl = {
            sync: syncProgress,
            setFromClientX: function (clientX) {
                return applyClientX(clientX, true);
            },
        };
        rangeControllers.set(inputEl, ctrl);
        allRangeControllers.add(ctrl);
        return ctrl;
    }

    function initAllRanges() {
        const list = document.querySelectorAll('input[type="range"]');
        if (list && typeof list.forEach === "function") {
            list.forEach(function (el) {
                enhanceRangeSlider(el);
            });
        }
    }

    function initAll() {
        document.querySelectorAll("[data-liquid-slider]").forEach(function (el) {
            attach(el);
        });
        initAllRanges();
    }

    function syncAll(immediate) {
        allControllers.forEach(function (ctrl) {
            ctrl.sync(Boolean(immediate));
        });
        allRangeControllers.forEach(function (ctrl) {
            ctrl.sync();
        });
    }

    function bindMobileTapModeListener() {
        if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
        let mediaQuery;
        try {
            mediaQuery = window.matchMedia(MOBILE_TAP_ONLY_QUERY);
        } catch (_err) {
            return;
        }
        if (!mediaQuery) return;
        const onChange = function () {
            syncAll(true);
        };
        if (typeof mediaQuery.addEventListener === "function") {
            mediaQuery.addEventListener("change", onChange);
        } else if (typeof mediaQuery.addListener === "function") {
            mediaQuery.addListener(onChange);
        }
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initAll);
    } else {
        initAll();
    }

    bindMobileTapModeListener();

    window.addEventListener("load", function () {
        syncAll(true);
    });

    if (typeof document !== "undefined" && document.fonts && document.fonts.ready && typeof document.fonts.ready.then === "function") {
        document.fonts.ready.then(function () {
            syncAll(true);
        });
    }

    window.SpendlyLiquidSlider = {
        attach: attach,
        enhanceRange: enhanceRangeSlider,
        get: function (el) {
            return controllers.get(el) || null;
        },
        initAll: initAll,
        syncAll: syncAll,
    };
})();
