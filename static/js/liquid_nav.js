(function () {
    "use strict";

    function clamp(val, min, max) {
        return Math.max(min, Math.min(max, val));
    }

    function rubberBand(overshoot, maxGive) {
        const limit = maxGive || 14;
        const abs = Math.abs(overshoot);
        const damped = (abs * limit) / (abs + limit * 1.45);
        return overshoot < 0 ? -damped : damped;
    }

    function prefersReducedMotion() {
        return Boolean(
            (window.SpendlyMotion && typeof window.SpendlyMotion.prefersReducedMotion === "function" && window.SpendlyMotion.prefersReducedMotion()) ||
            (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches)
        );
    }

    function initLiquidDock() {
        const shell = document.getElementById("liquidDockShell");
        const dock = document.getElementById("liquidDock");
        const track = document.getElementById("liquidDockTrack");
        const itemsWrap = document.getElementById("liquidDockItems");
        const droplet = document.getElementById("liquidDroplet");
        const lensStrip = document.getElementById("liquidDropletLensStrip");

        if (!shell || !dock || !track || !itemsWrap || !droplet || !lensStrip) {
            return;
        }

        const items = Array.from(itemsWrap.querySelectorAll(".liquid-dock-item"));
        if (!items.length) return;

        /* Prevent native HTML anchor ghost drag from breaking pointer holds */
        items.forEach(function (item) {
            item.setAttribute("draggable", "false");
        });

        /* Maintain inert mirror strip inside the droplet lens without interfering with interactive items */
        function rebuildLensStrip() {
            lensStrip.innerHTML = "";
            items.forEach(function (item) {
                const clone = document.createElement("div");
                clone.className = "liquid-dock-lens-item";
                clone.setAttribute("aria-hidden", "true");
                const icon = item.querySelector(".liquid-dock-icon");
                const label = item.querySelector(".liquid-dock-label");
                if (icon) clone.appendChild(icon.cloneNode(true));
                if (label) clone.appendChild(label.cloneNode(true));
                lensStrip.appendChild(clone);
            });
        }
        rebuildLensStrip();

        let trackW = 0;
        let trackH = 0;
        let dropletW = 0;
        let dropletH = 0;
        let slots = [];

        function resolveInitialActiveIndex() {
            const path = window.location.pathname || "/";
            const hash = window.location.hash || "";

            if (hash) {
                const hashMatch = items.findIndex(function (el) {
                    return el.getAttribute("data-dock-path") === path && el.getAttribute("data-dock-hash") === hash;
                });
                if (hashMatch !== -1) return hashMatch;
            }

            const domActive = items.findIndex(function (el) {
                return el.classList.contains("is-active") || el.getAttribute("aria-current") === "page";
            });
            if (domActive !== -1) return domActive;

            const pathMatch = items.findIndex(function (el) {
                return el.getAttribute("data-dock-path") === path && !el.getAttribute("data-dock-hash");
            });
            return pathMatch !== -1 ? pathMatch : 0;
        }

        let activeIdx = resolveInitialActiveIndex();

        function syncActiveClasses(nextIdx) {
            activeIdx = clamp(nextIdx, 0, items.length - 1);
            items.forEach(function (el, idx) {
                const isCurr = idx === activeIdx;
                el.classList.toggle("is-active", isCurr);
                if (isCurr) {
                    el.setAttribute("aria-current", "page");
                } else {
                    el.removeAttribute("aria-current");
                }
            });
        }

        const state = {
            x: 0,
            vx: 0,
            targetX: 0,
            scale: 1,
            targetScale: 1,
            sheenX: 50,
            isDragging: false,
            hasMoved: false,
            hoverIdx: null,
            rafId: null,
            lastTs: 0,
            pointerId: null,
            startClientX: 0,
            startClientY: 0,
            grabOffset: 0,
            pressedOnDroplet: false,
            pressedIdx: activeIdx,
            suppressClickUntil: 0,
            navTimer: null,
            ignoreScrollUntil: 0,
            lastHandledEvent: null
        };

        /* Measure unscaled layout offsets directly so transforms never cause feedback jitter */
        function measureGeometry(preservePosition) {
            const nextW = track.clientWidth;
            const nextH = track.clientHeight;
            if (!nextW || !nextH) return;

            trackW = nextW;
            trackH = nextH;

            lensStrip.style.width = trackW + "px";
            lensStrip.style.height = trackH + "px";

            slots = items.map(function (el) {
                const left = el.offsetLeft;
                const width = el.offsetWidth;
                return {
                    el: el,
                    left: left,
                    width: width,
                    centerX: left + width / 2
                };
            });

            if (!slots.length || !slots[0].width) return;

            dropletW = slots[0].width;
            dropletH = trackH;
            droplet.style.width = dropletW.toFixed(2) + "px";
            droplet.style.height = dropletH.toFixed(2) + "px";

            const activeCenter = slots[activeIdx] ? slots[activeIdx].centerX : trackW / 2;
            if (!state.isDragging) {
                state.targetX = activeCenter;
            }
            if (!preservePosition && !state.isDragging) {
                state.x = activeCenter;
                state.vx = 0;
                state.scale = 1;
                state.targetScale = 1;
                state.sheenX = 50;
            }
            renderFrame();
        }

        function findNearestSlotIndex(localX) {
            let bestIdx = 0;
            let bestDist = Infinity;
            slots.forEach(function (slot, idx) {
                const d = Math.abs(localX - slot.centerX);
                if (d < bestDist) {
                    bestDist = d;
                    bestIdx = idx;
                }
            });
            return bestIdx;
        }

        function renderFrame() {
            if (!slots.length || !dropletW || !dropletH) return;

            const reduced = prefersReducedMotion();
            const scale = reduced ? 1 : state.scale;
            const leftPx = state.x - dropletW / 2;

            droplet.style.transform =
                "translate3d(" + leftPx.toFixed(2) + "px, 0px, 0) scale(" + scale.toFixed(4) + ")";
            droplet.style.setProperty("--droplet-sheen-x", state.sheenX.toFixed(1) + "%");

            const tx = dropletW / 2 - state.x;
            lensStrip.style.transform =
                "translate3d(" + tx.toFixed(2) + "px, 0px, 0)";

            slots.forEach(function (slot, idx) {
                slot.el.classList.toggle("is-target", state.isDragging && state.hoverIdx === idx);
            });
        }

        function stepPhysics(ts) {
            if (!state.lastTs) state.lastTs = ts;
            const rawDt = Math.min(0.05, Math.max(0.001, (ts - state.lastTs) / 1000));
            state.lastTs = ts;

            if (prefersReducedMotion()) {
                state.x = state.targetX;
                state.vx = 0;
                state.scale = 1;
                state.targetScale = 1;
                renderFrame();
                state.rafId = null;
                state.lastTs = 0;
                return;
            }

            if (state.isDragging) {
                /* Unconditionally stable exponential follow: zero numerical oscillation when held */
                const followAlpha = 1 - Math.exp(-34 * rawDt);
                const prevX = state.x;
                state.x += (state.targetX - state.x) * followAlpha;
                state.vx = (state.x - prevX) / rawDt;

                const scaleAlpha = 1 - Math.exp(-22 * rawDt);
                state.scale += (state.targetScale - state.scale) * scaleAlpha;
            } else {
                /* Fixed-timestep critically damped snap on release */
                const steps = Math.max(1, Math.ceil(rawDt / 0.004));
                const subDt = rawDt / steps;
                const stiffness = 360;
                const damping = 38; /* zeta ~= 1.0 (critically damped, no wobble) */

                for (let s = 0; s < steps; s += 1) {
                    const force = (state.targetX - state.x) * stiffness - state.vx * damping;
                    state.vx += force * subDt;
                    state.x += state.vx * subDt;
                }

                const scaleAlpha = 1 - Math.exp(-20 * rawDt);
                state.scale += (1 - state.scale) * scaleAlpha;
            }

            const speedDeadzone = Math.abs(state.vx) < 20 ? 0 : state.vx;
            const targetSheen = state.isDragging
                ? clamp(50 - speedDeadzone / 48, 26, 74)
                : 50;
            state.sheenX += (targetSheen - state.sheenX) * (1 - Math.exp(-14 * rawDt));

            renderFrame();

            const posSettled = Math.abs(state.targetX - state.x) < 0.08;
            const velSettled = !state.isDragging && Math.abs(state.vx) < 1.5;
            const scaleSettled = Math.abs(state.targetScale - state.scale) < 0.001;

            if (state.isDragging && posSettled && scaleSettled) {
                /* Lock exactly in place while finger/cursor holds stationary */
                state.x = state.targetX;
                state.vx = 0;
                state.scale = state.targetScale;
                renderFrame();
                state.rafId = null;
                state.lastTs = 0;
                return;
            }

            if (!state.isDragging && posSettled && velSettled && scaleSettled) {
                state.x = state.targetX;
                state.vx = 0;
                state.scale = 1;
                state.sheenX = 50;
                renderFrame();
                state.rafId = null;
                state.lastTs = 0;
                return;
            }

            state.rafId = window.requestAnimationFrame(stepPhysics);
        }

        function ensurePhysicsLoop() {
            if (!state.rafId) {
                state.lastTs = 0;
                state.rafId = window.requestAnimationFrame(stepPhysics);
            }
        }

        function navigateToItem(idx, animateSnap) {
            const targetEl = items[idx];
            if (!targetEl) return;

            const targetPath = targetEl.getAttribute("data-dock-path") || "/";
            const targetHash = targetEl.getAttribute("data-dock-hash") || "";
            const targetHref = targetEl.getAttribute("href") || targetPath;
            const currentPath = window.location.pathname || "/";

            syncActiveClasses(idx);
            if (slots[idx]) {
                state.targetX = slots[idx].centerX;
            }

            if (state.navTimer) {
                window.clearTimeout(state.navTimer);
                state.navTimer = null;
            }

            if (targetPath === currentPath) {
                state.ignoreScrollUntil = performance.now() + 850;
                shell.classList.remove("is-minimized");

                if (targetHash) {
                    const section = document.querySelector(targetHash);
                    if (section) {
                        section.scrollIntoView({
                            behavior: prefersReducedMotion() ? "auto" : "smooth",
                            block: "start"
                        });
                    }
                    if (window.history && typeof window.history.replaceState === "function") {
                        window.history.replaceState(null, "", targetPath + targetHash);
                    }
                } else {
                    window.scrollTo({
                        top: 0,
                        behavior: prefersReducedMotion() ? "auto" : "smooth"
                    });
                    if (window.history && typeof window.history.replaceState === "function") {
                        window.history.replaceState(null, "", targetPath);
                    }
                }
                ensurePhysicsLoop();
                return;
            }

            ensurePhysicsLoop();

            const mainContent = document.querySelector(".main-content");
            const delay = prefersReducedMotion() ? 0 : (animateSnap ? 170 : 120);

            if (delay === 0) {
                window.location.href = targetHref;
                return;
            }

            state.navTimer = window.setTimeout(function () {
                if (mainContent) {
                    mainContent.classList.add("is-leaving");
                }
                window.setTimeout(function () {
                    window.location.href = targetHref;
                }, 100);
            }, delay);
        }

        function getTrackRect() {
            return track.getBoundingClientRect();
        }

        function isInsideDropZone(clientX, clientY) {
            const dockRect = dock.getBoundingClientRect();
            return (
                clientX >= dockRect.left - 32 &&
                clientX <= dockRect.right + 32 &&
                clientY >= dockRect.top - 52 &&
                clientY <= dockRect.bottom + 52
            );
        }

        function unbindDockWindowTracking() {
            if (typeof window.removeEventListener !== "function") return;
            window.removeEventListener("pointermove", onPointerMove);
            window.removeEventListener("pointerup", onDockWindowPointerUp);
            window.removeEventListener("pointercancel", onDockWindowPointerCancel);
            window.removeEventListener("touchmove", onDockTouchMove);
        }

        function bindDockWindowTracking() {
            if (typeof window.addEventListener !== "function") return;
            unbindDockWindowTracking();
            window.addEventListener("pointermove", onPointerMove);
            window.addEventListener("pointerup", onDockWindowPointerUp);
            window.addEventListener("pointercancel", onDockWindowPointerCancel);
            window.addEventListener("touchmove", onDockTouchMove, { passive: false });
        }

        function onDockTouchMove(event) {
            if (state.isDragging && state.hasMoved && event && event.cancelable && typeof event.preventDefault === "function") {
                event.preventDefault();
            }
        }

        function onDockWindowPointerUp(event) {
            finishPointerGesture(event, false);
        }

        function onDockWindowPointerCancel(event) {
            finishPointerGesture(event, true);
        }

        function onPointerDown(event) {
            if (event.button !== undefined && event.button !== 0) return;
            if (state.navTimer) {
                window.clearTimeout(state.navTimer);
                state.navTimer = null;
            }

            if (!slots.length) {
                measureGeometry(false);
            }
            if (!slots.length) return;

            const rect = getTrackRect();
            const scaleRatio = rect.width ? (trackW / rect.width) : 1;
            const localX = (event.clientX - rect.left) * scaleRatio;
            const dropletHalf = dropletW / 2;
            const hitDroplet = localX >= state.x - dropletHalf - 4 && localX <= state.x + dropletHalf + 4;

            state.isDragging = true;
            state.hasMoved = false;
            state.pointerId = event.pointerId;
            state.startClientX = event.clientX;
            state.startClientY = event.clientY;
            state.pressedOnDroplet = hitDroplet;
            state.pressedIdx = findNearestSlotIndex(localX);
            state.grabOffset = hitDroplet ? clamp(localX - state.x, -dropletHalf, dropletHalf) : 0;
            state.targetScale = 1.03;
            state.hoverIdx = hitDroplet ? activeIdx : state.pressedIdx;
            state.lastHandledEvent = event;

            shell.classList.remove("is-minimized");
            dock.classList.add("is-grabbed");
            droplet.classList.add("is-grabbing");

            if (typeof dock.setPointerCapture === "function" && event.pointerId !== undefined) {
                try {
                    dock.setPointerCapture(event.pointerId);
                } catch (_err) {
                    /* Ignore if synthetic event lacks active pointer */
                }
            }
            bindDockWindowTracking();

            ensurePhysicsLoop();
        }

        function onPointerMove(event) {
            if (event && event === state.lastHandledEvent) return;
            state.lastHandledEvent = event || null;
            if (!state.isDragging || (state.pointerId !== null && event.pointerId !== state.pointerId)) {
                return;
            }
            if (event.pointerType === "mouse" && event.buttons === 0) {
                finishPointerGesture(event, false);
                return;
            }

            const dx = event.clientX - state.startClientX;
            const dy = event.clientY - state.startClientY;
            if (!state.hasMoved && (Math.abs(dx) > 4 || Math.abs(dy) > 4)) {
                state.hasMoved = true;
            }

            if (!state.hasMoved) return;
            if (typeof event.preventDefault === "function" && event.cancelable) {
                event.preventDefault();
            }

            const rect = getTrackRect();
            const scaleRatio = rect.width ? (trackW / rect.width) : 1;
            const localX = (event.clientX - rect.left) * scaleRatio - state.grabOffset;
            const minCenter = slots[0].centerX;
            const maxCenter = slots[slots.length - 1].centerX;

            if (localX < minCenter) {
                state.targetX = minCenter + rubberBand(localX - minCenter, 14);
            } else if (localX > maxCenter) {
                state.targetX = maxCenter + rubberBand(localX - maxCenter, 14);
            } else {
                state.targetX = localX;
            }

            state.hoverIdx = isInsideDropZone(event.clientX, event.clientY)
                ? findNearestSlotIndex(clamp(localX, minCenter, maxCenter))
                : null;

            ensurePhysicsLoop();
        }

        function finishPointerGesture(event, cancelled) {
            if (event && event === state.lastHandledEvent) return;
            if (event) state.lastHandledEvent = event;
            if (!state.isDragging) return;
            if (event && state.pointerId !== null && event.pointerId !== undefined && event.pointerId !== state.pointerId) {
                return;
            }

            if (typeof dock.releasePointerCapture === "function" && state.pointerId !== null) {
                try {
                    if (dock.hasPointerCapture && dock.hasPointerCapture(state.pointerId)) {
                        dock.releasePointerCapture(state.pointerId);
                    }
                } catch (_err) {
                    /* Ignore */
                }
            }
            unbindDockWindowTracking();

            const wasMoved = state.hasMoved;
            const hasCoords = event && typeof event.clientX === "number" && typeof event.clientY === "number";
            const validDrop = !cancelled && (!hasCoords || isInsideDropZone(event.clientX, event.clientY));
            const rect = getTrackRect();
            const scaleRatio = rect.width ? (trackW / rect.width) : 1;
            const rawLocalX = hasCoords ? (event.clientX - rect.left) * scaleRatio : state.x;
            const targetLocalX = wasMoved ? (rawLocalX - state.grabOffset) : rawLocalX;
            const destIdx = validDrop
                ? findNearestSlotIndex(clamp(targetLocalX, slots[0].centerX, slots[slots.length - 1].centerX))
                : activeIdx;

            state.isDragging = false;
            state.hasMoved = false;
            state.pointerId = null;
            state.targetScale = 1;
            state.hoverIdx = null;
            state.suppressClickUntil = performance.now() + 340;

            dock.classList.remove("is-grabbed");
            droplet.classList.remove("is-grabbing");

            if (!validDrop) {
                state.targetX = slots[activeIdx].centerX;
                state.vx *= 0.2;
                ensurePhysicsLoop();
                return;
            }

            state.vx *= 0.35;
            navigateToItem(destIdx, true);
        }

        dock.addEventListener("pointerdown", onPointerDown);
        dock.addEventListener("pointermove", onPointerMove);
        dock.addEventListener("touchmove", onDockTouchMove, { passive: false });
        dock.addEventListener("pointerup", function (event) {
            finishPointerGesture(event, false);
        });
        dock.addEventListener("pointercancel", function (event) {
            finishPointerGesture(event, true);
        });
        dock.addEventListener("lostpointercapture", function (event) {
            if (event && event.pointerType === "touch") return;
            if (event && event.target !== dock) return;
            if (state.isDragging) {
                finishPointerGesture(event, false);
            }
        });
        dock.addEventListener("contextmenu", function (event) {
            if (state.isDragging || event.target.closest(".liquid-dock-item")) {
                event.preventDefault();
            }
        });
        dock.addEventListener("dragstart", function (event) {
            event.preventDefault();
        });
        window.addEventListener("blur", function () {
            if (state.isDragging) {
                finishPointerGesture(null, true);
            }
        });

        items.forEach(function (item, idx) {
            item.addEventListener("click", function (event) {
                event.preventDefault();
                if (performance.now() < state.suppressClickUntil) {
                    return;
                }
                navigateToItem(idx, true);
            });

            item.addEventListener("keydown", function (event) {
                if (event.key === "ArrowRight") {
                    event.preventDefault();
                    const next = items[(idx + 1) % items.length];
                    next.focus();
                } else if (event.key === "ArrowLeft") {
                    event.preventDefault();
                    const prev = items[(idx - 1 + items.length) % items.length];
                    prev.focus();
                }
            });
        });

        /* Scroll behavior: minimize calmly when scrolling down, return immediately on scroll up */
        let lastScrollY = window.scrollY || 0;
        let downDelta = 0;

        window.addEventListener("scroll", function () {
            if (prefersReducedMotion()) {
                shell.classList.remove("is-minimized");
                return;
            }

            if (state.isDragging || performance.now() < state.ignoreScrollUntil) {
                lastScrollY = window.scrollY || 0;
                return;
            }

            const currentY = window.scrollY || 0;
            const delta = currentY - lastScrollY;
            lastScrollY = currentY;

            const docEl = document.documentElement;
            const nearBottom = currentY + window.innerHeight >= (docEl ? docEl.scrollHeight : 0) - 96;

            if (currentY < 100 || nearBottom || dock.contains(document.activeElement)) {
                downDelta = 0;
                shell.classList.remove("is-minimized");
                return;
            }

            if (delta > 0) {
                downDelta += delta;
                if (downDelta > 34 && currentY > 140) {
                    shell.classList.add("is-minimized");
                }
            } else if (delta < -6) {
                downDelta = 0;
                shell.classList.remove("is-minimized");
            }
        }, { passive: true });

        /* Sync initial position and keep aligned across resize/load */
        syncActiveClasses(activeIdx);
        measureGeometry(false);
        dock.classList.add("has-droplet-ready");

        if ("ResizeObserver" in window) {
            const ro = new ResizeObserver(function () {
                if (state.isDragging) return;
                measureGeometry(false);
            });
            ro.observe(track);
        } else {
            window.addEventListener("resize", function () {
                if (state.isDragging) return;
                measureGeometry(false);
            });
        }

        window.addEventListener("load", function () {
            if (!state.isDragging) {
                measureGeometry(false);
            }
        });

        dock.addEventListener("focusin", function (event) {
            const focusedItem = event.target.closest(".liquid-dock-item");
            if (focusedItem && focusedItem.matches(":focus-visible")) {
                const idx = items.indexOf(focusedItem);
                droplet.classList.toggle("is-focus-visible", idx === activeIdx);
            }
        });

        dock.addEventListener("focusout", function () {
            droplet.classList.remove("is-focus-visible");
        });

        window.addEventListener("hashchange", function () {
            const nextIdx = resolveInitialActiveIndex();
            syncActiveClasses(nextIdx);
            if (slots[nextIdx]) {
                state.targetX = slots[nextIdx].centerX;
                ensurePhysicsLoop();
            }
        });

        function setVisualActiveId(dockId) {
            if (!dockId || state.isDragging || performance.now() < (state.ignoreScrollUntil || 0)) {
                return;
            }
            const targetIdx = items.findIndex(function (el) {
                return (el.getAttribute("data-dock-id") || "") === dockId;
            });
            if (targetIdx === -1 || targetIdx === activeIdx) return;
            syncActiveClasses(targetIdx);
            if (slots[targetIdx]) {
                state.targetX = slots[targetIdx].centerX;
                ensurePhysicsLoop();
            }
        }

        window.SpendlyLiquidNav = {
            selectIndex: function (idx) {
                if (idx >= 0 && idx < items.length) {
                    navigateToItem(idx, true);
                }
            },
            setVisualActiveId: setVisualActiveId,
            refreshLens: function () {
                rebuildLensStrip();
                measureGeometry(state.isDragging);
            },
            getState: function () {
                return {
                    activeIndex: activeIdx,
                    x: state.x,
                    targetX: state.targetX,
                    sx: state.scale,
                    sy: state.scale,
                    isDragging: state.isDragging
                };
            }
        };
    }

    if (document.getElementById("liquidDock")) {
        initLiquidDock();
    } else if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initLiquidDock);
    } else {
        initLiquidDock();
    }
})();
