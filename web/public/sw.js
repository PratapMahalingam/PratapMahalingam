// Caches only the static shell. API responses and authenticated pages are NEVER cached (private data, and a stale tracker would mislead).
const SHELL = "elsewhere-shell-v1", FILES = ["/manifest.webmanifest", "/icon-192.png", "/icon-512.png"];
self.addEventListener("install", e => e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES))));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== SHELL).map(k => caches.delete(k))))));
self.addEventListener("fetch", e => { const u = new URL(e.request.url); if (e.request.method === "GET" && FILES.includes(u.pathname)) e.respondWith(caches.match(e.request).then(r => r || fetch(e.request))); });
