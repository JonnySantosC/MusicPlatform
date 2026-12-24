// Fetching addresses that come from outside (podcast feeds, radio stations).
// Nothing on this computer or the home network may be reached this way: every
// redirect is checked, and so is the address the connection actually uses.
import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { Readable } from "node:stream";
import zlib from "node:zlib";

// Home networks, this machine, and the ranges set aside for examples and tests.
const BLOCKED_V4 = [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16],
  ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3],
].map(([first, bits]) => [first.split(".").reduce((all, part) => all * 256 + Number(part), 0), bits]);

function isPublicV4(a, b, c) {
  const value = a * 2 ** 16 + b * 2 ** 8 + c;
  // Compared on the first three numbers: no range here is smaller than that.
  return !BLOCKED_V4.some(([first, bits]) => {
    const size = 2 ** (24 - bits);
    return Math.floor(value / size) === Math.floor(first / 256 / size);
  });
}

/** An IPv6 address as its eight numbers, however it was written. */
function groups(address) {
  let text = address.toLowerCase().split("%")[0];
  const dotted = /^(.*:)(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(text);
  if (dotted) {
    const [, head, a, b, c, d] = dotted;
    text = `${head}${((+a << 8) | +b).toString(16)}:${((+c << 8) | +d).toString(16)}`;
  }
  const [head, tail] = text.split("::");
  const front = head ? head.split(":") : [];
  const back = tail ? tail.split(":") : [];
  const gap = tail === undefined ? [] : new Array(8 - front.length - back.length).fill("0");
  return [...front, ...gap, ...back].map((part) => parseInt(part, 16));
}

export function isPublicAddress(address) {
  const version = net.isIP(address);
  if (version === 4) {
    const [a, b, c] = address.split(".").map(Number);
    return isPublicV4(a, b, c);
  }
  if (version !== 6) return false;
  const g = groups(address);
  const carried = (high, low) => isPublicV4(high >> 8, high & 255, low >> 8);
  const zero = (from, to) => g.slice(from, to).every((v) => v === 0);
  // An IPv4 address written as IPv6 (::ffff:x) or reached through NAT64.
  if (zero(0, 5) && g[5] === 0xffff) return carried(g[6], g[7]);
  if (g[0] === 0x64 && g[1] === 0xff9b && zero(2, 6)) return carried(g[6], g[7]);
  // Otherwise only ordinary internet addresses (2000::/3)...
  if ((g[0] & 0xe000) !== 0x2000) return false;
  // ...less the ones that tunnel to IPv4 or are only for examples.
  if (g[0] === 0x2002) return carried(g[1], g[2]);
  return !(g[0] === 0x2001 && (g[1] === 0 || g[1] === 0xdb8));
}

async function check(url, lookup) {
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Unsupported address");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = net.isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (!addresses.length || !addresses.every((a) => isPublicAddress(a.address))) {
    throw new Error("Blocked address");
  }
}

/**
 * The name is looked up again when connecting, and a hostile server could give
 * a different answer the second time. So the connection's own lookup is checked.
 */
export function guardedLookup(lookup) {
  return (hostname, options, callback) => {
    lookup(hostname, { all: true }).then((found) => {
      if (!found.length || !found.every((a) => isPublicAddress(a.address))) {
        callback(new Error("Blocked address"));
      } else if (options.all) {
        callback(null, found);
      } else {
        callback(null, found[0].address, found[0].family || net.isIP(found[0].address));
      }
    }, callback);
  };
}

const UNZIP = { gzip: zlib.createGunzip, deflate: zlib.createInflate, br: zlib.createBrotliDecompress };

/** One request without following redirects, answering like fetch does. */
function request(url, { headers = {}, signal, lookup }) {
  return new Promise((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http;
    const req = client.request(
      url,
      { headers: { "Accept-Encoding": "identity", ...headers }, signal, lookup, agent: false },
      (res) => {
        const found = new Headers();
        for (const [name, value] of Object.entries(res.headers)) {
          for (const v of [value].flat()) found.append(name, v);
        }
        const unzip = UNZIP[res.headers["content-encoding"]];
        let body = res;
        if (unzip) {
          body = unzip();
          res.on("error", (err) => body.destroy(err)).pipe(body);
          // Given up on part way (too large, or aborted): hang up as well.
          body.on("close", () => res.destroy());
        }
        const empty = [204, 205, 304].includes(res.statusCode) || (res.statusCode >= 300 && res.statusCode < 400);
        if (empty) res.destroy();
        try {
          resolve(new Response(empty ? null : Readable.toWeb(body), { status: res.statusCode, headers: found }));
        } catch (err) {
          res.destroy();
          reject(err);
        }
      }
    );
    req.on("error", reject);
    req.end();
  });
}

/**
 * The text of an answer, given up on as soon as it is larger than "max" bytes.
 * A few kilobytes can unpack into gigabytes, so it is counted as it arrives.
 */
export async function readText(res, max) {
  const parts = [];
  let size = 0;
  for await (const chunk of res.body ?? []) {
    size += chunk.length;
    if (size > max) throw new Error("Answer too large");
    parts.push(chunk);
  }
  return new TextDecoder().decode(Buffer.concat(parts));
}

export async function safeFetch(address, { fetchImpl = request, lookup = dns.lookup, ...init } = {}) {
  let url = new URL(address);
  const pinned = guardedLookup(lookup);
  for (let hop = 0; hop < 6; hop++) {
    await check(url, lookup);
    const res = await fetchImpl(url, { ...init, redirect: "manual", lookup: pinned });
    const next = res.status >= 300 && res.status < 400 && res.headers.get("location");
    if (!next) return res;
    url = new URL(next, url);
  }
  throw new Error("Too many redirects");
}
