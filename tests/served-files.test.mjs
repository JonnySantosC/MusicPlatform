import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { createStaticHandler } from "../server/static.mjs";
import { createLanGate } from "../server/lan-gate.mjs";
import { isPublicAddress } from "../server/safe-fetch.mjs";

// The downloads folders are worked out from where the server starts.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "monkey-served-"));
const home = process.cwd();
const music = path.join(dir, "music");
const tone = Buffer.alloc(8_000_000, 7);
let api;
let server;
let pages;
let base;
let pageBase;

const listen = async (handler) => {
  const made = http.createServer(handler).listen(0, "127.0.0.1");
  await new Promise((done) => made.once("listening", done));
  return made;
};

beforeAll(async () => {
  fs.mkdirSync(music);
  fs.mkdirSync(path.join(dir, ".stream-cache"));
  fs.writeFileSync(path.join(music, "song.mp3"), tone);
  fs.writeFileSync(path.join(dir, ".stream-cache", "vidAAAAAAAA.m4a"), tone);
  fs.writeFileSync(path.join(dir, "index.html"), "<title>x</title>");
  process.chdir(dir);
  const { createMonkeyApiMiddleware } = await import("../server/backend.mjs");
  api = createMonkeyApiMiddleware();
  server = await listen((req, res) => api(req, res));
  pages = createStaticHandler(dir);
  const site = await listen((req, res) => void pages(req, res));
  base = `http://127.0.0.1:${server.address().port}`;
  pageBase = { server: site, url: `http://127.0.0.1:${site.address().port}` };
  await fetch(`${base}/api/local/scan?dir=${encodeURIComponent(music)}`);
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
  pageBase.server.closeAllConnections();
  pageBase.server.close();
  process.chdir(home);
  fs.rmSync(dir, { recursive: true, force: true });
});

/** Start a download and walk away after the first piece, as a skip does. */
const abandon = (url) =>
  new Promise((done) => {
    const req = http.get(url, { agent: false }, (res) => {
      res.on("error", () => {});
      res.once("data", () => {
        req.destroy();
        done();
      });
    });
    req.on("error", () => {});
  });

const held = (name) =>
  fs.readdirSync("/proc/self/fd").filter((fd) => {
    try {
      return fs.readlinkSync(`/proc/self/fd/${fd}`).endsWith(name);
    } catch {
      return false;
    }
  }).length;

const songUrl = () => `${base}/api/local/stream?path=${encodeURIComponent(path.join(music, "song.mp3"))}`;

describe("serving files", () => {
  // Counting open files needs /proc.
  it.skipIf(!fs.existsSync("/proc/self/fd"))("closes the file when the player walks away", async () => {
    fs.writeFileSync(path.join(dir, "big.bin"), tone);
    for (let i = 0; i < 12; i++) await abandon(songUrl());
    for (let i = 0; i < 12; i++) await abandon(`${pageBase.url}/big.bin`);
    await vi.waitFor(() => expect([held("song.mp3"), held("big.bin")]).toEqual([0, 0]), { timeout: 5000 });
  });

  it("says which copy it sends, and sends a changed one whole", async () => {
    const first = await fetch(songUrl(), { headers: { Range: "bytes=0-9" } });
    const tag = first.headers.get("etag");
    expect([first.status, tag !== null, (await first.arrayBuffer()).byteLength]).toEqual([206, true, 10]);
    const same = await fetch(songUrl(), { headers: { Range: "bytes=10-19", "If-Range": tag } });
    expect(same.status).toBe(206);
    await same.arrayBuffer();
    const other = await fetch(songUrl(), { headers: { Range: "bytes=10-19", "If-Range": '"old"' } });
    expect([other.status, (await other.arrayBuffer()).byteLength]).toEqual([200, tone.length]);
    const known = await fetch(songUrl(), { headers: { "If-None-Match": tag } });
    expect(known.status).toBe(304);
  });

  it("saves a song asked for twice at once, whole, and finds it", async () => {
    const real = globalThis.fetch;
    vi.stubGlobal("fetch", (url, init) => (String(url).includes("ytimg") ? Promise.reject(new Error("offline")) : real(url, init)));
    const save = () => fetch(`${base}/api/offline/download/vidAAAAAAAA`).then((r) => r.json());
    expect(await Promise.all([save(), save(), save()])).toEqual(Array(3).fill({ id: "vidAAAAAAAA", size: tone.length }));
    expect(fs.readdirSync(path.join(dir, ".offline-cache"))).toEqual(["vidAAAAAAAA.m4a"]);
    const found = await (await fetch(`${base}/api/cached/batch?ids=vidAAAAAAAA,vidBBBBBBBB`)).json();
    expect(found.results).toEqual({ vidAAAAAAAA: true, vidBBBBBBBB: false });
    vi.unstubAllGlobals();
  });
});

describe("what is let in and out", () => {
  it("turns a badly formed address away without failing", () => {
    const blocked = createLanGate("secret");
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(body) { this.body = body; } };
    expect(blocked({ url: "//[", headers: {}, socket: { remoteAddress: "192.168.1.9" } }, res)).toBe(true);
    expect(res.statusCode).toBe(400);
  });

  it("does not fetch from the ranges kept for examples and tests", () => {
    for (const ip of ["192.0.2.1", "198.51.100.7", "203.0.113.9", "198.19.0.1", "192.0.0.8", "::ffff:c000:201", "2002:cb00:7109::", "100.64.0.1", "172.31.255.255"]) {
      expect(isPublicAddress(ip), ip).toBe(false);
    }
    for (const ip of ["192.0.3.1", "198.51.101.7", "203.0.114.9", "198.20.0.1", "192.1.2.3", "100.128.0.1", "172.32.0.1", "223.255.255.1", "93.184.216.34"]) {
      expect(isPublicAddress(ip), ip).toBe(true);
    }
  });
});
