/* Keeps only the shell and hashed static files. Nothing from /api is ever stored, so no customer data stays on a phone. */
const C = "es-team-v1", SHELL = "/team";
self.addEventListener("install", (e) => { e.waitUntil(caches.open(C).then((c) => c.add(new Request(SHELL, { cache: "reload" })))); self.skipWaiting(); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== C).map((x) => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || u.pathname.startsWith("/api/")) return;
  if (e.request.mode === "navigate") { if (!u.pathname.startsWith("/team")) return; e.respondWith(fetch(e.request).then((r) => { if (r.ok && !r.redirected) { const x = r.clone(); void caches.open(C).then((c) => c.put(SHELL, x)); } return r; }).catch(() => caches.match(SHELL))); return; }
  if (/^\/(assets|fonts|brand)\//.test(u.pathname)) e.respondWith(caches.match(e.request).then((m) => m ?? fetch(e.request).then((r) => { if (r.ok) { const x = r.clone(); void caches.open(C).then((c) => c.put(e.request, x)); } return r; })));
});
