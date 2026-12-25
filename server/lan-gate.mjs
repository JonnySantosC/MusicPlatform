// "npm run app:lan" lets phones on the Wi-Fi use Monkey Music. Without this, anyone else
// on that Wi-Fi could use it too. Other devices need the secret link shown on
// the computer; the computer itself needs nothing.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/** Letters and numbers that are easy to tell apart when typed on a phone. */
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const LENGTH = 10;
const TRIES_PER_MINUTE = 20;
/** Needed to add the page to a phone's home screen; they hold no data. */
/** The same page about the app, in each language. */
const MANIFESTS = new Set(["/manifest.json", "/manifest.es.json"]);
export const OPEN_FILES = new Set([...MANIFESTS, "/icon-192.png", "/apple-touch-icon.png", "/icon-512.png", "/icon-maskable-512.png"]);

export function loadKey(file) {
  try {
    const saved = fs.readFileSync(file, "utf8").trim();
    if (saved.length === LENGTH) return saved;
  } catch {}
  const key = Array.from({ length: LENGTH }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join("");
  try {
    fs.writeFileSync(file, key, { mode: 0o600 });
  } catch {}
  return key;
}

export const isLoopbackAddress = (address) => ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(address ?? "");

/**
 * Returns a check that answers the request itself when it is not allowed in.
 * With `manifestFile`, a phone that adds Monkey Music to its Home Screen keeps the key.
 */
const MOST_GUESSERS = 500;

/**
 * Makes room among those who guessed wrong. Anyone still shut out is kept for
 * as long as possible, so a crowd of new addresses cannot wipe their count.
 */
export function forget(wrong, now, most = MOST_GUESSERS) {
  const shutOut = (tries) => tries.filter((at) => now - at < 60_000).length >= TRIES_PER_MINUTE;
  for (const [from, tries] of wrong) {
    if (wrong.size <= most) return;
    if (!shutOut(tries)) wrong.delete(from);
  }
  // Every one of them is shut out: the oldest goes.
  for (const from of wrong.keys()) {
    if (wrong.size <= most) return;
    wrong.delete(from);
  }
}

export function createLanGate(key, { manifestFile } = {}) {
  const wrong = new Map();
  // Compared as bytes: a guess with accents has more bytes than characters.
  const secret = Buffer.from(key);
  const matches = (given) => {
    if (typeof given !== "string") return false;
    const guess = Buffer.from(given);
    return guess.length === secret.length && crypto.timingSafeEqual(guess, secret);
  };

  const refuse = (res, status, message) => {
    res.statusCode = status;
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.end(message);
    return true;
  };

  return function blocked(req, res) {
    // Tailscale hands its visitors in from this computer itself: they need the
    // key like any other device, and are told apart by the address it passes on.
    const from = req.viaTailscale
      ? String(req.headers["x-forwarded-for"] ?? "tailscale").split(",")[0].trim()
      : req.socket?.remoteAddress;
    if (!req.viaTailscale && isLoopbackAddress(from)) return false;
    let url;
    try {
      url = new URL(req.url || "/", "http://monkey");
    } catch {
      return refuse(res, 400, "Bad address");
    }
    const cookie = /(?:^|;\s*)monkey_key=([a-z0-9]+)/.exec(req.headers.cookie || "")?.[1];
    // An iPhone's Home Screen app has its own cookies, apart from Safari's, so
    // it is opened with the key. Only asked for by a phone already let in.
    if (manifestFile && MANIFESTS.has(url.pathname) && matches(cookie)) {
      try {
        const manifest = { ...JSON.parse(fs.readFileSync(path.join(path.dirname(manifestFile), url.pathname.slice(1)), "utf8")), start_url: `/?key=${key}` };
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/manifest+json");
        res.setHeader("Cache-Control", "no-store");
        res.end(JSON.stringify(manifest));
        return true;
      } catch {}
    }
    if (matches(cookie) || OPEN_FILES.has(url.pathname)) return false;

    const now = Date.now();
    const recent = (wrong.get(from) ?? []).filter((at) => now - at < 60_000);
    if (recent.length >= TRIES_PER_MINUTE) return refuse(res, 429, "Too many tries. Wait a minute.");

    const given = url.searchParams.get("key");
    if (matches(given)) {
      url.searchParams.delete("key");
      res.statusCode = 302;
      res.setHeader("Set-Cookie", `monkey_key=${key}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax${req.viaTailscale ? "; Secure" : ""}`);
      res.setHeader("Location", `${url.pathname}${url.search}`);
      res.setHeader("Cache-Control", "no-store");
      res.end();
      return true;
    }
    if (given !== null || cookie) {
      recent.push(now);
      wrong.delete(from); // put back at the end: the newest
      wrong.set(from, recent);
      if (wrong.size > MOST_GUESSERS) forget(wrong, now);
    }
    return refuse(res, 403, "This Monkey Music is locked. Open the full link shown on the computer, under Library.");
  };
}
