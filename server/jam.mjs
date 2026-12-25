// A Jam: people on the same Wi-Fi add songs to what this computer is playing.
//
// The main server only answers this computer. A Jam opens a second, separate
// server that knows nothing but the guest page, and only under a secret link.
import crypto from "node:crypto";
import http from "node:http";
import { JAM_PAGE } from "./jam-page.mjs";
import { isAllowedHost } from "./security.mjs";
import { lanAddress } from "./net.mjs";

const MAX_PENDING = 50;
const PER_MINUTE = { search: 12, add: 15 };
/** A Jam ends by itself when the computer's app has been gone this long. */
const HOST_GONE_MS = 15 * 60_000;
const ID = /^[A-Za-z0-9_-]{6,20}$/;

const text = (value, max) => (typeof value === "string" ? value.trim().slice(0, max) : "");

const song = (value) => ({
  title: text(value?.title, 200),
  artist: text(value?.artist, 200),
});

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

export function readJson(req, maxBytes) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error("too large"));
        req.destroy();
      } else chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

/** search(query) resolves to yt-dlp style entries. */
export function createJam({ search, findAddress = lanAddress, hostGoneMs = HOST_GONE_MS }) {
  let server = null;
  let session = null;
  let watch = null;

  function tooMany(kind, ip) {
    const now = Date.now();
    const key = `${kind}:${ip}`;
    const recent = (session.hits.get(key) ?? []).filter((at) => now - at < 60_000);
    recent.push(now);
    session.hits.set(key, recent);
    return recent.length > PER_MINUTE[kind];
  }

  const sameToken = (given) =>
    session && given.length === session.token.length &&
    crypto.timingSafeEqual(Buffer.from(given), Buffer.from(session.token));

  async function handle(req, res) {
    const url = new URL(req.url || "/", "http://jam");
    const match = /^\/j\/([a-f0-9]{32})(?:\/(state|search|add))?$/.exec(url.pathname);
    // The Host check stops a web page from reaching the Jam through a domain name.
    if (!match || !isAllowedHost(req.headers.host) || !sameToken(match[1])) {
      res.statusCode = 404;
      res.end();
      return;
    }
    const action = match[2];
    const ip = req.socket.remoteAddress || "";
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Content-Type-Options", "nosniff");

    if (!action && req.method === "GET") {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src https://i.ytimg.com; form-action 'none'; base-uri 'none'"
      );
      res.end(JAM_PAGE);
    } else if (action === "state" && req.method === "GET") {
      send(res, 200, session.state);
    } else if (action === "search" && req.method === "GET") {
      const q = text(url.searchParams.get("q"), 100);
      if (!q) return send(res, 400, { error: "Type something to search for." });
      if (tooMany("search", ip)) return send(res, 429, { error: "Slow down a little and try again." });
      try {
        const entries = await search(q);
        send(res, 200, {
          results: entries.map((e) => ({
            id: e.id,
            title: e.title || "Untitled",
            artist: e.uploader || e.channel || "Unknown Artist",
            duration: e.duration ?? 0,
          })),
        });
      } catch {
        send(res, 502, { error: "Search failed. Try again." });
      }
    } else if (action === "add" && req.method === "POST") {
      // Requiring JSON means another website cannot post here with a plain form.
      if (!String(req.headers["content-type"]).startsWith("application/json")) {
        return send(res, 415, { error: "Send JSON." });
      }
      const body = await readJson(req, 4000).catch(() => null);
      if (!session) return send(res, 404, { error: "The Jam has ended." });
      if (!body || !ID.test(body.id) || !text(body.title, 200)) {
        return send(res, 400, { error: "That song could not be added." });
      }
      if (tooMany("add", ip)) return send(res, 429, { error: "That's a lot of songs. Wait a minute." });
      if (session.pending.length >= MAX_PENDING) return send(res, 429, { error: "The queue is full." });
      session.pending.push({
        seq: ++session.added,
        id: body.id,
        ...song(body),
        duration: Number.isFinite(body.duration) ? Math.max(0, body.duration) : 0,
        name: text(body.name, 30) || "A guest",
      });
      send(res, 200, { ok: true });
    } else {
      res.statusCode = 405;
      res.end();
    }
  }

  function listen() {
    return new Promise((resolve, reject) => {
      const next = http.createServer((req, res) => {
        handle(req, res).catch(() => {
          if (!res.headersSent) res.statusCode = 500;
          res.end();
        });
      });
      next.once("error", reject);
      next.listen(0, "0.0.0.0", () => {
        next.unref();
        resolve(next);
      });
    });
  }

  let starting = null;
  /** Goes up with each stop, so a start still on its way knows it was called off. */
  let stops = 0;
  const link = () => `http://${session.address}:${server.address().port}/j/${session.token}`;

  return {
    /** Returns { url }, or null when there is no home network. */
    async start() {
      const address = findAddress();
      if (!address) return null;
      const before = stops;
      starting ??= (async () => {
        const opened = server ?? (await listen());
        // Stopped while the door was being opened: shut it again.
        if (before !== stops) return void opened.close();
        server = opened;
        session ??= {
          token: crypto.randomBytes(16).toString("hex"),
          address,
          pending: [],
          added: 0,
          hits: new Map(),
          state: { nowPlaying: null, queue: [] },
          seen: Date.now(),
        };
        watch ??= setInterval(() => {
          if (session && Date.now() - session.seen > hostGoneMs) stop();
        }, Math.min(60_000, hostGoneMs));
        watch.unref?.();
      })().finally(() => (starting = null));
      await starting;
      return session ? { url: link() } : null;
    },
    status: () => ({ url: session ? link() : null }),
    /** The host reports what is playing and collects the songs guests added. */
    sync(report) {
      if (!session) return null;
      session.seen = Date.now();
      session.state = {
        nowPlaying: report?.nowPlaying ? song(report.nowPlaying) : null,
        queue: (Array.isArray(report?.queue) ? report.queue : []).slice(0, 15).map(song),
      };
      // Sent again each time until confirmed: a lost reply loses nothing.
      const got = Number(report?.got) || 0;
      session.pending = session.pending.filter((song) => song.seq > got);
      return [...session.pending];
    },
    stop,
  };

  function stop() {
    stops += 1;
    session = null;
    clearInterval(watch);
    watch = null;
    server?.close();
    server?.closeAllConnections();
    server = null;
  }
}
