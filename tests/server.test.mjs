import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createMonkeyApiMiddleware, playlistIdFromUrl, videoIdFromUrl } from "../server/backend.mjs";
import { isAllowedRequest } from "../server/security.mjs";
import { createLimiter, createTtlCache } from "../server/limit.mjs";

const ask = (headers) => isAllowedRequest({ headers: { host: "127.0.0.1:4173", ...headers } });

describe("request guard", () => {
  it("allows Monkey Music itself", () => {
    expect(ask({})).toBe(true);
    expect(ask({ origin: "http://127.0.0.1:4173" })).toBe(true);
    expect(ask({ "sec-fetch-site": "same-origin" })).toBe(true);
    expect(ask({ origin: "http://tauri.localhost", "sec-fetch-site": "cross-site" })).toBe(true);
    expect(ask({ referer: "http://tauri.localhost/", "sec-fetch-site": "cross-site" })).toBe(true);
    expect(isAllowedRequest({ headers: { host: "192.168.1.20:5173" } })).toBe(true);
  });

  it("blocks other websites", () => {
    expect(ask({ origin: "https://evil.example" })).toBe(false);
    expect(ask({ origin: "http://localhost:8000" })).toBe(false);
    expect(ask({ origin: "null" })).toBe(false);
    expect(ask({ "sec-fetch-site": "cross-site" })).toBe(false);
    expect(ask({ "sec-fetch-site": "same-site" })).toBe(false);
    expect(ask({ referer: "https://evil.example/page" })).toBe(false);
  });

  it("blocks DNS rebinding", () => {
    expect(
      isAllowedRequest({
        headers: { host: "evil.example:4173", origin: "http://evil.example:4173" },
      })
    ).toBe(false);
  });
});

describe("over real HTTP", () => {
  let server;
  let base;

  beforeAll(async () => {
    const api = createMonkeyApiMiddleware();
    server = http.createServer((req, res) => api(req, res));
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  afterAll(() => server.close());

  it("answers its own pages and refuses others", async () => {
    expect((await fetch(`${base}/api/health`)).status).toBe(200);
    const evil = await fetch(`${base}/api/stream/cleanup`, {
      headers: { Origin: "https://evil.example" },
    });
    expect(evil.status).toBe(403);
  });

  it("rejects non-YouTube playlist links", async () => {
    const res = await fetch(`${base}/api/import/playlist?url=https://evil.example/?list=abc`);
    expect(res.status).toBe(400);
  });
});

describe("helpers", () => {
  it("reads playlist ids from YouTube links only", () => {
    expect(playlistIdFromUrl("https://music.youtube.com/playlist?list=PL_abc-123")).toBe("PL_abc-123");
    expect(playlistIdFromUrl("https://youtu.be/xyz?list=RDabc")).toBe("RDabc");
    expect(playlistIdFromUrl("file:///etc/passwd?list=abc")).toBeNull();
    expect(playlistIdFromUrl("https://youtube.com.evil.example/?list=abc")).toBeNull();
    expect(playlistIdFromUrl("--exec rm")).toBeNull();
  });

  it("reads single video links and nothing else", () => {
    expect(videoIdFromUrl("https://youtu.be/dQw4w9WgXcQ?si=x")).toBe("dQw4w9WgXcQ");
    expect(videoIdFromUrl("https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=RD1")).toBe("dQw4w9WgXcQ");
    expect(videoIdFromUrl("https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(videoIdFromUrl("https://youtu.be/--exec")).toBeNull();
    expect(videoIdFromUrl("some song")).toBeNull();
  });

  it("never runs more than the limit at once", async () => {
    const limit = createLimiter(2);
    let active = 0;
    let peak = 0;
    await Promise.all(
      Array.from({ length: 8 }, () =>
        limit(async () => {
          peak = Math.max(peak, ++active);
          await new Promise((r) => setTimeout(r, 5));
          active -= 1;
        })
      )
    );
    expect(peak).toBe(2);
  });

  it("shares one load between identical requests", async () => {
    const cached = createTtlCache({ ttlMs: 1000 });
    let loads = 0;
    const load = async () => ++loads;
    expect(await Promise.all([cached("k", load), cached("k", load)])).toEqual([1, 1]);
    expect(await cached("k", load)).toBe(1);
  });
});

describe("stylesheet", () => {
  // Lightning CSS (used by the build) drops the standard property when the
  // -webkit- one comes after it, and then Chrome and Edge lose the glass blur.
  it("lists -webkit-backdrop-filter before backdrop-filter", async () => {
    const css = await fs.readFile(new URL("../src/index.css", import.meta.url), "utf8");
    expect(css).not.toMatch(/[\s{;]backdrop-filter:[^;]*;\s*-webkit-backdrop-filter:/);
  });
});

describe("music files on this computer", () => {
  let server;
  let base;
  let folder;

  beforeAll(async () => {
    folder = await fs.mkdtemp(path.join(os.tmpdir(), "monkey-scan-"));
    // One ID3 tag holding only the album's artist (TPE2), then silence.
    const text = Buffer.from("\0Band Name", "latin1");
    const frame = Buffer.concat([Buffer.from("TPE2"), Buffer.from([0, 0, 0, text.length, 0, 0]), text]);
    const head = Buffer.concat([Buffer.from("ID3"), Buffer.from([3, 0, 0, 0, 0, 0, frame.length])]);
    await fs.writeFile(path.join(folder, "Song.mp3"), Buffer.concat([head, frame, Buffer.alloc(2000)]));
    const api = createMonkeyApiMiddleware();
    server = http.createServer((req, res) => api(req, res));
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${server.address().port}`;
  });

  afterAll(async () => {
    server.close();
    await fs.rm(folder, { recursive: true, force: true });
  });

  it("names the album's artist when a file gives no other", async () => {
    const res = await fetch(`${base}/api/local/scan?dir=${encodeURIComponent(folder)}`);
    const data = await res.json();
    expect(data.tracks.map((t) => [t.title, t.artist])).toEqual([["Song", "Band Name"]]);
  });
});
