import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { keepYtDlpFresh } from "../server/backend.mjs";
import { CONTENT_POLICY } from "../server/headers.mjs";
import { createJam } from "../server/jam.mjs";
import { createLanGate, loadKey } from "../server/lan-gate.mjs";
import { createStaticHandler } from "../server/static.mjs";

/** One request from another device (or this one) through the Wi-Fi lock. */
function ask(gate, url, { from = "192.168.1.30", cookie } = {}) {
  const headers = {};
  const res = { statusCode: 200, setHeader: (n, v) => (headers[n] = v), end: (body) => (res.body = body) };
  const blocked = gate({ url, headers: cookie ? { cookie } : {}, socket: { remoteAddress: from } }, res);
  return { blocked, status: res.statusCode, headers };
}

describe("phones on the Wi-Fi", () => {
  const key = "abcdefgh23";

  it("lets the computer itself in without a key", () => {
    const gate = createLanGate(key);
    for (const from of ["127.0.0.1", "::1", "::ffff:127.0.0.1"]) {
      expect(ask(gate, "/api/search?q=x", { from }).blocked).toBe(false);
    }
  });

  it("keeps other devices out until they open the secret link", () => {
    const gate = createLanGate(key);
    expect(ask(gate, "/")).toMatchObject({ blocked: true, status: 403 });
    expect(ask(gate, "/api/local/scan?dir=C:/", {})).toMatchObject({ blocked: true, status: 403 });

    const link = ask(gate, `/?key=${key}`);
    expect(link).toMatchObject({ blocked: true, status: 302 });
    expect(link.headers.Location).toBe("/");
    expect(link.headers["Set-Cookie"]).toContain("HttpOnly");

    expect(ask(gate, "/api/search?q=x", { cookie: `other=1; monkey_key=${key}` }).blocked).toBe(false);
  });

  it("slows down someone guessing", () => {
    const gate = createLanGate(key);
    for (let i = 0; i < 20; i++) expect(ask(gate, "/?key=aaaaaaaaaa").status).toBe(403);
    expect(ask(gate, "/?key=aaaaaaaaaa").status).toBe(429);
    // Even the right key waits, so guessing cannot continue quietly.
    expect(ask(gate, `/?key=${key}`).status).toBe(429);
    expect(ask(gate, `/?key=${key}`, { from: "192.168.1.31" }).status).toBe(302);
  });

  it("makes a key once and keeps it", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "monkey-key-"));
    const file = path.join(dir, ".lan-key");
    const first = loadKey(file);
    expect(first).toMatch(/^[a-z2-9]{10}$/);
    expect(loadKey(file)).toBe(first);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe("the app's pages", () => {
  it("only run Monkey Music's own scripts and cannot be framed", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "monkey-dist-"));
    fs.writeFileSync(path.join(dir, "index.html"), "<!doctype html>");
    const serve = createStaticHandler(dir);
    const server = http.createServer((req, res) => serve(req, res));
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const res = await fetch(`http://127.0.0.1:${server.address().port}/`);
    expect(res.headers.get("content-security-policy")).toContain("script-src 'self';");
    expect(res.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("get the same rules in the phone app", () => {
    const kotlin = fs.readFileSync("android/app/src/main/java/com/monkey/music/server/MonkeyServer.kt", "utf8");
    const block = kotlin.slice(kotlin.indexOf('"Content-Security-Policy" to listOf('), kotlin.indexOf(").joinToString"));
    const rules = [...block.matchAll(/"([^"]+)"/g)].map((m) => m[1]).slice(1);
    expect(rules.join("; ")).toBe(CONTENT_POLICY);
  });
});

describe("a forgotten Jam", () => {
  it("closes by itself once the computer's app is gone", async () => {
    const jam = createJam({ search: async () => [], findAddress: () => "127.0.0.1", hostGoneMs: 40 });
    const { url } = await jam.start();
    expect((await fetch(url)).status).toBe(200);
    await new Promise((r) => setTimeout(r, 150));
    expect(jam.status().url).toBeNull();
    await expect(fetch(url)).rejects.toThrow();
  });
});

describe("a key guessed with accents", () => {
  it("is refused and counted, not a crash", () => {
    const key = "abcdefghjk";
    const gate = createLanGate(key);
    const odd = encodeURIComponent("é".repeat(key.length));
    for (let i = 0; i < 20; i++) expect(ask(gate, `/?key=${odd}`).status).toBe(403);
    expect(ask(gate, `/?key=${odd}`).status).toBe(429);
  });
});

describe("the weekly yt-dlp update", () => {
  it("runs once a week and remembers when", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "monkey-"));
    const stamp = path.join(dir, "checked.txt");
    const runs = [];
    const run = (exe, args, options, done) => {
      runs.push(args);
      done();
    };
    keepYtDlpFresh(stamp, run);
    keepYtDlpFresh(stamp, run);
    await new Promise((r) => setTimeout(r, 20));
    expect(runs).toEqual([["--ignore-config", "-U"]]);
    expect(Number(fs.readFileSync(stamp, "utf8"))).toBeGreaterThan(Date.now() - 60_000);
    fs.rmSync(dir, { recursive: true });
  });
});

describe("a failed yt-dlp update", () => {
  it("is not remembered, so it is tried again", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "monkey-"));
    const stamp = path.join(dir, "checked.txt");
    let runs = 0;
    const offline = (exe, args, options, done) => {
      runs += 1;
      done(new Error("offline"));
    };
    keepYtDlpFresh(stamp, offline);
    await new Promise((r) => setTimeout(r, 20));
    expect(fs.existsSync(stamp)).toBe(false);
    keepYtDlpFresh(stamp, offline);
    await new Promise((r) => setTimeout(r, 20));
    expect(runs).toBe(2);
    fs.rmSync(dir, { recursive: true });
  });
});
