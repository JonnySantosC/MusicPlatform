// Monkey Music service worker. `npm run build` fills in the two values below, so
// every build is detected as an update by the browser and the installed app.
const BUILD_ID = "__MONKEY_BUILD_ID__";
const PRECACHE = [/*__MONKEY_PRECACHE__*/];

const CACHE_NAME = `monkey-${BUILD_ID}`;
const SHELL = ["/index.html", "/manifest.json", "/manifest.es.json", "/icon-192.png", "/apple-touch-icon.png", "/icon-512.png", "/icon-maskable-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        cache.addAll([...SHELL, ...PRECACHE].map((u) => new Request(u, { cache: "reload" })))
      )
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

async function fromCache(key) {
  const cache = await caches.open(CACHE_NAME);
  return (await cache.match(key)) || Response.error();
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  // Page loads: always the newest from the server; cache only when it is off.
  if (req.mode === "navigate") {
    event.respondWith(fetch(req).catch(() => fromCache("/index.html")));
    return;
  }

  // Built bundles have a unique name per version, so the cache is safe.
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(
      caches.match(req, { ignoreVary: true }).then(
        (cached) =>
          cached ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
            }
            return res;
          })
      )
    );
    return;
  }

  // Everything else: newest first.
  event.respondWith(fetch(req).catch(() => fromCache(req)));
});
