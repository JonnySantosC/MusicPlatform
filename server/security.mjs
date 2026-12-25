// Decides which HTTP requests may reach the Monkey Music API.
//
// The server only listens on this computer by default, but every website you
// visit can still send requests to localhost. These checks make sure only Monkey Music
// itself (browser tab, installed app, or the Tauri desktop shell) gets through.

const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]"]);

const TAURI_ORIGINS = new Set([
  "tauri://localhost",
  "http://tauri.localhost",
  "https://tauri.localhost",
]);

function hostnameOf(hostHeader) {
  try {
    return new URL(`http://${hostHeader}`).hostname.toLowerCase();
  } catch {
    return "";
  }
}

export function isPrivateIPv4(host) {
  const m = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(host);
  if (!m) return false;
  const a = Number(m[1]);
  const b = Number(m[2]);
  return (
    a === 10 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254)
  );
}

/** The addresses Tailscale gives a person's own devices (100.64.0.0/10). */
export function isTailscaleIPv4(host) {
  const m = /^100\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(host);
  return Boolean(m) && Number(m[1]) >= 64 && Number(m[1]) <= 127;
}

/**
 * Host header check. Blocks "DNS rebinding", where a hostile domain is pointed
 * at 127.0.0.1 so that its requests look same-origin.
 */
export function isAllowedHost(hostHeader, { tailscale = false } = {}) {
  if (!hostHeader) return false;
  const name = hostnameOf(hostHeader);
  return (
    LOCAL_HOSTNAMES.has(name) || name === "tauri.localhost" || isPrivateIPv4(name) || isTailscaleIPv4(name) ||
    // This computer's Tailscale name, only for what Tailscale itself hands in.
    (tailscale && name.endsWith(".ts.net"))
  );
}

export function isAllowedOrigin(origin, hostHeader) {
  if (TAURI_ORIGINS.has(origin)) return true;
  return origin === `http://${hostHeader}` || origin === `https://${hostHeader}`;
}

export function isAllowedRequest(req) {
  const headers = req.headers || {};
  const host = headers.host;
  if (!isAllowedHost(host, { tailscale: Boolean(req.viaTailscale) })) return false;

  const origin = headers.origin;
  if (origin) return isAllowedOrigin(origin, host);

  // No Origin header: plain navigations, <img>/<audio> tags and local tools.
  let refererOrigin = "";
  if (headers.referer) {
    try {
      refererOrigin = new URL(headers.referer).origin;
    } catch {
      refererOrigin = "";
    }
  }
  if (refererOrigin && isAllowedOrigin(refererOrigin, host)) return true;

  const site = headers["sec-fetch-site"];
  if (site) return site === "same-origin" || site === "none";

  return !refererOrigin;
}
