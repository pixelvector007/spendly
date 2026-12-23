/**
 * Spendly Liquid Range Slider — Apple iOS 26 Optical Liquid Glass Control
 *
 * Implements:
 *   1. Cached offscreen-canvas Rounded-Rectangle SDF optical displacement map (PNG data URL)
 *   2. 3-pass R/G/B SVG <feDisplacementMap> chromatic dispersion filter (Chromium)
 *   3. Cross-browser fallback with blur(4px) saturate(180%) + prismatic conic-gradient rim
 *   4. 60fps requestAnimationFrame damped harmonic oscillator with velocity squash-and-stretch
 *   5. Unified Pointer Events (mouse, touch, trackpad, pen), keyboard a11y, & reduced-motion support
 */
(function () {
    "use strict";

    const SVG_NS = "http://www.w3.org/2000/svg";
    const sdfDataUrlCache = new Map();
    const instancesByTarget = new WeakMap();
    const allInstances = new Set();

    let sharedSvgDefsHost = null;
    let filterSeq = 0;
    let cachedSvgSupport = null;
    let globalForceFallback = null;

    function clamp(val, min, max) {
        return Math.max(min, Math.min(max, val));
    }

    function lerp(a, b, t) {
        return a + (b - a) * t;
    }

    function smoothstep(edge0, edge1, x) {
        const t = clamp((x - edge0) / (edge1 - edge0 || 1), 0, 1);
        return t * t * (3 - 2 * t);
    }

    function countDecimals(num) {
        const str = String(num);
        const dot = str.indexOf(".");
        return dot >= 0 ? str.length - dot - 1 : 0;
    }

    function snapValue(raw, min, max, step) {
        const safeStep = Number.isFinite(step) && step > 0 ? step : 1;
        const clamped = clamp(raw, min, max);
        const snapped = min + Math.round((clamped - min) / safeStep) * safeStep;
        return clamp(Number(snapped.toFixed(Math.min(6, countDecimals(safeStep) + 1))), min, max);
    }

    function prefersReducedMotion() {
        return Boolean(
            (window.SpendlyMotion &&
                typeof window.SpendlyMotion.prefersReducedMotion === "function" &&
                window.SpendlyMotion.prefersReducedMotion()) ||
                (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches)
        );
    }

    /* ------------------------------------------------------------------ */
    /* 1. Optical Refraction: Cached Rounded-Rect SDF PNG Data URL        */
    /* ------------------------------------------------------------------ */

    /**
     * Generate a Rounded-Rectangle Signed Distance Field displacement texture.
     * Center remains neutral (128, 128); outer bevel encodes inward-pulling
     * convex lens vectors in R (horizontal) and G (vertical) using smoothstep.
     */
    function buildSdfDisplacementMap(width, height, cornerRadius, bezelWidth) {
        const w = Math.max(32, Math.round(width || 160));
        const h = Math.max(20, Math.round(height || 96));
        const hx = w * 0.5;
        const hy = h * 0.5;
        const r = Math.min(cornerRadius || hy, hx, hy);
        const bezel = clamp(bezelWidth || Math.round(hy * 0.56), 4, Math.min(hx, hy));
        const cacheKey = `${w}x${h}_r${r.toFixed(1)}_b${bezel.toFixed(1)}`;

        if (sdfDataUrlCache.has(cacheKey)) {
            return sdfDataUrlCache.get(cacheKey);
        }

        if (typeof document === "undefined") return "";
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) return "";

        const imgData = ctx.createImageData(w, h);
        const pixels = imgData.data;
        const bx = Math.max(0, hx - r);
        const by = Math.max(0, hy - r);

        for (let y = 0; y < h; y += 1) {
            const py = Math.abs(y + 0.5 - hy);
            const signY = y + 0.5 < hy ? 1 : -1;

            for (let x = 0; x < w; x += 1) {
                const px = Math.abs(x + 0.5 - hx);
                const signX = x + 0.5 < hx ? 1 : -1;

                const dx = Math.max(px - bx, 0);
                const dy = Math.max(py - by, 0);

                let dEdge;
                let nx = 0;
                let ny = 0;

                if (dx > 0 || dy > 0) {
                    const cornerDist = Math.hypot(dx, dy) || 1;
                    dEdge = r - cornerDist;
                    nx = (dx / cornerDist) * signX;
                    ny = (dy / cornerDist) * signY;
                } else {
                    const distX = bx - px;
                    const distY = by - py;
                    dEdge = r + Math.min(distX, distY);
                    if (distX < distY) {
                        nx = signX;
                    } else {
                        ny = signY;
                    }
                }

                let chR = 128;
                let chG = 128;

                if (dEdge >= 0 && dEdge < bezel) {
                    /* Smoothstep convex glass meniscus slope toward outer rim */
                    const bevelNorm = smoothstep(0, bezel, bezel - dEdge);
                    const convexCurve = Math.pow(bevelNorm, 1.32) * (0.9 + 0.1 * bevelNorm);
                    chR = Math.round(clamp(128 + nx * convexCurve * 127, 0, 255));
                    chG = Math.round(clamp(128 + ny * convexCurve * 127, 0, 255));
                }

                const idx = (y * w + x) * 4;
                pixels[idx] = chR;
                pixels[idx + 1] = chG;
                pixels[idx + 2] = 128;
                pixels[idx + 3] = 255;
            }
        }

        ctx.putImageData(imgData, 0, 0);
        const dataUrl = canvas.toDataURL("image/png");
        sdfDataUrlCache.set(cacheKey, dataUrl);
        return dataUrl;
    }

    /* ------------------------------------------------------------------ */
    /* 2. Progressive Support Detection & Inline SVG Chromatic Filter     */
    /* ------------------------------------------------------------------ */

    /**
     * Verifies actual SVG backdrop-filter capability beyond naive CSS.supports():
     * Rejects Safari/iOS WebKit and Firefox where SVG url(#...) on backdrop-filter
     * either returns false negatives/positives or fails to displace backdrop pixels.
     */
    function detectSvgBackdropSupport() {
        if (cachedSvgSupport !== null) return cachedSvgSupport;
        if (
            typeof window === "undefined" ||
            typeof document === "undefined" ||
            typeof CSS === "undefined" ||
            typeof CSS.supports !== "function"
        ) {
            cachedSvgSupport = false;
            return cachedSvgSupport;
        }

        const hasCssFilterSyntax = CSS.supports("backdrop-filter", "url(#liquid-glass-filter-probe) blur(1px)");
        const hasSvgElements =
            typeof window.SVGFEImageElement !== "undefined" &&
            typeof window.SVGFEDisplacementMapElement !== "undefined" &&
            typeof window.SVGFEColorMatrixElement !== "undefined";
        if (!hasCssFilterSyntax || !hasSvgElements) {
            cachedSvgSupport = false;
            return cachedSvgSupport;
        }

        /* Reject Apple WebKit (Safari + all iOS browsers: CriOS/FxiOS/EdgiOS) and Gecko (Firefox) */
        const ua = (navigator && navigator.userAgent) || "";
        const isAppleWebKitOrGecko =
            /iPad|iPhone|iPod|CriOS|FxiOS|EdgiOS|Firefox/i.test(ua) ||
            (/Safari/i.test(ua) && !/Chrome|Chromium|Edg\//i.test(ua));
        const isChromiumBlink = Boolean(window.chrome || /Chrome\/|Chromium\/|Edg\//i.test(ua));

        if (isAppleWebKitOrGecko || !isChromiumBlink) {
            cachedSvgSupport = false;
            return cachedSvgSupport;
        }

        /* Confirm offscreen canvas PNG data URL generation isn't stripped/blocked */
        const probeMap = buildSdfDisplacementMap(32, 20, 10, 6);
        if (!probeMap || !probeMap.startsWith("data:image/png;base64,")) {
            cachedSvgSupport = false;
            return cachedSvgSupport;
        }

        /* Verify computed backdropFilter retains url(#...) in live DOM */
        let liveRetained = false;
        try {
            const probe = document.createElement("div");
            probe.style.cssText = "position:fixed;width:2px;height:2px;opacity:0;pointer-events:none;backdrop-filter:url(#liquid-glass-filter-probe) blur(1px);";
            (document.body || document.documentElement).appendChild(probe);
            const computed = window.getComputedStyle ? window.getComputedStyle(probe).backdropFilter : "";
            liveRetained = typeof computed === "string" && computed.indexOf("url(") !== -1;
            probe.remove();
        } catch (_err) {
            liveRetained = false;
        }

        cachedSvgSupport = liveRetained;
        return cachedSvgSupport;
    }

    function ensureSvgDefsContainer() {
        if (sharedSvgDefsHost && sharedSvgDefsHost.isConnected) return sharedSvgDefsHost;
        if (typeof document === "undefined" || !document.createElementNS) return null;

        let svg = document.getElementById("spendlyLiquidGlassFilterHost");
        if (!svg) {
            svg = document.createElementNS(SVG_NS, "svg");
            svg.setAttribute("id", "spendlyLiquidGlassFilterHost");
            svg.setAttribute("class", "liquid-glass-defs");
            svg.setAttribute("width", "0");
            svg.setAttribute("height", "0");
            svg.setAttribute("aria-hidden", "true");
            svg.setAttribute("focusable", "false");
            const defs = document.createElementNS(SVG_NS, "defs");
            svg.appendChild(defs);
            (document.body || document.documentElement).appendChild(svg);
        }
        sharedSvgDefsHost = svg;
        return svg;
    }

    function createSvgFilterNodes(mapDataUrl) {
        const host = ensureSvgDefsContainer();
        if (!host) return null;
        const defs = host.querySelector("defs");
        if (!defs) return null;

        filterSeq += 1;
        /* Non-hex prefix so CSS lint rules never mistake filter IDs for color hex literals */
        const filterId = filterSeq === 1 ? "liquid-glass-filter" : `liquid-glass-filter-${filterSeq}`;

        const existing = document.getElementById(filterId);
        if (existing) existing.remove();

        const filter = document.createElementNS(SVG_NS, "filter");
        filter.setAttribute("id", filterId);
        filter.setAttribute("x", "0%");
        filter.setAttribute("y", "0%");
        filter.setAttribute("width", "100%");
        filter.setAttribute("height", "100%");
        filter.setAttribute("color-interpolation-filters", "sRGB");

        const feImg = document.createElementNS(SVG_NS, "feImage");
        feImg.setAttribute("href", mapDataUrl);
        feImg.setAttribute("x", "0");
        feImg.setAttribute("y", "0");
        feImg.setAttribute("width", "100%");
        feImg.setAttribute("height", "100%");
        feImg.setAttribute("preserveAspectRatio", "none");
        feImg.setAttribute("result", "sdfMap");
        filter.appendChild(feImg);

        function addChannelPass(channelName, scaleValue, matrixValues, outName) {
            const disp = document.createElementNS(SVG_NS, "feDisplacementMap");
            disp.setAttribute("in", "SourceGraphic");
            disp.setAttribute("in2", "sdfMap");
            disp.setAttribute("scale", String(scaleValue));
            disp.setAttribute("xChannelSelector", "R");
            disp.setAttribute("yChannelSelector", "G");
            disp.setAttribute("result", `disp${channelName}`);

            const mat = document.createElementNS(SVG_NS, "feColorMatrix");
            mat.setAttribute("in", `disp${channelName}`);
            mat.setAttribute("type", "matrix");
            mat.setAttribute("values", matrixValues);
            mat.setAttribute("result", outName);

            filter.appendChild(disp);
            filter.appendChild(mat);
            return disp;
        }

        const dispR = addChannelPass("R", 10.5, "1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0", "chanR");
        const dispG = addChannelPass("G", 13.0, "0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0", "chanG");
        const dispB = addChannelPass("B", 15.6, "0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0", "chanB");

        const blendRG = document.createElementNS(SVG_NS, "feBlend");
        blendRG.setAttribute("in", "chanR");
        blendRG.setAttribute("in2", "chanG");
        blendRG.setAttribute("mode", "screen");
        blendRG.setAttribute("result", "chanRG");

        const blendRGB = document.createElementNS(SVG_NS, "feBlend");
        blendRGB.setAttribute("in", "chanRG");
        blendRGB.setAttribute("in2", "chanB");
        blendRGB.setAttribute("mode", "screen");
        blendRGB.setAttribute("result", "chromaticOut");

        filter.appendChild(blendRG);
        filter.appendChild(blendRGB);
        defs.appendChild(filter);

        return {
            filterId: filterId,
            filterEl: filter,
            feImg: feImg,
            dispR: dispR,
            dispG: dispG,
            dispB: dispB,
            lastScaleKey: "",
            updateScales: function (baseScale, spreadScale) {
                const gScale = clamp(baseScale, 0, 34);
                const spread = clamp(spreadScale, 0, 12);
                const rScale = Math.max(0, gScale - spread);
                const bScale = gScale + spread;
                const key = `${rScale.toFixed(1)}:${gScale.toFixed(1)}:${bScale.toFixed(1)}`;
                if (key === this.lastScaleKey) return;
                this.lastScaleKey = key;
                this.dispR.setAttribute("scale", rScale.toFixed(2));
                this.dispG.setAttribute("scale", gScale.toFixed(2));
                this.dispB.setAttribute("scale", bScale.toFixed(2));
            },
            destroy: function () {
                if (this.filterEl && this.filterEl.parentNode) {
                    this.filterEl.parentNode.removeChild(this.filterEl);
                }
            },
        };
    }

    /* ------------------------------------------------------------------ */
    /* 3. Physics Engine: 60fps Damped Harmonic Oscillator                 */
    /* ------------------------------------------------------------------ */

    function createSpringOscillator(initialRatio) {
        return {
            pos: initialRatio,
            vel: 0,
            grab: 0,
            grabVel: 0,
            stretch: 0,
            stretchVel: 0,
            sheenX: 32,
        };
    }

    function stepHarmonic(value, velocity, target, stiffness, damping, dtSec) {
        const accel = stiffness * (target - value) - damping * velocity;
        const nextVel = velocity + accel * dtSec;
        const nextVal = value + nextVel * dtSec;
        return [nextVal, nextVel];
    }

    /* ------------------------------------------------------------------ */
    /* 4. Reusable Component Controller                                   */
    /* ------------------------------------------------------------------ */

    function createLiquidRangeSlider(target, userOptions) {
        const targetEl = typeof target === "string" ? document.querySelector(target) : target;
        if (!targetEl) return null;

        const existing = instancesByTarget.get(targetEl);
        if (existing) {
            if (userOptions) existing.updateOptions(userOptions);
            existing.syncLayout();
            return existing;
        }

        const isNativeInput = targetEl.tagName && targetEl.tagName.toLowerCase() === "input" && targetEl.type === "range";
        const opts = Object.assign(
            {
                min: isNativeInput && targetEl.min !== "" ? parseFloat(targetEl.min) : 0,
                max: isNativeInput && targetEl.max !== "" ? parseFloat(targetEl.max) : 100,
                step: isNativeInput && targetEl.step !== "" ? parseFloat(targetEl.step) : 1,
                value: isNativeInput && targetEl.value !== "" ? parseFloat(targetEl.value) : 50,
                disabled: isNativeInput ? Boolean(targetEl.disabled) : false,
                onChange: null,
                onInput: null,
                refractionStrength: 1.0,
                chromaticAberration: 1.0,
                springStiffness: 380,
                damping: 24,
                size: isNativeInput ? "compact" : (targetEl.getAttribute("data-slider-size") || "regular"),
                ariaLabel: targetEl.getAttribute("aria-label") || "Value slider",
                forceFallback: null,
            },
            userOptions || {}
        );

        /* Parse optional declarative data attributes on host */
        const dataMin = parseFloat(targetEl.getAttribute("data-min"));
        const dataMax = parseFloat(targetEl.getAttribute("data-max"));
        const dataStep = parseFloat(targetEl.getAttribute("data-step"));
        const dataVal = parseFloat(targetEl.getAttribute("data-value"));
        const dataRefr = parseFloat(targetEl.getAttribute("data-refraction"));
        const dataChrom = parseFloat(targetEl.getAttribute("data-chromatic"));
        const dataStiff = parseFloat(targetEl.getAttribute("data-stiffness"));
        if (!Number.isNaN(dataMin)) opts.min = dataMin;
        if (!Number.isNaN(dataMax)) opts.max = dataMax;
        if (!Number.isNaN(dataStep) && dataStep > 0) opts.step = dataStep;
        if (!Number.isNaN(dataVal)) opts.value = dataVal;
        if (!Number.isNaN(dataRefr)) opts.refractionStrength = dataRefr;
        if (!Number.isNaN(dataChrom)) opts.chromaticAberration = dataChrom;
        if (!Number.isNaN(dataStiff)) opts.springStiffness = dataStiff;

        opts.min = Number.isFinite(opts.min) ? opts.min : 0;
        opts.max = Number.isFinite(opts.max) && opts.max > opts.min ? opts.max : opts.min + 100;
        opts.step = Number.isFinite(opts.step) && opts.step > 0 ? opts.step : 1;
        opts.value = snapValue(Number.isFinite(opts.value) ? opts.value : opts.min, opts.min, opts.max, opts.step);

        /* Build DOM structure cleanly */
        let rootEl;
        let nativeInput = isNativeInput ? targetEl : null;

        if (isNativeInput) {
            const parent = targetEl.parentNode;
            rootEl = document.createElement("div");
            rootEl.className = "liquid-range-control liquid-range-control--compact liquid-range-control--input-host";
            if (parent) {
                parent.insertBefore(rootEl, targetEl);
            }
            rootEl.appendChild(targetEl);
            targetEl.classList.add("liquid-range-native-proxy");
        } else {
            rootEl = targetEl;
            rootEl.classList.add("liquid-range-control");
            if (opts.size === "compact") {
                rootEl.classList.add("liquid-range-control--compact");
            } else if (opts.size === "showcase") {
                rootEl.classList.add("liquid-range-control--showcase");
            }
            rootEl.innerHTML = "";
            if (!rootEl.hasAttribute("role")) rootEl.setAttribute("role", "slider");
            if (!rootEl.hasAttribute("tabindex")) rootEl.setAttribute("tabindex", opts.disabled ? "-1" : "0");
            if (!rootEl.hasAttribute("aria-label")) rootEl.setAttribute("aria-label", opts.ariaLabel);
        }

        const trackEl = document.createElement("div");
        trackEl.className = "liquid-range-track";
        trackEl.setAttribute("aria-hidden", "true");

        const fillEl = document.createElement("div");
        fillEl.className = "liquid-range-fill";

        const thumbEl = document.createElement("div");
        thumbEl.className = "liquid-range-thumb";
        thumbEl.setAttribute("aria-hidden", "true");

        const sheenEl = document.createElement("div");
        sheenEl.className = "liquid-range-sheen";
        thumbEl.appendChild(sheenEl);

        trackEl.appendChild(fillEl);
        rootEl.appendChild(trackEl);
        rootEl.appendChild(thumbEl);

        /* Optical SVG Displacement Setup (run capability detection before main map so probe never clobbers cache hooks) */
        const svgCapable = detectSvgBackdropSupport();
        const mapW = opts.size === "compact" ? 136 : 180;
        const mapH = opts.size === "compact" ? 88 : 108;
        const bezelW = opts.size === "compact" ? 19 : 25;
        const sdfDataUrl = svgCapable ? buildSdfDisplacementMap(mapW, mapH, Math.round(mapH * 0.5), bezelW) : "";
        const svgFilter = sdfDataUrl ? createSvgFilterNodes(sdfDataUrl) : null;

        let activeMode = "fallback";
        function syncOpticsMode() {
            const forced = opts.forceFallback !== null ? opts.forceFallback : globalForceFallback;
            const advancedOk = !forced && Boolean(svgFilter) && svgCapable;
            activeMode = advancedOk ? "advanced" : "fallback";
            rootEl.setAttribute("data-optics-mode", activeMode);
            thumbEl.classList.toggle("is-svg-optics", advancedOk);
            thumbEl.classList.toggle("is-fallback-optics", !advancedOk);
            if (advancedOk && svgFilter) {
                thumbEl.style.setProperty("--lg-filter-url", `url(#${svgFilter.filterId})`);
            } else {
                thumbEl.style.removeProperty("--lg-filter-url");
            }
        }
        syncOpticsMode();

        function valueToRatio(val) {
            return clamp((val - opts.min) / (opts.max - opts.min), 0, 1);
        }

        const state = {
            value: opts.value,
            targetRatio: valueToRatio(opts.value),
            isGrabbing: false,
            isDragging: false,
            pointerId: null,
            startValue: opts.value,
            pointerVelPx: 0,
            lastPointerX: 0,
            lastPointerTime: 0,
            lastEvent: null,
            metrics: { width: 220, thumbW: 48, thumbH: 28, travel: 172 },
            rafId: null,
            lastFrameTime: 0,
            destroyed: false,
            resizeObserver: null,
        };

        const spring = createSpringOscillator(state.targetRatio);

        function syncAccessibilityAttrs() {
            rootEl.classList.toggle("is-disabled", Boolean(opts.disabled));
            if (nativeInput) {
                nativeInput.min = String(opts.min);
                nativeInput.max = String(opts.max);
                nativeInput.step = String(opts.step);
                nativeInput.disabled = Boolean(opts.disabled);
                const decimals = countDecimals(opts.step);
                const formatted = decimals > 0 ? state.value.toFixed(decimals) : String(Math.round(state.value));
                if (nativeInput.value !== formatted) {
                    nativeInput.value = formatted;
                }
                nativeInput.style.setProperty("--range-pct", (state.targetRatio * 100).toFixed(2) + "%");
            } else {
                rootEl.setAttribute("aria-valuemin", String(opts.min));
                rootEl.setAttribute("aria-valuemax", String(opts.max));
                rootEl.setAttribute("aria-valuenow", String(state.value));
                rootEl.setAttribute("aria-disabled", opts.disabled ? "true" : "false");
                rootEl.setAttribute("tabindex", opts.disabled ? "-1" : "0");
            }
        }

        function measureMetrics() {
            const trackRect = trackEl.getBoundingClientRect();
            const layoutWidth = trackEl.offsetWidth || (trackRect && trackRect.width > 0 ? trackRect.width : 220);
            const renderedWidth = (trackRect && trackRect.width > 0) ? trackRect.width : layoutWidth;
            const scaleX = layoutWidth > 0 ? (renderedWidth / layoutWidth) : 1;
            const thumbW = thumbEl.offsetWidth || (opts.size === "compact" ? 40 : (opts.size === "showcase" ? 68 : 54));
            const thumbH = thumbEl.offsetHeight || (opts.size === "compact" ? 24 : (opts.size === "showcase" ? 40 : 32));
            const travel = Math.max(1, layoutWidth - thumbW);
            state.metrics = {
                left: trackRect ? trackRect.left : 0,
                width: layoutWidth,
                renderedWidth: renderedWidth,
                scaleX: scaleX,
                thumbW: thumbW,
                thumbH: thumbH,
                travel: travel,
            };
        }

        function applyVisualFrame() {
            const m = state.metrics;
            const rVis = clamp(spring.pos, -0.025, 1.025);
            const centerX = (m.thumbW * 0.5) + rVis * m.travel;
            const tx = centerX - m.thumbW * 0.5;

            const reduced = prefersReducedMotion();
            const grabVal = reduced ? (state.isGrabbing ? 0.05 : 0) : clamp(spring.grab, 0, 1.25);
            const stretchAmt = reduced ? 0 : clamp(spring.stretch, -0.14, 0.24);

            /* Volume-preserving scale: horizontal stretch shrinks vertical thickness cleanly */
            const baseScale = 1 + grabVal * 0.14;
            const sx = baseScale * (1 + Math.max(stretchAmt, -0.09));
            const sy = (baseScale * (1 + grabVal * 0.04)) / Math.sqrt(Math.max(0.75, 1 + stretchAmt * 1.15));

            thumbEl.style.transform = `translate3d(${tx.toFixed(2)}px, -50%, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;

            const fillPct = clamp((centerX / m.width) * 100, 0, 100);
            fillEl.style.width = `${fillPct.toFixed(2)}%`;

            const sheenPos = clamp(spring.sheenX, 8, 92);
            const velNorm = clamp(Math.abs(spring.vel) * m.travel / 1400, 0, 1);
            const sheenTilt = clamp(spring.stretch * 28, -8, 8);
            thumbEl.style.setProperty("--lg-sheen-x", `${sheenPos.toFixed(1)}%`);
            thumbEl.style.setProperty("--lg-grab", grabVal.toFixed(3));
            thumbEl.style.setProperty("--lg-dispersion", clamp(velNorm + Math.abs(stretchAmt) * 2.2, 0, 1).toFixed(3));
            thumbEl.style.setProperty("--lg-sheen-angle", `${(135 + sheenTilt).toFixed(1)}deg`);

            rootEl.classList.toggle("is-grabbing", state.isGrabbing);
            rootEl.classList.toggle("is-moving", Math.abs(spring.vel) > 0.02 || Math.abs(spring.stretch) > 0.008);

            if (activeMode === "advanced" && svgFilter) {
                const dynRefr = opts.refractionStrength * (1 + grabVal * 0.18 + Math.abs(stretchAmt) * 0.9);
                const dynSpread = opts.chromaticAberration * (2.5 + velNorm * 3.8 + Math.abs(stretchAmt) * 6.5);
                svgFilter.updateScales(12.2 * dynRefr, dynSpread);
            }
        }

        function stopSpringLoop() {
            if (state.rafId !== null && typeof cancelAnimationFrame === "function") {
                cancelAnimationFrame(state.rafId);
                state.rafId = null;
            }
        }

        function isAtRest() {
            const velThresh = 0.002;
            const posThresh = 0.0008;
            return (
                !state.isGrabbing &&
                Math.abs(spring.pos - state.targetRatio) < posThresh &&
                Math.abs(spring.vel) < velThresh &&
                Math.abs(spring.grab) < 0.003 &&
                Math.abs(spring.grabVel) < 0.01 &&
                Math.abs(spring.stretch) < 0.002 &&
                Math.abs(spring.stretchVel) < 0.01
            );
        }

        function startSpringLoop() {
            if (state.destroyed || state.rafId !== null || typeof requestAnimationFrame !== "function") {
                if (!state.destroyed) applyVisualFrame();
                return;
            }
            state.lastFrameTime = typeof performance !== "undefined" ? performance.now() : Date.now();
            state.rafId = requestAnimationFrame(stepLoop);
        }

        function stepLoop(now) {
            state.rafId = null;
            if (state.destroyed) return;

            const rawDt = (now - state.lastFrameTime) / 1000;
            state.lastFrameTime = now;
            const dt = clamp(Number.isFinite(rawDt) && rawDt > 0 ? rawDt : 0.016, 0.001, 0.036);

            if (prefersReducedMotion()) {
                spring.pos = state.targetRatio;
                spring.vel = 0;
                spring.grab = state.isGrabbing ? 0.05 : 0;
                spring.grabVel = 0;
                spring.stretch = 0;
                spring.stretchVel = 0;
                applyVisualFrame();
                return;
            }

            /* Substep physics into <=8ms slices so stiff springs stay unconditionally stable */
            const steps = Math.max(1, Math.ceil(dt / 0.008));
            const subDt = dt / steps;
            const posStiff = clamp(opts.springStiffness, 120, 900);
            const posDamp = clamp(opts.damping, 10, 60);
            const shapeStiff = posStiff * 0.92;
            const shapeDamp = posDamp * 0.68; /* Slightly lower shape damping gives subtle elastic release overshoot */

            for (let i = 0; i < steps; i += 1) {
                const [nextP, nextV] = stepHarmonic(spring.pos, spring.vel, state.targetRatio, posStiff, posDamp, subDt);
                spring.pos = nextP;
                spring.vel = nextV;

                const grabTarget = state.isGrabbing ? 1.0 : 0.0;
                const [nextG, nextGV] = stepHarmonic(spring.grab, spring.grabVel, grabTarget, 340, 20, subDt);
                spring.grab = nextG;
                spring.grabVel = nextGV;

                const velPxSec = state.isDragging
                    ? state.pointerVelPx
                    : spring.vel * state.metrics.travel;
                const targetStretch = state.isDragging
                    ? clamp(Math.abs(velPxSec) / 2100, 0, 0.22)
                    : 0;
                const [nextS, nextSV] = stepHarmonic(spring.stretch, spring.stretchVel, targetStretch, shapeStiff, shapeDamp, subDt);
                spring.stretch = nextS;
                spring.stretchVel = nextSV;
            }

            /* Decay pointer velocity rapidly between moves so holding finger still settles cleanly */
            state.pointerVelPx *= Math.pow(0.08, dt * 6);
            spring.sheenX = lerp(spring.sheenX, state.isGrabbing ? clamp(50 + clamp(state.pointerVelPx / 45, -28, 28), 16, 84) : 34, clamp(dt * 12, 0, 1));

            applyVisualFrame();

            if (!isAtRest() || state.isGrabbing) {
                state.rafId = requestAnimationFrame(stepLoop);
            } else {
                spring.pos = state.targetRatio;
                spring.vel = 0;
                spring.grab = 0;
                spring.grabVel = 0;
                spring.stretch = 0;
                spring.stretchVel = 0;
                applyVisualFrame();
            }
        }

        function setValue(nextVal, config) {
            const cfg = config || {};
            const snapped = snapValue(parseFloat(nextVal), opts.min, opts.max, opts.step);
            const changed = snapped !== state.value;
            state.value = snapped;
            state.targetRatio = valueToRatio(snapped);
            syncAccessibilityAttrs();

            if (cfg.immediate || prefersReducedMotion()) {
                spring.pos = state.targetRatio;
                spring.vel = 0;
                applyVisualFrame();
            } else {
                startSpringLoop();
            }

            if (changed && cfg.emit) {
                if (nativeInput && cfg.emitNativeInput && typeof nativeInput.dispatchEvent === "function" && typeof Event === "function") {
                    nativeInput.dispatchEvent(new Event("input", { bubbles: true }));
                }
                if (typeof opts.onInput === "function") {
                    opts.onInput(state.value, getPublicState());
                }
                if (typeof opts.onChange === "function" && !cfg.deferOnChange && (cfg.commit || !state.isDragging)) {
                    opts.onChange(state.value, getPublicState());
                }
            }
            return snapped;
        }

        function ratioFromClientX(clientX) {
            measureMetrics();
            const m = state.metrics;
            const scaleX = m.scaleX || 1;
            const localX = (clientX - m.left) / scaleX;
            const halfThumb = m.thumbW * 0.5;
            return clamp((localX - halfThumb) / m.travel, 0, 1);
        }

        function updateSheenFromPointer(clientX) {
            const thumbRect = thumbEl.getBoundingClientRect();
            if (thumbRect && thumbRect.width > 0) {
                const rel = clamp(((clientX - thumbRect.left) / thumbRect.width) * 100, 10, 90);
                spring.sheenX = lerp(spring.sheenX, rel, 0.42);
            }
        }

        /* Pointer Events */
        function unbindWindowEvents() {
            if (typeof window.removeEventListener !== "function") return;
            window.removeEventListener("pointermove", onPointerMove);
            window.removeEventListener("pointerup", onPointerEnd);
            window.removeEventListener("pointercancel", onPointerCancel);
            window.removeEventListener("touchmove", onWindowTouchMove);
        }

        function bindWindowEvents() {
            if (typeof window.addEventListener !== "function") return;
            unbindWindowEvents();
            window.addEventListener("pointermove", onPointerMove);
            window.addEventListener("pointerup", onPointerEnd);
            window.addEventListener("pointercancel", onPointerCancel);
            window.addEventListener("touchmove", onWindowTouchMove, { passive: false });
        }

        function onWindowTouchMove(event) {
            if ((state.isGrabbing || state.isDragging) && event && event.cancelable && typeof event.preventDefault === "function") {
                event.preventDefault();
            }
        }

        const dragTarget = nativeInput || rootEl;

        function onPointerDown(event) {
            if (opts.disabled) return;
            if (event.button !== undefined && event.button !== 0) return;

            measureMetrics();
            state.isGrabbing = true;
            state.isDragging = true;
            state.pointerId = event.pointerId !== undefined ? event.pointerId : null;
            state.startValue = state.value;
            state.pointerVelPx = 0;
            state.lastPointerX = event.clientX;
            state.lastPointerTime = typeof performance !== "undefined" ? performance.now() : Date.now();
            state.lastEvent = event;

            rootEl.classList.add("is-scrubbing");
            if (nativeInput) nativeInput.classList.add("is-scrubbing");

            if (typeof dragTarget.setPointerCapture === "function" && state.pointerId !== null) {
                try {
                    dragTarget.setPointerCapture(state.pointerId);
                } catch (_err) {
                    /* Synthetic events may omit active pointer registration */
                }
            }
            bindWindowEvents();

            if (typeof event.preventDefault === "function" && event.cancelable) {
                event.preventDefault();
            }
            if (!nativeInput && typeof rootEl.focus === "function") {
                rootEl.focus({ preventScroll: true });
            }

            const ratio = ratioFromClientX(event.clientX);
            const targetVal = opts.min + ratio * (opts.max - opts.min);
            updateSheenFromPointer(event.clientX);
            setValue(targetVal, { emit: true, emitNativeInput: true, commit: false });
            startSpringLoop();
        }

        function onPointerMove(event) {
            if (event && event === state.lastEvent) return;
            state.lastEvent = event || null;
            if (!state.isDragging) return;
            if (state.pointerId !== null && event.pointerId !== undefined && event.pointerId !== state.pointerId) {
                return;
            }
            if (event.pointerType === "mouse" && event.buttons === 0) {
                finishPointer(event, false);
                return;
            }
            if (typeof event.preventDefault === "function" && event.cancelable) {
                event.preventDefault();
            }

            const now = typeof performance !== "undefined" ? performance.now() : Date.now();
            const dtMs = Math.max(4, now - state.lastPointerTime);
            const dx = event.clientX - state.lastPointerX;
            const instVel = (dx / dtMs) * 1000;
            state.pointerVelPx = lerp(state.pointerVelPx, clamp(instVel, -3200, 3200), 0.55);
            state.lastPointerX = event.clientX;
            state.lastPointerTime = now;

            updateSheenFromPointer(event.clientX);
            const ratio = ratioFromClientX(event.clientX);
            const targetVal = opts.min + ratio * (opts.max - opts.min);
            setValue(targetVal, { emit: true, emitNativeInput: true, commit: false });
        }

        function finishPointer(event, cancelled) {
            if (event && event === state.lastEvent) return;
            if (event) state.lastEvent = event;
            if (!state.isDragging && !state.isGrabbing) return;
            if (event && state.pointerId !== null && event.pointerId !== undefined && event.pointerId !== state.pointerId) {
                return;
            }

            const capturedPointerId = state.pointerId;
            state.isGrabbing = false;
            state.isDragging = false;
            state.pointerId = null;
            unbindWindowEvents();

            if (typeof dragTarget.releasePointerCapture === "function" && capturedPointerId !== null) {
                try {
                    if (dragTarget.hasPointerCapture && dragTarget.hasPointerCapture(capturedPointerId)) {
                        dragTarget.releasePointerCapture(capturedPointerId);
                    }
                } catch (_err) {
                    /* Safe cleanup */
                }
            }

            rootEl.classList.remove("is-scrubbing");
            if (nativeInput) nativeInput.classList.remove("is-scrubbing");

            if (!cancelled && event && typeof event.clientX === "number") {
                const ratio = ratioFromClientX(event.clientX);
                const targetVal = opts.min + ratio * (opts.max - opts.min);
                /* Defer onChange until after release so the commit fires exactly once with native change */
                setValue(targetVal, { emit: true, emitNativeInput: true, commit: true, deferOnChange: true });
            }

            /* Preserve release momentum slightly for elastic settle oscillation */
            spring.stretchVel -= Math.sign(spring.stretchVel || 1) * Math.min(2.2, Math.abs(state.pointerVelPx) / 900);
            state.pointerVelPx = 0;

            if (!cancelled && state.value !== state.startValue) {
                if (nativeInput && typeof nativeInput.dispatchEvent === "function" && typeof Event === "function") {
                    nativeInput.dispatchEvent(new Event("change", { bubbles: true }));
                }
                if (typeof opts.onChange === "function") {
                    opts.onChange(state.value, getPublicState());
                }
            }
            startSpringLoop();
        }

        function onPointerEnd(event) {
            finishPointer(event, false);
        }

        function onPointerCancel(event) {
            finishPointer(event, true);
        }

        function onTouchMoveGuard(event) {
            if ((state.isGrabbing || state.isDragging) && event && event.cancelable && typeof event.preventDefault === "function") {
                event.preventDefault();
            }
        }

        function onNativeSync() {
            if (!nativeInput) return;
            const parsed = parseFloat(nativeInput.value);
            if (!Number.isNaN(parsed) && parsed !== state.value) {
                setValue(parsed, { emit: false });
            } else {
                syncAccessibilityAttrs();
                startSpringLoop();
            }
        }

        function onKeyDown(event) {
            if (opts.disabled) return;
            const span = opts.max - opts.min;
            const largeStep = Math.max(opts.step, span / 10);
            let nextVal = null;

            switch (event.key) {
                case "ArrowRight":
                case "ArrowUp":
                    nextVal = state.value + opts.step;
                    break;
                case "ArrowLeft":
                case "ArrowDown":
                    nextVal = state.value - opts.step;
                    break;
                case "PageUp":
                    nextVal = state.value + largeStep;
                    break;
                case "PageDown":
                    nextVal = state.value - largeStep;
                    break;
                case "Home":
                    nextVal = opts.min;
                    break;
                case "End":
                    nextVal = opts.max;
                    break;
                default:
                    return;
            }

            event.preventDefault();
            if (nextVal !== null) {
                const dir = nextVal > state.value ? 1 : -1;
                spring.stretch = clamp(Math.abs(opts.step / span) * 2.2, 0.04, 0.14);
                spring.vel += dir * 0.25;
                setValue(nextVal, { emit: true, emitNativeInput: true, commit: true });
            }
        }

        function onPointerHover(event) {
            if (opts.disabled || state.isDragging) return;
            updateSheenFromPointer(event.clientX);
            thumbEl.style.setProperty("--lg-sheen-x", `${spring.sheenX.toFixed(1)}%`);
        }

        dragTarget.addEventListener("pointerdown", onPointerDown);
        if (dragTarget !== rootEl) {
            rootEl.addEventListener("pointerdown", function (event) {
                if (event.target === dragTarget) return;
                onPointerDown(event);
            });
        }
        dragTarget.addEventListener("pointermove", onPointerMove);
        dragTarget.addEventListener("pointermove", onPointerHover);
        dragTarget.addEventListener("touchmove", onTouchMoveGuard, { passive: false });
        dragTarget.addEventListener("pointerup", onPointerEnd);
        dragTarget.addEventListener("pointercancel", onPointerCancel);
        dragTarget.addEventListener("lostpointercapture", function (event) {
            if (event && event.pointerType === "touch") return;
            if (state.isDragging) finishPointer(event, false);
        });

        if (nativeInput) {
            nativeInput.addEventListener("input", onNativeSync);
            nativeInput.addEventListener("change", onNativeSync);
            nativeInput.addEventListener("spendly:range-sync", onNativeSync);
        } else {
            rootEl.addEventListener("keydown", onKeyDown);
        }

        if (typeof ResizeObserver !== "undefined") {
            state.resizeObserver = new ResizeObserver(function () {
                measureMetrics();
                applyVisualFrame();
            });
            state.resizeObserver.observe(rootEl);
        }

        measureMetrics();
        syncAccessibilityAttrs();
        applyVisualFrame();

        function getPublicState() {
            return {
                value: state.value,
                min: opts.min,
                max: opts.max,
                step: opts.step,
                ratio: state.targetRatio,
                visualRatio: spring.pos,
                velocityPx: state.pointerVelPx,
                stretch: spring.stretch,
                grab: spring.grab,
                mode: activeMode,
                refractionStrength: opts.refractionStrength,
                chromaticAberration: opts.chromaticAberration,
                springStiffness: opts.springStiffness,
            };
        }

        const controller = {
            getValue: function () {
                return state.value;
            },
            setValue: function (val, cfg) {
                return setValue(val, cfg || {});
            },
            setFromClientX: function (clientX) {
                const ratio = ratioFromClientX(clientX);
                return setValue(opts.min + ratio * (opts.max - opts.min), { emit: true, emitNativeInput: true, commit: true });
            },
            sync: onNativeSync,
            syncLayout: function () {
                measureMetrics();
                applyVisualFrame();
            },
            syncOpticsMode: syncOpticsMode,
            updateOptions: function (nextOpts) {
                if (!nextOpts || typeof nextOpts !== "object") return;
                if (typeof nextOpts.min === "number") opts.min = nextOpts.min;
                if (typeof nextOpts.max === "number" && nextOpts.max > opts.min) opts.max = nextOpts.max;
                if (typeof nextOpts.step === "number" && nextOpts.step > 0) opts.step = nextOpts.step;
                if (typeof nextOpts.disabled === "boolean") opts.disabled = nextOpts.disabled;
                if (typeof nextOpts.refractionStrength === "number") opts.refractionStrength = nextOpts.refractionStrength;
                if (typeof nextOpts.chromaticAberration === "number") opts.chromaticAberration = nextOpts.chromaticAberration;
                if (typeof nextOpts.springStiffness === "number") opts.springStiffness = nextOpts.springStiffness;
                if (typeof nextOpts.damping === "number") opts.damping = nextOpts.damping;
                if (typeof nextOpts.onChange === "function" || nextOpts.onChange === null) opts.onChange = nextOpts.onChange;
                if (typeof nextOpts.onInput === "function" || nextOpts.onInput === null) opts.onInput = nextOpts.onInput;
                if (nextOpts.forceFallback !== undefined) opts.forceFallback = nextOpts.forceFallback;
                if (typeof nextOpts.value === "number") {
                    setValue(nextOpts.value, { emit: false });
                } else {
                    setValue(state.value, { emit: false });
                }
                syncOpticsMode();
                applyVisualFrame();
            },
            getMode: function () {
                return activeMode;
            },
            getState: getPublicState,
            destroy: function () {
                state.destroyed = true;
                stopSpringLoop();
                unbindWindowEvents();
                if (state.resizeObserver) state.resizeObserver.disconnect();
                dragTarget.removeEventListener("pointerdown", onPointerDown);
                dragTarget.removeEventListener("pointermove", onPointerMove);
                dragTarget.removeEventListener("pointermove", onPointerHover);
                dragTarget.removeEventListener("touchmove", onTouchMoveGuard);
                dragTarget.removeEventListener("pointerup", onPointerEnd);
                dragTarget.removeEventListener("pointercancel", onPointerCancel);
                if (nativeInput) {
                    nativeInput.removeEventListener("input", onNativeSync);
                    nativeInput.removeEventListener("change", onNativeSync);
                    nativeInput.removeEventListener("spendly:range-sync", onNativeSync);
                } else {
                    rootEl.removeEventListener("keydown", onKeyDown);
                }
                if (svgFilter) svgFilter.destroy();
                instancesByTarget.delete(targetEl);
                allInstances.delete(controller);
            },
        };

        instancesByTarget.set(targetEl, controller);
        allInstances.add(controller);
        return controller;
    }

    const pillOpticsCache = new WeakMap();

    /**
     * Attach optical SDF refraction + 3-pass R/G/B dispersion (or CSS prismatic fallback)
     * to segmented .liquid-slider-pill droplets across Spendly controls.
     */
    function enhancePill(pillEl, userOpts) {
        if (!pillEl) return null;
        const existing = pillOpticsCache.get(pillEl);
        if (existing) return existing;

        const opts = Object.assign(
            {
                refractionStrength: 0.92,
                chromaticAberration: 0.95,
            },
            userOpts || {}
        );

        const svgCapable = detectSvgBackdropSupport();
        const sdfUrl = svgCapable ? buildSdfDisplacementMap(168, 64, 24, 14) : "";
        const svgFilter = sdfUrl ? createSvgFilterNodes(sdfUrl) : null;
        const activeSvg = Boolean(svgCapable && svgFilter);

        pillEl.classList.toggle("is-svg-pill-optics", activeSvg);
        pillEl.classList.toggle("is-fallback-pill-optics", !activeSvg);
        if (activeSvg && svgFilter) {
            pillEl.style.setProperty("--lg-pill-filter-url", `url(#${svgFilter.filterId})`);
            svgFilter.updateScales(8.5 * opts.refractionStrength, 1.8 * opts.chromaticAberration);
        }

        const pillCtrl = {
            getMode: function () {
                return activeSvg ? "advanced" : "fallback";
            },
            setMotion: function (speedPxSec, isGrabbing) {
                const velNorm = clamp((speedPxSec || 0) / 1400, 0, 1);
                const grabBoost = isGrabbing ? 0.25 : 0;
                pillEl.style.setProperty("--lg-dispersion", clamp(velNorm + grabBoost, 0, 1).toFixed(3));
                pillEl.style.setProperty("--lg-grab", isGrabbing ? "1" : "0");
                if (activeSvg && svgFilter) {
                    const base = (8.5 + grabBoost * 3.0 + velNorm * 5.2) * opts.refractionStrength;
                    const spread = (1.8 + grabBoost * 1.4 + velNorm * 3.4) * opts.chromaticAberration;
                    svgFilter.updateScales(base, spread);
                }
            },
            destroy: function () {
                if (svgFilter) svgFilter.destroy();
                pillOpticsCache.delete(pillEl);
            },
        };

        pillOpticsCache.set(pillEl, pillCtrl);
        return pillCtrl;
    }

    function initAll() {
        if (typeof document === "undefined") return;
        document.querySelectorAll("[data-liquid-range]").forEach(function (el) {
            createLiquidRangeSlider(el);
        });
        document.querySelectorAll('input[type="range"]').forEach(function (inputEl) {
            createLiquidRangeSlider(inputEl);
        });
    }

    if (typeof document !== "undefined") {
        if (document.readyState === "loading") {
            document.addEventListener("DOMContentLoaded", initAll);
        } else {
            initAll();
        }
    }

    window.SpendlyLiquidRangeSlider = {
        create: createLiquidRangeSlider,
        enhanceInput: createLiquidRangeSlider,
        enhancePill: enhancePill,
        get: function (el) {
            return instancesByTarget.get(el) || null;
        },
        syncAll: function () {
            allInstances.forEach(function (inst) {
                inst.syncLayout();
            });
        },
        setForceFallback: function (force) {
            globalForceFallback = force === null || force === undefined ? null : Boolean(force);
            allInstances.forEach(function (inst) {
                inst.syncOpticsMode();
                inst.syncLayout();
            });
        },
        detectSvgBackdropSupport: detectSvgBackdropSupport,
        buildSdfDisplacementMap: buildSdfDisplacementMap,
    };
})();
