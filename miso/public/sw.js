// MISO service worker: app-shell offline support. API responses are never cached.
const V = "miso-v1";
const SHELL = ["/", "/discover", "/miso", "/applications", "/profile", "/offline.html", "/manifest.webmanifest", "/icons/icon-192.png"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(V).then((c) => Promise.allSettled(SHELL.map((u) => c.add(u)))).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (e) => {
  const r = e.request; const u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin || u.pathname.startsWith("/api/")) return;
  if (r.mode === "navigate") {
    e.respondWith(fetch(r).then((res) => { const cp = res.clone(); caches.open(V).then((c) => c.put(r, cp)); return res; }).catch(() => caches.match(r).then((m) => m || caches.match("/offline.html"))));
    return;
  }
  e.respondWith(caches.match(r).then((m) => m || fetch(r).then((res) => { if (res.ok && (u.pathname.startsWith("/_next/static/") || u.pathname.startsWith("/icons/") || /\.(woff2?|mjs|png|svg)$/.test(u.pathname))) { const cp = res.clone(); caches.open(V).then((c) => c.put(r, cp)); } return res; })));
});
