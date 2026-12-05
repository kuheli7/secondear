// SecondEar Service Worker: enables Android WebAPK share_target and full offline resilience.
const CACHE = "secondear-v27";
const ASSETS = [
  "/",
  "/index.html",
  "/styles.css?v=27",
  "/app.js?v=27",
  "/rules.js?v=27",
  "/stages.js?v=27",
  "/circle.js?v=27",
  "/guided.js?v=27",
  "/i18n.js?v=27",
  "/panic.js?v=27",
  "/favicon.svg?v=27",
  "/hero-grandmother.webp",
  "/icon-192.png",
  "/icon-512.png",
  "/manifest.webmanifest"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith("secondear-") && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  // Navigation (including /?text=... from share_target): network first, cached app shell fallback when offline.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(() => caches.match("/index.html").then(r => r || caches.match("/")))
    );
    return;
  }

  // Static assets: cache first, update from network in background.
  event.respondWith(
    caches.match(request).then(cached => {
      const net = fetch(request).then(res => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(request, copy)).catch(() => {});
        }
        return res;
      }).catch(() => cached);
      return cached || net;
    })
  );
});
