import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createCastShare, lanAddress } from "../server/cast.mjs";

const net = (address) => ({ address, family: "IPv4", internal: false });

describe("home network address", () => {
  it("skips VPN and virtual adapters when a real one exists", () => {
    expect(
      lanAddress({
        "vEthernet (WSL)": [net("172.20.0.1")],
        "VirtualBox Host-Only Network": [net("192.168.56.1")],
        "Wi-Fi": [net("192.168.1.20")],
      })
    ).toBe("192.168.1.20");
  });

  it("ignores public and loopback addresses", () => {
    expect(
      lanAddress({
        lo: [{ address: "127.0.0.1", family: "IPv4", internal: true }],
        eth0: [net("8.8.8.8")],
      })
    ).toBeNull();
  });
});

describe("cast share", () => {
  let dir;
  let file;
  let share;

  beforeAll(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "aura-cast-"));
    file = path.join(dir, "song.m4a");
    await fs.writeFile(file, "0123456789");
    share = createCastShare({
      findAddress: () => "127.0.0.1",
      serveFile: async (name, mime, req, res) => {
        res.setHeader("Content-Type", mime);
        res.end(req.method === "HEAD" ? undefined : await fs.readFile(name));
      },
    });
  });
  afterAll(async () => {
    share.close();
    await fs.rm(dir, { recursive: true, force: true });
  });

  it("serves only what was shared, behind its own link", async () => {
    const link = await share.share(file, "audio/mp4");
    expect(link).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/m\/[a-f0-9]{32}\.m4a$/);
    expect(await share.share(file, "audio/mp4")).toBe(link);

    const ok = await fetch(link);
    expect(ok.headers.get("content-type")).toBe("audio/mp4");
    expect(await ok.text()).toBe("0123456789");

    const base = new URL(link).origin;
    for (const other of ["/", "/api/health", `/m/${"0".repeat(32)}.m4a`, "/m/../song.m4a"]) {
      expect((await fetch(base + other)).status).toBe(404);
    }
  });

  it("gives no link without a home network", async () => {
    const offline = createCastShare({ findAddress: () => null, serveFile: async () => {} });
    expect(await offline.share(file, "audio/mp4")).toBeNull();
  });
});

describe("cast link endpoint", () => {
  let server;
  let base;

  beforeAll(async () => {
    const { createAuraApiMiddleware } = await import("../server/backend.mjs");
    const api = createAuraApiMiddleware();
    server = http.createServer((req, res) => api(req, res));
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  afterAll(() => server.close());

  it("refuses other websites and files outside your music folders", async () => {
    const evil = await fetch(`${base}/api/cast/link?id=abc`, {
      headers: { Origin: "https://evil.example" },
    });
    expect(evil.status).toBe(403);
    const secret = await fetch(`${base}/api/cast/link?path=${encodeURIComponent("/etc/passwd")}`);
    expect(secret.status).toBe(403);
    expect((await fetch(`${base}/api/cast/link`)).status).toBe(403);
  });
});
