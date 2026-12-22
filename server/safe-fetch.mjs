// Fetching addresses that come from outside (podcast feeds, radio stations).
// Nothing on this computer or the home network may be reached this way, and
// every redirect is checked again.
import dns from "node:dns/promises";
import net from "node:net";

const BLOCKED_V4 = [
  [0, 8], [10, 8], [100 * 256 + 64, 10], [127, 8], [169 * 256 + 254, 16],
  [172 * 256 + 16, 12], [192 * 256 + 168, 16], [224, 3],
];

export function isPublicAddress(address) {
  const version = net.isIP(address);
  if (version === 4) {
    const [a, b] = address.split(".").map(Number);
    const value = a * 256 + b;
    return !BLOCKED_V4.some(([prefix, bits]) => {
      if (bits === 8 || bits === 3) return bits === 3 ? a >= prefix : a === prefix;
      return value >> (16 - bits) === prefix >> (16 - bits);
    });
  }
  if (version === 6) {
    const lower = address.toLowerCase();
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
    if (mapped) return isPublicAddress(mapped[1]);
    return !(lower === "::" || lower === "::1" || /^f[cd]/.test(lower) || /^fe[89ab]/.test(lower) || lower.startsWith("ff"));
  }
  return false;
}

async function check(url, lookup) {
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Unsupported address");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = net.isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (!addresses.length || !addresses.every((a) => isPublicAddress(a.address))) {
    throw new Error("Blocked address");
  }
}

export async function safeFetch(address, { fetchImpl = fetch, lookup = dns.lookup, ...init } = {}) {
  let url = new URL(address);
  for (let hop = 0; hop < 6; hop++) {
    await check(url, lookup);
    const res = await fetchImpl(url, { ...init, redirect: "manual" });
    const next = res.status >= 300 && res.status < 400 && res.headers.get("location");
    if (!next) return res;
    url = new URL(next, url);
  }
  throw new Error("Too many redirects");
}
