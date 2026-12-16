(function () {
    "use strict";

    function clamp(val, min, max) {
        return Math.max(min, Math.min(max, val));
    }

    function lerp(a, b, t) {
        return a + (b - a) * t;
    }

    function prefersReducedMotion() {
        return Boolean(
            (window.SpendlyMotion &&
                typeof window.SpendlyMotion.prefersReducedMotion === "function" &&
                window.SpendlyMotion.prefersReducedMotion()) ||
                (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches)
        );
    }

    function isDarkTheme() {
        return !document.documentElement || document.documentElement.getAttribute("data-resolved-theme") !== "light";
    }

    /* ------------------------------------------------------------------ */
    /* Procedural Continuous-Curvature Edge Lensing Maps (SVG Backdrop)   */
    /* ------------------------------------------------------------------ */

    function buildSquircleLensDataUrl(width, height, cornerRadius, bezelDepth, peakStrength) {
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) return "";

        const img = ctx.createImageData(width, height);
        const data = img.data;
        const hx = width * 0.5;
        const hy = height * 0.5;
        const r = Math.min(cornerRadius, hx, hy);
        const bx = Math.max(0, hx - r);
        const by = Math.max(0, hy - r);
        const strength = clamp(peakStrength || 0.92, 0.2, 1.0);

        for (let y = 0; y < height; y += 1) {
            const py = Math.abs(y + 0.5 - hy);
            const sy = y + 0.5 < hy ? 1 : -1;
            for (let x = 0; x < width; x += 1) {
                const px = Math.abs(x + 0.5 - hx);
                const sx = x + 0.5 < hx ? 1 : -1;
                const dx = Math.max(px - bx, 0);
                const dy = Math.max(py - by, 0);

                let dEdge;
                let nx = 0;
                let ny = 0;

                if (dx > 0 || dy > 0) {
                    const cornerDist = Math.hypot(dx, dy) || 1;
                    dEdge = r - cornerDist;
                    nx = (dx / cornerDist) * sx;
                    ny = (dy / cornerDist) * sy;
                } else {
                    const distX = bx - px;
                    const distY = by - py;
                    dEdge = r + Math.min(distX, distY);
                    if (distX < distY) {
                        nx = sx;
                    } else {
                        ny = sy;
                    }
                }

                let rx = 128;
                let gy = 128;
                if (dEdge >= 0 && dEdge < bezelDepth) {
                    const u = 1 - dEdge / bezelDepth;
                    /* Smooth meniscus slope: zero kink inward, concentrated bend at curved perimeter */
                    const slope = Math.pow(u, 1.75) * (1 - 0.1 * u) * strength;
                    rx = Math.round(clamp(128 + nx * slope * 127, 0, 255));
                    gy = Math.round(clamp(128 + ny * slope * 127, 0, 255));
                }

                const idx = (y * width + x) * 4;
                data[idx] = rx;
                data[idx + 1] = gy;
                data[idx + 2] = 128;
                data[idx + 3] = 255;
            }
        }

        ctx.putImageData(img, 0, 0);
        return canvas.toDataURL("image/png");
    }

    function isTouchOrNarrowViewport() {
        return Boolean(
            (window.matchMedia && window.matchMedia("(pointer: coarse)").matches) ||
            (typeof window !== "undefined" && window.innerWidth <= 768)
        );
    }

    function supportsChromiumSvgBackdropLens() {
        if (typeof window === "undefined" || typeof CSS === "undefined" || typeof CSS.supports !== "function") {
            return false;
        }
        if (isTouchOrNarrowViewport()) {
            return false;
        }
        const ua = (navigator && navigator.userAgent) || "";
        const isBlink = (Boolean(window.chrome) || /Chrome|Chromium|Edg\//.test(ua)) && !/Firefox/.test(ua);
        if (!isBlink) return false;
        return CSS.supports("backdrop-filter", "url(#spendlyLiquidLens) blur(10px)");
    }

    function initSvgEdgeLensing() {
        const dockMap = document.getElementById("spendlyLiquidLensMap");
        const dropletMap = document.getElementById("spendlyDropletLensMap");
        if (!dockMap && !dropletMap) return;
        if (!supportsChromiumSvgBackdropLens()) return;

        try {
            if (dockMap) {
                const dockUrl = buildSquircleLensDataUrl(256, 64, 32, 12, 0.94);
                if (dockUrl) {
                    dockMap.setAttribute("href", dockUrl);
                }
            }
            if (dropletMap) {
                const dropletUrl = buildSquircleLensDataUrl(128, 64, 32, 15, 0.98);
                if (dropletUrl) {
                    dropletMap.setAttribute("href", dropletUrl);
                }
            }
            if (document.documentElement) {
                document.documentElement.classList.add("has-svg-backdrop-lens");
            }
        } catch (_err) {
            /* Graceful CSS blur fallback remains active */
        }
    }

    /* ------------------------------------------------------------------ */
    /* Color Parsing & Optical Spill Normalization                        */
    /* ------------------------------------------------------------------ */

    function parseCssColor(raw) {
        if (!raw) return null;
        const str = String(raw).trim();
        if (!str || str === "transparent" || str === "none") return null;

        const rgbMatch = str.match(/rgba?\(\s*([0-9.]+)[,\s]+([0-9.]+)[,\s]+([0-9.]+)(?:[,\s/]+([0-9.]+%?))?\s*\)/i);
        if (rgbMatch) {
            let alpha = 1;
            if (rgbMatch[4] !== undefined) {
                alpha = rgbMatch[4].endsWith("%") ? parseFloat(rgbMatch[4]) / 100 : parseFloat(rgbMatch[4]);
            }
            if (!(alpha > 0.04)) return null;
            return {
                r: clamp(Math.round(parseFloat(rgbMatch[1])), 0, 255),
                g: clamp(Math.round(parseFloat(rgbMatch[2])), 0, 255),
                b: clamp(Math.round(parseFloat(rgbMatch[3])), 0, 255),
                a: clamp(alpha, 0, 1),
            };
        }

        const hexMatch = str.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
        if (hexMatch) {
            let hex = hexMatch[1];
            if (hex.length === 3) {
                hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
            }
            return {
                r: parseInt(hex.slice(0, 2), 16),
                g: parseInt(hex.slice(2, 4), 16),
                b: parseInt(hex.slice(4, 6), 16),
                a: 1,
            };
        }
        return null;
    }

    function getChromaMetrics(c) {
        const rn = c.r / 255;
        const gn = c.g / 255;
        const bn = c.b / 255;
        const max = Math.max(rn, gn, bn);
        const min = Math.min(rn, gn, bn);
        const delta = max - min;
        const lum = (max + min) * 0.5;
        const sat = delta === 0 ? 0 : delta / (1 - Math.abs(2 * lum - 1) || 1);
        return { sat: sat, lum: lum, delta: delta };
    }

    function formatRgba(r, g, b, a) {
        return (
            "rgba(" +
            Math.round(clamp(r, 0, 255)) +
            ", " +
            Math.round(clamp(g, 0, 255)) +
            ", " +
            Math.round(clamp(b, 0, 255)) +
            ", " +
            clamp(a, 0, 1).toFixed(3) +
            ")"
        );
    }

    /* Soften pure UI pigments into realistic glass light scatter */
    function toOpticalSpillRgb(c, dark) {
        const lift = dark ? 0.24 : 0.10;
        const target = dark ? 245 : 230;
        return [
            c.r + (target - c.r) * lift,
            c.g + (target - c.g) * lift,
            c.b + (target - c.b) * lift,
        ];
    }

    /* ------------------------------------------------------------------ */
    /* Environment-Aware Ambient Colour Spill Engine                      */
    /* ------------------------------------------------------------------ */

    function initAmbientSpillSystem() {
        const dock = document.getElementById("liquidDock");
        const dockGlass = dock ? dock.querySelector(".liquid-dock-glass") : null;
        const root = document.documentElement;
        if (!root) return;

        const BASE_DARK = [
            { r: 86, g: 196, b: 255, a: 0.125, x: 14, y: 10 },  /* soft cyan-blue perimeter corner */
            { r: 168, g: 132, b: 255, a: 0.095, x: 82, y: 10 }, /* delicate violet corner */
            { r: 228, g: 118, b: 196, a: 0.078, x: 88, y: 90 }, /* muted magenta corner */
            { r: 248, g: 184, b: 104, a: 0.062, x: 20, y: 92 }, /* warm amber graze */
        ];

        const BASE_LIGHT = [
            { r: 44, g: 174, b: 248, a: 0.078, x: 14, y: 10 },
            { r: 146, g: 108, b: 242, a: 0.066, x: 82, y: 10 },
            { r: 224, g: 102, b: 178, a: 0.058, x: 88, y: 90 },
            { r: 238, g: 162, b: 68, a: 0.048, x: 20, y: 92 },
        ];

        function getBaseline() {
            return (isDarkTheme() ? BASE_DARK : BASE_LIGHT).map(function (item) {
                return Object.assign({}, item);
            });
        }

        const current = getBaseline();
        const target = getBaseline();
        let rafId = null;
        let lastTs = 0;

        const COLOR_PROBE_SELECTOR = [
            ".spending-card-stage",
            ".tx-row-icon",
            ".category-icon-tile",
            ".category-bar-fill",
            ".category-chart-segment",
            ".budget-bar-fill",
            ".insight-pill",
            ".btn-primary",
            ".nav-cta",
            ".hero-btn:not(.hero-btn-secondary)",
            ".story-atmo-orb",
            ".story-tbar",
            ".mockup-bar-fill",
            ".feature-icon",
            ".donut-slice",
            ".trend-bar",
        ].join(",");

        function extractElementColor(el) {
            if (!el) return null;
            const cs = window.getComputedStyle(el);
            if (!cs || cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity || "1") < 0.05) {
                return null;
            }

            if (el.classList.contains("spending-card-stage")) {
                const slots = [];
                ["--card-g1-color", "--card-g2-color", "--card-g3-color"].forEach(function (prop, idx) {
                    const parsed = parseCssColor(cs.getPropertyValue(prop));
                    if (parsed && getChromaMetrics(parsed).sat >= 0.14) {
                        slots.push({ color: parsed, relOffset: idx === 0 ? 0.22 : (idx === 1 ? 0.78 : 0.42) });
                    }
                });
                return slots.length ? { multi: slots } : null;
            }

            const candidates = [
                parseCssColor(cs.backgroundColor),
                parseCssColor(cs.color),
                parseCssColor(cs.borderColor),
                parseCssColor(cs.fill),
            ];
            for (let i = 0; i < candidates.length; i += 1) {
                const col = candidates[i];
                if (!col) continue;
                const metrics = getChromaMetrics(col);
                if (metrics.sat >= 0.16 && metrics.lum > 0.08 && metrics.lum < 0.94) {
                    return { single: col };
                }
            }
            return null;
        }

        function sampleEnvironment() {
            const dark = isDarkTheme();
            const base = getBaseline();
            const next = base.map(function (b) { return Object.assign({}, b); });
            const winH = window.innerHeight || 800;
            const winW = window.innerWidth || 1200;

            const dockRect = dock ? dock.getBoundingClientRect() : {
                left: winW * 0.5 - 180,
                right: winW * 0.5 + 180,
                top: winH - 72,
                bottom: winH - 18,
                width: 360,
                height: 54,
            };

            const probes = document.querySelectorAll(COLOR_PROBE_SELECTOR);
            const samples = [];

            probes.forEach(function (el) {
                if (dock && dock.contains(el)) return;
                if (el.closest("[hidden]")) return;
                const rect = el.getBoundingClientRect();
                if (!rect.width || !rect.height) return;
                if (rect.bottom < -120 || rect.top > winH + 120) return;

                const extracted = extractElementColor(el);
                if (!extracted) return;

                const dy = rect.bottom < dockRect.top
                    ? dockRect.top - rect.bottom
                    : (rect.top > dockRect.bottom ? rect.top - dockRect.bottom : 0);
                const ctaDampen = (el.classList.contains("btn-primary") || el.classList.contains("nav-cta")) ? 0.55 : 1.0;
                const proximity = (1 / (1 + dy / 170)) * ctaDampen;

                if (extracted.multi) {
                    extracted.multi.forEach(function (entry) {
                        const cx = rect.left + rect.width * entry.relOffset;
                        const relX = clamp(((cx - dockRect.left) / (dockRect.width || 360)) * 100, 8, 92);
                        samples.push({
                            color: entry.color,
                            relX: relX,
                            isUpper: (rect.top + rect.height * 0.5) <= (dockRect.top + dockRect.height * 0.5),
                            weight: proximity * 1.25,
                        });
                    });
                } else if (extracted.single) {
                    const cx = rect.left + rect.width * 0.5;
                    const relX = clamp(((cx - dockRect.left) / (dockRect.width || 360)) * 100, 6, 94);
                    samples.push({
                        color: extracted.single,
                        relX: relX,
                        isUpper: (rect.top + rect.height * 0.5) <= (dockRect.top + dockRect.height * 0.5),
                        weight: proximity,
                    });
                }
            });

            /* Separate nearby samples into asymmetric lateral & vertical pockets so light feels directional */
            const leftSamples = samples.filter(function (s) { return s.relX < 50; })
                .sort(function (a, b) { return b.weight - a.weight; });
            const rightSamples = samples.filter(function (s) { return s.relX >= 50; })
                .sort(function (a, b) { return b.weight - a.weight; });

            if (leftSamples.length) {
                const s0 = leftSamples[0];
                const blend = clamp(s0.weight * 0.58, 0.16, 0.65);
                const rgb = toOpticalSpillRgb(s0.color, dark);
                next[0].r = lerp(base[0].r, rgb[0], blend);
                next[0].g = lerp(base[0].g, rgb[1], blend);
                next[0].b = lerp(base[0].b, rgb[2], blend);
                next[0].a = clamp(base[0].a + s0.weight * (dark ? 0.036 : 0.022), dark ? 0.065 : 0.045, dark ? 0.160 : 0.105);
                next[0].x = lerp(base[0].x, clamp(s0.relX, 10, 38), 0.50);
                next[0].y = s0.isUpper ? 8 : 88;
            }

            if (rightSamples.length) {
                const s1 = rightSamples[0];
                const blend1 = clamp(s1.weight * 0.58, 0.16, 0.65);
                const rgb1 = toOpticalSpillRgb(s1.color, dark);
                next[1].r = lerp(base[1].r, rgb1[0], blend1);
                next[1].g = lerp(base[1].g, rgb1[1], blend1);
                next[1].b = lerp(base[1].b, rgb1[2], blend1);
                next[1].a = clamp(base[1].a + s1.weight * (dark ? 0.034 : 0.020), dark ? 0.060 : 0.042, dark ? 0.148 : 0.098);
                next[1].x = lerp(base[1].x, clamp(s1.relX, 60, 90), 0.50);
                next[1].y = s1.isUpper ? 10 : 88;
            }

            if (rightSamples.length > 1 || leftSamples.length > 1) {
                const s2 = rightSamples[1] || leftSamples[1];
                const blend2 = clamp(s2.weight * 0.48, 0.12, 0.52);
                const rgb2 = toOpticalSpillRgb(s2.color, dark);
                next[2].r = lerp(base[2].r, rgb2[0], blend2);
                next[2].g = lerp(base[2].g, rgb2[1], blend2);
                next[2].b = lerp(base[2].b, rgb2[2], blend2);
                next[2].a = clamp(base[2].a + s2.weight * (dark ? 0.024 : 0.016), dark ? 0.050 : 0.038, dark ? 0.122 : 0.088);
            }

            /* Warm counter-bounce only rises noticeably when warm UI hues are nearby */
            const warmSample = samples.find(function (s) {
                return s.color.r > s.color.b + 45 && s.weight > 0.28;
            });
            if (warmSample) {
                const rgb3 = toOpticalSpillRgb(warmSample.color, dark);
                next[3].r = lerp(base[3].r, rgb3[0], 0.48);
                next[3].g = lerp(base[3].g, rgb3[1], 0.48);
                next[3].b = lerp(base[3].b, rgb3[2], 0.48);
                next[3].a = clamp(base[3].a + warmSample.weight * (dark ? 0.032 : 0.018), dark ? 0.048 : 0.035, dark ? 0.115 : 0.082);
                next[3].x = clamp(lerp(base[3].x, warmSample.relX, 0.45), 14, 84);
            }

            for (let i = 0; i < 4; i += 1) {
                target[i] = next[i];
            }

            if (prefersReducedMotion()) {
                for (let j = 0; j < 4; j += 1) {
                    current[j] = Object.assign({}, target[j]);
                }
                commitVariables();
                return;
            }

            ensureSpillLoop();
        }

        function commitVariables() {
            const labels = ["a", "b", "c", "d"];
            for (let i = 0; i < 4; i += 1) {
                const p = current[i];
                const colStr = formatRgba(p.r, p.g, p.b, p.a);
                const globalColStr = formatRgba(p.r, p.g, p.b, p.a * 0.85);
                if (dockGlass) {
                    dockGlass.style.setProperty("--dock-spill-" + (i + 1) + "-color", colStr);
                    dockGlass.style.setProperty("--dock-spill-" + (i + 1) + "-x", p.x.toFixed(1) + "%");
                    dockGlass.style.setProperty("--dock-spill-" + (i + 1) + "-y", p.y.toFixed(1) + "%");
                }
                root.style.setProperty("--env-spill-" + labels[i] + "-color", globalColStr);
                root.style.setProperty("--env-spill-" + labels[i] + "-x", p.x.toFixed(1) + "%");
                root.style.setProperty("--env-spill-" + labels[i] + "-y", p.y.toFixed(1) + "%");
            }
        }

        function stepSpill(ts) {
            if (!lastTs) lastTs = ts;
            const dt = Math.min(0.05, Math.max(0.004, (ts - lastTs) / 1000));
            lastTs = ts;
            const alpha = 1 - Math.exp(-7.5 * dt);
            let maxDelta = 0;

            for (let i = 0; i < 4; i += 1) {
                const c = current[i];
                const t = target[i];
                ["r", "g", "b", "x", "y"].forEach(function (k) {
                    const diff = Math.abs(t[k] - c[k]);
                    if (diff > maxDelta) maxDelta = diff;
                    c[k] += (t[k] - c[k]) * alpha;
                });
                const da = Math.abs(t.a - c.a);
                if (da * 255 > maxDelta) maxDelta = da * 255;
                c.a += (t.a - c.a) * alpha;
            }

            commitVariables();

            if (maxDelta < 0.18) {
                for (let j = 0; j < 4; j += 1) {
                    current[j] = Object.assign({}, target[j]);
                }
                commitVariables();
                rafId = null;
                lastTs = 0;
                return;
            }

            rafId = window.requestAnimationFrame(stepSpill);
        }

        function ensureSpillLoop() {
            if (!rafId) {
                lastTs = 0;
                rafId = window.requestAnimationFrame(stepSpill);
            }
        }

        let sampleScheduled = false;
        let sampleThrottleTimer = 0;
        let lastSampleTs = 0;

        function runScheduledSample() {
            sampleScheduled = false;
            lastSampleTs = performance.now ? performance.now() : Date.now();
            sampleEnvironment();
        }

        function scheduleSample() {
            const mobileMode = isTouchOrNarrowViewport();
            if (!mobileMode) {
                if (sampleScheduled) return;
                sampleScheduled = true;
                window.requestAnimationFrame(runScheduledSample);
                return;
            }
            const now = performance.now ? performance.now() : Date.now();
            const elapsed = now - lastSampleTs;
            if (elapsed >= 220) {
                if (sampleThrottleTimer) {
                    window.clearTimeout(sampleThrottleTimer);
                    sampleThrottleTimer = 0;
                }
                if (!sampleScheduled) {
                    sampleScheduled = true;
                    window.requestAnimationFrame(runScheduledSample);
                }
                return;
            }
            if (!sampleThrottleTimer) {
                sampleThrottleTimer = window.setTimeout(function () {
                    sampleThrottleTimer = 0;
                    if (!sampleScheduled) {
                        sampleScheduled = true;
                        window.requestAnimationFrame(runScheduledSample);
                    }
                }, Math.max(40, 220 - elapsed));
            }
        }

        window.addEventListener("scroll", scheduleSample, { passive: true });
        window.addEventListener("resize", scheduleSample, { passive: true });
        document.addEventListener("spendly:theme-change", function () {
            window.setTimeout(scheduleSample, 40);
        });

        const cardStage = document.getElementById("spendingCardStage");
        if (cardStage && "MutationObserver" in window) {
            const mo = new MutationObserver(scheduleSample);
            mo.observe(cardStage, { attributes: true, attributeFilter: ["style", "data-dominant-category", "data-empty"] });
        }

        const mainContent = document.querySelector(".main-content");
        if (mainContent && "MutationObserver" in window) {
            const contentMo = new MutationObserver(scheduleSample);
            contentMo.observe(mainContent, { childList: true, subtree: false });
        }

        window.addEventListener("load", scheduleSample);
        scheduleSample();

        return { refresh: scheduleSample };
    }

    /* ------------------------------------------------------------------ */
    /* Restrained Cursor-Responsive Illumination on Glass Surfaces        */
    /* ------------------------------------------------------------------ */

    function initCursorIllumination() {
        const finePointer = window.matchMedia && window.matchMedia("(pointer: fine)").matches;
        if (!finePointer || prefersReducedMotion()) return;

        const GLASS_SELECTOR = [
            "#liquidDock",
            ".top-brand",
            ".top-profile-pill",
            ".top-auth-pill",
            ".nav-cmd-trigger",
            ".dash-quick-bar-pill",
            ".glass-regular",
            ".glass-elevated",
            ".spendly-modal.is-open .spendly-modal-dialog",
            ".video-modal.is-open .video-modal-content",
        ].join(",");

        let activeHost = null;
        let curX = 50;
        let curY = 20;
        let curAlpha = 0;
        let targetX = 50;
        let targetY = 20;
        let targetAlpha = 0;
        let rafId = null;
        let lastTs = 0;

        function writeHostVars(host, x, y, alpha) {
            if (!host) return;
            host.style.setProperty("--glass-cursor-x", x.toFixed(1) + "%");
            host.style.setProperty("--glass-cursor-y", y.toFixed(1) + "%");
            host.style.setProperty("--glass-cursor-alpha", alpha.toFixed(3));
        }

        function stepLight(ts) {
            if (!lastTs) lastTs = ts;
            const dt = Math.min(0.05, Math.max(0.004, (ts - lastTs) / 1000));
            lastTs = ts;
            const k = 1 - Math.exp(-16 * dt);

            curX += (targetX - curX) * k;
            curY += (targetY - curY) * k;
            curAlpha += (targetAlpha - curAlpha) * k;

            if (activeHost) {
                writeHostVars(activeHost, curX, curY, curAlpha);
            }

            const settled =
                Math.abs(targetX - curX) < 0.2 &&
                Math.abs(targetY - curY) < 0.2 &&
                Math.abs(targetAlpha - curAlpha) < 0.01;

            if (settled) {
                curX = targetX;
                curY = targetY;
                curAlpha = targetAlpha;
                if (activeHost) {
                    writeHostVars(activeHost, curX, curY, curAlpha);
                    if (targetAlpha === 0) {
                        activeHost.classList.remove("has-cursor-light");
                        activeHost = null;
                    }
                }
                rafId = null;
                lastTs = 0;
                return;
            }

            rafId = window.requestAnimationFrame(stepLight);
        }

        function ensureLoop() {
            if (!rafId) {
                lastTs = 0;
                rafId = window.requestAnimationFrame(stepLight);
            }
        }

        document.addEventListener("pointermove", function (event) {
            const host = event.target && typeof event.target.closest === "function"
                ? event.target.closest(GLASS_SELECTOR)
                : null;

            if (!host) {
                if (activeHost && targetAlpha > 0) {
                    targetAlpha = 0;
                    ensureLoop();
                }
                return;
            }

            const rect = host.getBoundingClientRect();
            if (!rect.width || !rect.height) return;

            if (activeHost && activeHost !== host) {
                writeHostVars(activeHost, curX, curY, 0);
                activeHost.classList.remove("has-cursor-light");
            }

            const nx = clamp(((event.clientX - rect.left) / rect.width) * 100, 0, 100);
            const ny = clamp(((event.clientY - rect.top) / rect.height) * 100, 0, 100);

            if (activeHost !== host) {
                activeHost = host;
                curX = nx;
                curY = ny;
                host.classList.add("has-cursor-light");
            }

            targetX = nx;
            targetY = ny;
            targetAlpha = 1;
            ensureLoop();
        }, { passive: true });

        document.addEventListener("pointerleave", function () {
            if (activeHost) {
                targetAlpha = 0;
                ensureLoop();
            }
        });

        window.addEventListener("blur", function () {
            if (activeHost) {
                targetAlpha = 0;
                ensureLoop();
            }
        });
    }

    function initLiquidOptics() {
        initSvgEdgeLensing();
        const spill = initAmbientSpillSystem();
        initCursorIllumination();
        window.SpendlyLiquidOptics = {
            refreshAmbientSpill: spill ? spill.refresh : function () {},
        };
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initLiquidOptics);
    } else {
        initLiquidOptics();
    }
})();
