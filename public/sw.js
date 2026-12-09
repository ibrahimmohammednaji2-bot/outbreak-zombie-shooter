/*
 * The service worker: what lets the game be installed as an app (on a phone,
 * and as the Play Store's Trusted Web Activity), and still open without a
 * connection once it has been played.
 *
 * The page itself is always fetched fresh first, so an update reaches players
 * the moment it is published; the cached copy is only the fallback when there
 * is no network. Vite's built files have their content hash in the name, so
 * those are safe to serve from the cache for good.
 */
const CACHE = "zombie-attack-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  const url = new URL(req.url);
  if (url.pathname.includes("/api/")) return; // the payment server, never cached

  // the hashed build files: from the cache when there, kept once fetched
  if (url.pathname.includes("/assets/")) {
    e.respondWith(
      caches.open(CACHE).then(async (c) => {
        const hit = await c.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) c.put(req, res.clone());
        return res;
      }),
    );
    return;
  }

  // everything else: the network first, the last copy if it is down
  e.respondWith(
    fetch(req)
      .then((res) => {
        // cloned now, before the page starts reading the body: a clone taken after that throws,
        // which is why the page itself was never kept for playing offline
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit ?? caches.match("./"))),
  );
});
