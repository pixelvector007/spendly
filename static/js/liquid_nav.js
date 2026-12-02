(function () {
    "use strict";

    function clamp(val, min, max) {
        return Math.max(min, Math.min(max, val));
    }

    function rubberBand(overshoot, maxGive) {
        const limit = maxGive || 16;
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

        /* Build synchronized inert optical-lens mirror strip inside the droplet */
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

        let trackRect = null;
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
            sx: 1,
            sy: 1,
            vsx: 0,
            vsy: 0,
            pressTarget: 1,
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
            ignoreScrollUntil: 0
        };

        function measureGeometry(preservePosition) {
            trackRect = track.getBoundingClientRect();
            trackW = trackRect.width;
            trackH = trackRect.height;

            if (!trackW || !trackH) return;

            lensStrip.style.width = trackW + "px";
            lensStrip.style.height = trackH + "px";

            slots = items.map(function (el) {
                const r = el.getBoundingClientRect();
                const left = r.left - trackRect.left;
                return {
                    el: el,
                    left: left,
                    width: r.width,
                    centerX: left + r.width / 2
                };
            });

            dropletW = slots[0].width;
            dropletH = trackH;
            droplet.style.width = dropletW.toFixed(2) + "px";
            droplet.style.height = dropletH.toFixed(2) + "px";

            const activeCenter = slots[activeIdx] ? slots[activeIdx].centerX : trackW / 2;
            state.targetX = activeCenter;
            if (!preservePosition && !state.isDragging) {
                state.x = activeCenter;
                state.vx = 0;
                state.sx = 1;
                state.sy = 1;
                state.vsx = 0;
                state.vsy = 0;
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
            const sx = reduced ? 1 : state.sx;
            const sy = reduced ? 1 : state.sy;
            const leftPx = state.x - dropletW / 2;

            droplet.style.transform =
                "translate3d(" + leftPx.toFixed(2) + "px, 0px, 0) scale(" + sx.toFixed(4) + ", " + sy.toFixed(4) + ")";
            droplet.style.setProperty("--droplet-sheen-x", state.sheenX.toFixed(1) + "%");

            const effHalfW = (dropletW * sx) / 2;
            const maskL1 = Math.max(0, state.x - effHalfW - 1);
            const maskL2 = Math.max(0, state.x - effHalfW + 3);
            const maskR1 = Math.max(0, state.x + effHalfW - 3);
            const maskR2 = Math.max(0, state.x + effHalfW + 1);

            itemsWrap.style.setProperty("--dock-mask-l1", maskL1.toFixed(1) + "px");
            itemsWrap.style.setProperty("--dock-mask-l2", maskL2.toFixed(1) + "px");
            itemsWrap.style.setProperty("--dock-mask-r1", maskR1.toFixed(1) + "px");
            itemsWrap.style.setProperty("--dock-mask-r2", maskR2.toFixed(1) + "px");

            const lensMag = reduced ? 1.0 : (state.isDragging ? 1.13 : 1.1);
            const mx = lensMag / Math.pow(sx, 0.86);
            const my = lensMag / sy;
            const tx = dropletW / 2 - state.x * mx;
            const ty = dropletH / 2 - (dropletH / 2) * my;

            lensStrip.style.transform =
                "translate3d(" + tx.toFixed(2) + "px, " + ty.toFixed(2) + "px, 0) scale(" + mx.toFixed(4) + ", " + my.toFixed(4) + ")";

            slots.forEach(function (slot, idx) {
                const dist = Math.abs(slot.centerX - state.x);
                const focus = clamp(1 - dist / Math.max(1, slot.width * 0.95), 0, 1);
                slot.el.style.setProperty("--item-focus", focus.toFixed(3));
                slot.el.classList.toggle("is-target", state.isDragging && state.hoverIdx === idx);
            });
        }

        function stepPhysics(ts) {
            if (!state.lastTs) state.lastTs = ts;
            const dt = clamp((ts - state.lastTs) / 1000, 0.004, 0.032);
            state.lastTs = ts;

            if (prefersReducedMotion()) {
                state.x = state.targetX;
                state.vx = 0;
                state.sx = 1;
                state.sy = 1;
                state.vsx = 0;
                state.vsy = 0;
                renderFrame();
                state.rafId = null;
                state.lastTs = 0;
                return;
            }

            /* Horizontal position spring: crisp finger-locked tracking while dragging, fluid snap on release */
            const posStiffness = state.isDragging ? 950 : 340;
            const posDamping = state.isDragging ? 52 : 24;
            const posForce = (state.targetX - state.x) * posStiffness - state.vx * posDamping;
            state.vx += posForce * dt;
            state.x += state.vx * dt;

            /* Velocity-coupled droplet stretch & squash */
            const speedNorm = clamp(Math.abs(state.vx) / 1150, 0, 1);
            const targetSx = state.isDragging
                ? state.pressTarget * (1 + speedNorm * 0.24)
                : 1 + speedNorm * 0.16;
            const targetSy = state.isDragging
                ? state.pressTarget * (1 - speedNorm * 0.1)
                : 1 - speedNorm * 0.07;

            const scaleStiffness = 280;
            const scaleDamping = 20;
            const forceSx = (targetSx - state.sx) * scaleStiffness - state.vsx * scaleDamping;
            const forceSy = (targetSy - state.sy) * scaleStiffness - state.vsy * scaleDamping;
            state.vsx += forceSx * dt;
            state.vsy += forceSy * dt;
            state.sx = clamp(state.sx + state.vsx * dt, 0.84, 1.36);
            state.sy = clamp(state.sy + state.vsy * dt, 0.84, 1.18);

            const targetSheen = state.isDragging
                ? clamp(50 - state.vx / 34, 16, 84)
                : 50;
            state.sheenX += (targetSheen - state.sheenX) * Math.min(1, dt * 12);

            renderFrame();

            const settled =
                !state.isDragging &&
                Math.abs(state.targetX - state.x) < 0.25 &&
                Math.abs(state.vx) < 2.5 &&
                Math.abs(1 - state.sx) < 0.002 &&
                Math.abs(1 - state.sy) < 0.002 &&
                Math.abs(state.vsx) < 0.02 &&
                Math.abs(state.vsy) < 0.02;

            if (settled) {
                state.x = state.targetX;
                state.vx = 0;
                state.sx = 1;
                state.sy = 1;
                state.vsx = 0;
                state.vsy = 0;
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
            state.targetX = slots[idx].centerX;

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
            const delay = prefersReducedMotion() ? 0 : (animateSnap ? 190 : 140);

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
                }, 110);
            }, delay);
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

        function onPointerDown(event) {
            if (event.button !== undefined && event.button !== 0) return;
            if (state.navTimer) {
                window.clearTimeout(state.navTimer);
                state.navTimer = null;
            }

            measureGeometry(true);
            if (!slots.length) return;

            const localX = event.clientX - trackRect.left;
            const dropletHalf = dropletW / 2;
            const hitDroplet = localX >= state.x - dropletHalf - 4 && localX <= state.x + dropletHalf + 4;

            state.isDragging = true;
            state.hasMoved = false;
            state.pointerId = event.pointerId;
            state.startClientX = event.clientX;
            state.startClientY = event.clientY;
            state.pressedOnDroplet = hitDroplet;
            state.pressedIdx = findNearestSlotIndex(localX);
            state.grabOffset = hitDroplet ? (localX - state.x) : 0;
            state.pressTarget = 1.07;
            state.hoverIdx = hitDroplet ? activeIdx : state.pressedIdx;

            dock.classList.add("is-grabbed");
            droplet.classList.add("is-grabbing");

            if (typeof dock.setPointerCapture === "function") {
                try {
                    dock.setPointerCapture(event.pointerId);
                } catch (_err) {
                    /* Ignore if synthetic event lacks active pointer */
                }
            }

            ensurePhysicsLoop();
        }

        function onPointerMove(event) {
            if (!state.isDragging || (state.pointerId !== null && event.pointerId !== state.pointerId)) {
                return;
            }

            const dx = event.clientX - state.startClientX;
            const dy = event.clientY - state.startClientY;
            if (!state.hasMoved && (Math.abs(dx) > 5 || Math.abs(dy) > 5)) {
                state.hasMoved = true;
            }

            /* Gently center the grabbed capsule under the pointer as drag progresses */
            if (state.hasMoved && Math.abs(state.grabOffset) > 0.1) {
                state.grabOffset *= 0.86;
            }

            const localX = event.clientX - trackRect.left - state.grabOffset;
            const minCenter = slots[0].centerX;
            const maxCenter = slots[slots.length - 1].centerX;

            if (localX < minCenter) {
                state.targetX = minCenter + rubberBand(localX - minCenter, 16);
            } else if (localX > maxCenter) {
                state.targetX = maxCenter + rubberBand(localX - maxCenter, 16);
            } else {
                state.targetX = localX;
            }

            state.hoverIdx = isInsideDropZone(event.clientX, event.clientY)
                ? findNearestSlotIndex(clamp(localX, minCenter, maxCenter))
                : null;

            ensurePhysicsLoop();
        }

        function finishPointerGesture(event, cancelled) {
            if (!state.isDragging || (state.pointerId !== null && event.pointerId !== undefined && event.pointerId !== state.pointerId)) {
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

            const wasMoved = state.hasMoved;
            const validDrop = !cancelled && isInsideDropZone(event.clientX, event.clientY);
            const rawLocalX = event.clientX - trackRect.left;
            const targetLocalX = wasMoved ? (rawLocalX - state.grabOffset) : rawLocalX;
            const destIdx = validDrop
                ? findNearestSlotIndex(clamp(targetLocalX, slots[0].centerX, slots[slots.length - 1].centerX))
                : activeIdx;

            state.isDragging = false;
            state.hasMoved = false;
            state.pointerId = null;
            state.pressTarget = 1;
            state.hoverIdx = null;
            state.suppressClickUntil = performance.now() + 360;

            dock.classList.remove("is-grabbed");
            droplet.classList.remove("is-grabbing");

            if (!validDrop) {
                /* Released outside valid destination: smoothly return to current active item */
                state.targetX = slots[activeIdx].centerX;
                state.vx *= 0.25;
                ensurePhysicsLoop();
                return;
            }

            state.vx *= 0.38;
            navigateToItem(destIdx, true);
        }

        dock.addEventListener("pointerdown", onPointerDown);
        dock.addEventListener("pointermove", onPointerMove);
        dock.addEventListener("pointerup", function (event) {
            finishPointerGesture(event, false);
        });
        dock.addEventListener("pointercancel", function (event) {
            finishPointerGesture(event, true);
        });

        /* Prevent native browser link/image dragging from interrupting pointer tracking */
        dock.addEventListener("dragstart", function (event) {
            event.preventDefault();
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
                measureGeometry(state.isDragging);
            });
            ro.observe(track);
        } else {
            window.addEventListener("resize", function () {
                measureGeometry(state.isDragging);
            });
        }

        window.addEventListener("load", function () {
            measureGeometry(state.isDragging);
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
                    sx: state.sx,
                    sy: state.sy,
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
