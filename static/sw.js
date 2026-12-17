/* ------------------------------------------------------------------ */
/* Spendly Service Worker — Static Asset Shell & Safe Offline Screen   */
/* Security guarantee: NEVER caches /api/*, receipts, or auth HTML     */
/* ------------------------------------------------------------------ */

const CACHE_VERSION = "spendly-static-v2";
const OFFLINE_URL = "/offline";
const PRECACHE_URLS = [
    OFFLINE_URL,
    "/static/css/style.css",
    "/static/css/landing.css",
    "/static/css/dashboard.css",
    "/static/css/profile.css",
    "/static/js/main.js",
    "/static/manifest.webmanifest",
    "/static/icons/spendly-icon.svg",
    "/static/icons/icon-192.png"
];

self.addEventListener("install", (event) => {
    event.waitUntil(
        caches.open(CACHE_VERSION)
            .then((cache) => cache.addAll(PRECACHE_URLS))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(
                keys
                    .filter((key) => key !== CACHE_VERSION)
                    .map((key) => caches.delete(key))
            ))
            .then(() => self.clients.claim())
    );
});

self.addEventListener("fetch", (event) => {
    const req = event.request;
    if (req.method !== "GET") {
        return;
    }

    const url = new URL(req.url);
    if (url.origin !== self.location.origin) {
        return;
    }

    /* Never cache financial APIs, uploaded media/receipts, range video streams, or authenticated documents */
    if (
        url.pathname.startsWith("/api/") ||
        url.pathname.startsWith("/media/") ||
        url.pathname.startsWith("/static/video/") ||
        url.pathname === "/sw.js" ||
        req.headers.has("range")
    ) {
        return;
    }

    if (req.mode === "navigate") {
        event.respondWith(
            fetch(req).catch(() => caches.match(OFFLINE_URL))
        );
        return;
    }

    if (url.pathname.startsWith("/static/") || url.pathname === OFFLINE_URL) {
        event.respondWith(
            caches.open(CACHE_VERSION).then((cache) =>
                cache.match(req).then((cached) => {
                    const networkFetch = fetch(req)
                        .then((response) => {
                            if (response && response.ok && response.type === "basic") {
                                cache.put(req, response.clone());
                            }
                            return response;
                        })
                        .catch(() => cached);
                    return cached || networkFetch;
                })
            )
        );
    }
});
