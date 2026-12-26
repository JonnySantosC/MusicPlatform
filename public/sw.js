// Monkey Music service worker. `npm run build` fills in the two values below, so
// every build is detected as an update by the browser and the installed app.
const BUILD_ID = "__MONKEY_BUILD_ID__";
const PRECACHE = [/*__MONKEY_PRECACHE__*/];

const CACHE_NAME = `monkey-${BUILD_ID}`;
// Songs, covers and words kept on this device (src/phoneStore.ts). It outlives updates.
const PHONE_CACHE = "monkey-phone";
// The computer itself has its files at hand: nothing is answered for it here.
const ON_COMPUTER = ["localhost", "127.0.0.1", "[::1]", "tauri.localhost"].includes(self.location.hostname);
// Without these the app cannot open; the pictures and names are only nice to have.
const SHELL = ["/index.html"];
const EXTRAS = ["/manifest.json", "/manifest.es.json", "/icon-192.png", "/apple-touch-icon.png", "/icon-512.png", "/icon-maskable-512.png"];
const fresh = (url) => new Request(url, { cache: "reload" });

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      // All of the app or none of it: half a version must never take over.
      await cache.addAll([...SHELL, ...PRECACHE].map(fresh));
      // One picture that will not load must not hold the update back.
      await Promise.all(EXTRAS.map((url) => cache.add(fresh(url)).catch(() => {})));
    })
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME && k !== PHONE_CACHE).map((k) => caches.delete(k)))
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

/**
 * The network's answer, unless it takes too long, says the server behind the
 * address is gone (a computer that is off only never answers), or will not let
 * this device in: what is kept here still opens and plays.
 */
function inTime(network, ms) {
  return new Promise((resolve, reject) => {
    const late = setTimeout(() => reject(new Error("no answer")), ms);
    network.then(
      (res) => {
        clearTimeout(late);
        if (res.status === 403 || (res.status >= 502 && res.status <= 504)) reject(new Error("no answer for us"));
        else resolve(res);
      },
      (err) => {
        clearTimeout(late);
        reject(err);
      }
    );
  });
}

/** The newest from the server, or the copy kept here when the server is gone. */
async function newestOr(request, key) {
  const network = fetch(request);
  try {
    const res = await inTime(network, 3000);
    // A server that answers but cannot give the app: the copy kept here will do.
    if (res.status >= 500 || (res.status === 404 && request.mode === "navigate")) {
      const saved = await (await caches.open(CACHE_NAME)).match(key);
      if (saved) return saved;
    }
    return res;
  } catch {
    const cache = await caches.open(CACHE_NAME);
    // Nothing kept: waiting is better than failing.
    return (await cache.match(key)) || network;
  }
}

// The song last read, so that each jump within it is not another read of the
// whole file. "x-saved" changes when a copy is taken again.
let lastRead = null;
function contents(saved, key) {
  const stamp = `${key} ${saved.headers.get("x-saved")}`;
  if (lastRead?.stamp !== stamp) lastRead = { stamp, blob: saved.blob() };
  return lastRead.blob;
}

/** The part of a song the player asked for. */
async function stretch(saved, key, range) {
  const blob = await contents(saved, key);
  const headers = { "Content-Type": saved.headers.get("content-type") || "audio/mp4", "Accept-Ranges": "bytes" };
  const asked = /^bytes=(\d*)-(\d*)$/.exec(range || "");
  if (!asked || (!asked[1] && !asked[2])) {
    return new Response(blob, { status: 200, headers: { ...headers, "Content-Length": String(blob.size) } });
  }
  // "bytes=-500" asks for the last 500.
  const start = asked[1] ? Number(asked[1]) : Math.max(0, blob.size - Number(asked[2]));
  const end = asked[1] && asked[2] ? Math.min(Number(asked[2]), blob.size - 1) : blob.size - 1;
  if (start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${blob.size}` } });
  return new Response(blob.slice(start, end + 1), {
    status: 206,
    headers: { ...headers, "Content-Length": String(end - start + 1), "Content-Range": `bytes ${start}-${end}/${blob.size}` },
  });
}

const json = (body) => new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
const kept = async (key) => (await caches.open(PHONE_CACHE)).match(key);

/** A song from this device when it holds it, whatever address the player uses. */
async function song(request, url, id) {
  // "fresh": a new copy is being taken.
  if (url.searchParams.get("fresh")) return fetch(request);
  // "as": another upload's audio, played for this one, and saved under it.
  const as = url.searchParams.get("as");
  let key = `/phone/audio/${as}`;
  let saved = as ? await kept(key) : undefined;
  if (saved && saved.headers.get("x-from") !== id) saved = undefined;
  if (!saved) {
    key = `/phone/audio/${id}`;
    saved = await kept(key);
  }
  if (!saved) return fetch(request);
  if (url.searchParams.get("warm")) return json({ warming: false });
  return stretch(saved, key, request.headers.get("range"));
}

/** The computer's answer, or the one kept here when it cannot be asked. */
async function answerOr(request, key) {
  const network = fetch(request);
  try {
    return await inTime(network, 4000);
  } catch {
    // Nothing kept: a late answer will still do, and none at all is said plainly.
    return (await kept(key)) || network.catch(() => new Response(null, { status: 504 }));
  }
}

/** What this device can answer itself; null leaves the request alone. */
function fromPhone(request, url) {
  const path = url.pathname;
  // A song the app knows is not kept here goes straight to the computer. An
  // iPhone can stop a song that passes through here once the app is put away.
  if (url.searchParams.get("live")) return null;
  if (path.startsWith("/api/stream/") && path !== "/api/stream/cleanup") {
    return song(request, url, path.slice("/api/stream/".length));
  }
  if (path === "/api/discover/book/play" || (path === "/api/discover/podcast/play" && url.searchParams.get("as"))) {
    return song(request, url, url.searchParams.get("as"));
  }
  if (path.startsWith("/api/cover/")) {
    return kept(path).then((saved) => saved || fetch(request));
  }
  if (path === "/api/lyrics") {
    const words = new URLSearchParams({ title: url.searchParams.get("title"), artist: url.searchParams.get("artist") });
    return answerOr(request, `/api/lyrics?${words}`);
  }
  if (path === "/api/lyrics/captions") return answerOr(request, path + url.search);
  return null;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) {
    const answer = ON_COMPUTER ? null : fromPhone(req, url);
    if (answer) event.respondWith(answer);
    return;
  }

  // Page loads: always the newest from the server; cache only when it is off.
  if (req.mode === "navigate") {
    event.respondWith(newestOr(req, "/index.html"));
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
  event.respondWith(newestOr(req, req).catch(() => fromCache(req)));
});
