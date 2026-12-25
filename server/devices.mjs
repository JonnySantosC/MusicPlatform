// Each device that comes in by the https address is let in one at a time, by a
// click on the computer itself. It is given a secret of its own, so that one
// phone can be shut out (lost, sold, lent) without touching the others, and a
// link or an account falling into other hands is still not enough.
import crypto from "node:crypto";
import fs from "node:fs";

export const DEVICES_FILE = ".devices.json";
const COOKIE = "monkey_device";
/** The longest a browser keeps a cookie. Each visit starts it again. */
const KEPT_SECONDS = 400 * 24 * 60 * 60;
const MOST_WAITING = 10;
const WAIT_MS = 15 * 60 * 1000;
/** How often "last seen" is written down. */
const SEEN_EVERY = 5 * 60 * 1000;

const hashOf = (token) => crypto.createHash("sha256").update(token).digest("hex");

export function deviceName(agent = "") {
  if (/iPhone/.test(agent)) return "iPhone";
  if (/iPad/.test(agent)) return "iPad";
  if (/Android/.test(agent)) return "Android";
  if (/Windows/.test(agent)) return "Windows";
  if (/Macintosh/.test(agent)) return "Mac";
  return "Device";
}

export function createDevices({ file, now = Date.now, log = console.log }) {
  let list = [];
  try {
    const saved = JSON.parse(fs.readFileSync(file, "utf8"));
    if (Array.isArray(saved)) list = saved.filter((d) => typeof d?.hash === "string" && typeof d?.id === "string");
  } catch {}

  const save = () => {
    try {
      fs.writeFileSync(`${file}.new`, JSON.stringify(list, null, 2), { mode: 0o600 });
      fs.renameSync(`${file}.new`, file);
    } catch (err) {
      log(`[monkey-server] could not save the device list: ${err.message}`);
    }
  };

  /** A request nobody approved does not stay on the list for ever. */
  const tidy = () => {
    const before = list.length;
    list = list.filter((d) => d.approved || now() - d.seen < WAIT_MS);
    if (list.length !== before) save();
  };

  const cookie = (token) => `${COOKIE}=${token}; Path=/; Max-Age=${KEPT_SECONDS}; HttpOnly; Secure; SameSite=Lax`;

  /**
   * Whether this request comes from an approved device. `ask` says that it may
   * be put on the waiting list: opening the app, not every picture it loads.
   */
  function check({ headers }, ask) {
    tidy();
    const login = String(headers["tailscale-user-login"] ?? "").toLowerCase();
    const token = /(?:^|;\s*)monkey_device=([A-Za-z0-9_-]{20,100})/.exec(headers.cookie ?? "")?.[1];
    const hash = token ? hashOf(token) : "";
    // Tied to the account too: copied to someone else's device it opens nothing.
    const known = hash ? list.find((d) => d.hash === hash && d.login === login) : undefined;
    if (known) {
      const stale = now() - known.seen > SEEN_EVERY;
      known.seen = now();
      if (stale) save();
      return known.approved ? { ok: true, setCookie: ask ? cookie(token) : null } : { ok: false, code: known.code };
    }
    if (!ask || list.filter((d) => !d.approved).length >= MOST_WAITING) return { ok: false, code: null };
    const fresh = crypto.randomBytes(32).toString("base64url");
    const device = {
      id: crypto.randomBytes(8).toString("hex"),
      hash: hashOf(fresh),
      login,
      name: deviceName(headers["user-agent"]),
      code: String(crypto.randomInt(10000)).padStart(4, "0"),
      added: now(),
      seen: now(),
      approved: false,
    };
    list.push(device);
    save();
    log(`[monkey-server] a device is asking to connect: ${device.name}, code ${device.code}. Open Monkey Music on this computer to approve it.`);
    return { ok: false, code: device.code, setCookie: cookie(fresh) };
  }

  /** For the computer's screen: never the secrets. */
  function show() {
    tidy();
    const plain = ({ id, name, login, code, added, seen }) => ({ id, name, login, code, added, seen });
    return { waiting: list.filter((d) => !d.approved).map(plain), approved: list.filter((d) => d.approved).map(plain) };
  }

  function approve(id) {
    const device = list.find((d) => d.id === id);
    if (!device) return false;
    device.approved = true;
    device.seen = now();
    save();
    return true;
  }

  function remove(id) {
    const before = list.length;
    list = list.filter((d) => d.id !== id);
    if (list.length !== before) save();
    return list.length !== before;
  }

  return { check, show, approve, remove };
}

/** What a device sees until it is approved. It looks again by itself. */
export function waitingPage(code, spanish) {
  const say = spanish
    ? {
        title: "Falta tu aprobación",
        how: "En la computadora, abre Monkey Music: te preguntará si dejas entrar este dispositivo. Aprueba solo si allí aparece este código:",
        then: "Esta página entra sola cuando lo apruebes.",
        no: "Este dispositivo todavía no está aprobado.",
      }
    : {
        title: "Waiting for your approval",
        how: "On the computer, open Monkey Music: it asks whether to let this device in. Approve only if it shows this code:",
        then: "This page goes in by itself once you do.",
        no: "This device is not approved yet.",
      };
  return `<!doctype html><html lang="${spanish ? "es" : "en"}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="3">
<title>Monkey Music</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0c1a;color:#fff;font:16px/1.5 system-ui,sans-serif;text-align:center}main{padding:32px;max-width:420px}b{display:block;font-size:56px;letter-spacing:10px;margin:18px 0}</style></head>
<body><main><h1>${say.title}</h1>${code ? `<p>${say.how}</p><b>${code}</b><p>${say.then}</p>` : `<p>${say.no}</p>`}</main></body></html>`;
}
