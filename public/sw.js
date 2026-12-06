// SecondEar Service Worker: enables Android WebAPK media & text share_target and offline shell resilience.
const CACHE = "secondear-v33";
const SHARE_CACHE = "secondear-share-v1";
const SHARE_KEY = "/__shared_media__";
const ASSETS = [
  "/",
  "/index.html",
  "/styles.css?v=33",
  "/app.js?v=33",
  "/voice.js?v=33",
  "/rules.js?v=33",
  "/clarifiers-i18n.js",
  "/stages.js?v=33",
  "/circle.js?v=33",
  "/guided.js?v=33",
  "/i18n.js?v=33",
  "/panic.js?v=33",
  "/favicon.svg?v=33",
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
      .then(keys => Promise.all(keys.filter(k => k.startsWith("secondear-") && k !== CACHE && k !== SHARE_CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Android WebAPK Share Target (screenshots, voice notes, recordings, or text shared from WhatsApp/SMS).
  if (request.method === "POST" && url.pathname === "/share") {
    event.respondWith((async () => {
      try {
        const form = await request.formData();
        const title = String(form.get("title") || "");
        const text = String(form.get("text") || "");
        const link = String(form.get("url") || "");
        const sharedText = [title, text, link].filter(Boolean).join(" ").trim();
        const files = form.getAll("media");
        const file = files.find(f => f && typeof f === "object" && "arrayBuffer" in f && f.size > 0);
        if (file && file.size <= 10 * 1024 * 1024) {
          const cache = await caches.open(SHARE_CACHE);
          const headers = new Headers({
            "Content-Type": file.type || "application/octet-stream",
            "X-Shared-Filename": encodeURIComponent(file.name || "shared-media"),
            "X-Shared-Text": encodeURIComponent(sharedText.slice(0, 6000))
          });
          await cache.put(SHARE_KEY, new Response(file.stream(), { headers }));
          return Response.redirect("/?shared=media", 303);
        }
        const target = sharedText ? `/?text=${encodeURIComponent(sharedText.slice(0, 6000))}` : "/";
        return Response.redirect(target, 303);
      } catch {
        return Response.redirect("/", 303);
      }
    })());
    return;
  }

  // One-time retrieval of the shared media blob handed off by POST /share.
  if (request.method === "GET" && url.pathname === SHARE_KEY) {
    event.respondWith((async () => {
      const cache = await caches.open(SHARE_CACHE);
      const hit = await cache.match(SHARE_KEY);
      if (hit) await cache.delete(SHARE_KEY);
      return hit || new Response(null, { status: 404 });
    })());
    return;
  }

  if (request.method !== "GET" || url.pathname.startsWith("/api/")) return;

  // Navigation (including /?text=... or /?shared=media): network first, cached app shell fallback when offline.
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
