// Production server: the API plus the built web app, on one address.
import http from "node:http";
import path from "node:path";
import { createMonkeyApiMiddleware, downloaderReady, keepUnpacked, keepYtDlpFresh, killAllChildren } from "./backend.mjs";
import { isAllowedRequest } from "./security.mjs";
import { createStaticHandler } from "./static.mjs";
import { createLanGate, loadKey, OPEN_FILES } from "./lan-gate.mjs";
import { ownerLogin, securePort } from "./tailscale.mjs";
import { createPeopleCheck, PEOPLE_FILE } from "./people.mjs";
import { createDevices, DEVICES_FILE, waitingPage } from "./devices.mjs";

// Any address other devices can reach needs the phone lock, however it was asked for.
const exposed = Boolean(process.env.HOST) && !["localhost", "127.0.0.1", "::1"].includes(process.env.HOST);
const LAN = process.env.MONKEY_LAN === "1" || exposed;
// Phones by way of Tailscale's https address only: nothing listens on the Wi-Fi.
const PRIVATE = !exposed && process.env.MONKEY_PRIVATE === "1";
const PORT = Number(process.env.PORT || 4173);
// "localhost" can mean IPv4 or IPv6, so listen on both.
const HOSTS = process.env.HOST ? [process.env.HOST] : LAN ? ["0.0.0.0"] : ["127.0.0.1", "::1"];

// Other devices need this to get in; the computer itself does not.
const lanKey = LAN || PRIVATE ? loadKey(path.resolve(process.cwd(), ".lan-key")) : null;
const DIST = process.env.MONKEY_DIST || path.resolve(process.cwd(), "dist");
const lanBlocked = lanKey ? createLanGate(lanKey, { manifestFile: path.join(DIST, "manifest.json") }) : () => false;
// Who has been approved to come in by the https address.
const devices = lanKey ? createDevices({ file: path.resolve(process.cwd(), DEVICES_FILE) }) : null;
const apiMiddleware = createMonkeyApiMiddleware({ lan: LAN, phones: LAN || PRIVATE, lanKey, devices });
const serveStatic = createStaticHandler(DIST);

function notFound(res) {
  res.statusCode = 404;
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.end("Not found");
}

/** Answers a device that has not been approved on the computer yet. */
function unapproved(req, res) {
  const { pathname } = new URL(req.url || "/", "http://monkey");
  // The icons and the app's name are needed to add it to a Home Screen, and hold nothing.
  if (OPEN_FILES.has(pathname)) return false;
  const opening = req.headers["sec-fetch-mode"] === "navigate" || pathname === "/";
  const answer = devices.check(req, opening || pathname === "/api/health");
  if (answer.setCookie) res.setHeader("Set-Cookie", answer.setCookie);
  if (answer.ok) return false;
  res.statusCode = 403;
  res.setHeader("Cache-Control", "no-store");
  if (answer.code) res.setHeader("X-Monkey-Code", answer.code);
  if (opening) {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'");
    res.end(waitingPage(answer.code, /^es\b/i.test(req.headers["accept-language"] ?? "")));
  } else {
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.end("This device has not been approved on the computer.");
  }
  return true;
}

async function handle(req, res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (lanBlocked(req, res)) return;
  if (req.viaTailscale && unapproved(req, res)) return;
  const origin = req.headers.origin;

  // CORS is only granted to Monkey Music's own pages (Tauri uses a different origin).
  if (origin && isAllowedRequest(req)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET,HEAD,POST,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Range, Content-Type, x-monkey-ticketmaster");
    res.setHeader("Access-Control-Expose-Headers", "Content-Length, Content-Range, Accept-Ranges");
  }

  if (req.method === "OPTIONS") {
    res.statusCode = isAllowedRequest(req) ? 204 : 403;
    res.end();
    return;
  }

  if (!(req.url || "").startsWith("/api/")) {
    if (!(await serveStatic(req, res))) notFound(res);
    return;
  }

  await apiMiddleware(req, res, () => notFound(res));
}

function onRequest(req, res) {
  handle(req, res).catch((err) => {
    console.error("[monkey-server]", err);
    if (!res.headersSent) res.statusCode = 500;
    res.end();
  });
}

let listening = 0;
let failed = 0;
for (const host of HOSTS) {
  const server = http.createServer(onRequest);
  server.on("error", (err) => {
    failed += 1;
    // A machine without IPv6 is fine as long as IPv4 works (and vice versa).
    if (err.code === "EADDRINUSE" || failed === HOSTS.length) {
      console.error(`[monkey-server] cannot listen on port ${PORT}: ${err.message}`);
      process.exit(1);
    }
  });
  server.listen(PORT, host, () => {
    listening += 1;
    if (listening === 1) console.log(`[monkey-server] Monkey Music is at http://localhost:${PORT}`);
  });
}

// Where Tailscale's https address comes in (see tailscale.mjs). Only for this
// computer to connect to, and only when the key is there to lock it.
const SECURE_PORT = securePort();
if (lanKey && SECURE_PORT > 0 && SECURE_PORT !== PORT) {
  // Whose computer this is, asked again now and then: Tailscale may start late.
  let owner = null;
  const askOwner = async () => (owner = (await ownerLogin()) ?? owner);
  setInterval(askOwner, 30_000).unref();
  const who = createPeopleCheck({ file: path.resolve(process.cwd(), PEOPLE_FILE), owner: () => owner });

  const secure = http.createServer((req, res) => {
    req.viaTailscale = true;
    const visitor = who(req);
    if (visitor.refuse) {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
      res.end(visitor.refuse);
      return;
    }
    req.monkeyGuest = visitor.as === "guest";
    onRequest(req, res);
  });
  // The app works without it, so a port already in use stops nothing else.
  secure.on("error", (err) => console.error(`[monkey-server] no https front door on port ${SECURE_PORT}: ${err.message}`));
  askOwner().finally(() => secure.listen(SECURE_PORT, "127.0.0.1"));
}

if (process.env.MONKEY_NO_UNPACKED !== "1") keepUnpacked(path.resolve(process.cwd(), ".yt-dlp-fast"));

// Looked over now, so the first song does not wait for it.
downloaderReady().catch(() => {});

// The installed app names a file here to remember when yt-dlp was last updated.
if (process.env.MONKEY_UPDATE_STAMP) keepYtDlpFresh(process.env.MONKEY_UPDATE_STAMP);

// The desktop shell passes its own id: if it is force-closed, do not linger.
const parent = Number(process.env.MONKEY_PARENT_PID);
if (parent > 0) {
  setInterval(() => {
    try {
      process.kill(parent, 0);
    } catch (err) {
      if (err.code !== "ESRCH") return;
      killAllChildren();
      process.exit(0);
    }
  }, 5000).unref();
}

for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(signal, () => {
    killAllChildren();
    process.exit(0);
  });
}
