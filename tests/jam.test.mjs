import http from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createJam } from "../server/jam.mjs";
import { lanAddress } from "../server/net.mjs";

const net = (address) => ({ address, family: "IPv4", internal: false });

describe("home network address", () => {
  it("prefers the real adapter over VPN and virtual ones", () => {
    expect(
      lanAddress({
        "vEthernet (WSL)": [net("172.20.0.1")],
        "VirtualBox Host-Only Network": [net("192.168.56.1")],
        "Wi-Fi": [net("192.168.1.20")],
        lo: [{ address: "127.0.0.1", family: "IPv4", internal: true }],
      })
    ).toBe("192.168.1.20");
    expect(lanAddress({ eth0: [net("8.8.8.8")] })).toBeNull();
  });
});

describe("Jam", () => {
  let jam;
  let url;

  beforeAll(async () => {
    jam = createJam({
      findAddress: () => "127.0.0.1",
      search: async (q) => [{ id: "abcdefghijk", title: `About ${q}`, uploader: "Someone", duration: 61 }],
    });
    ({ url } = await jam.start());
  });
  afterAll(() => jam.stop());

  const add = (body, type = "application/json") =>
    fetch(`${url}/add`, { method: "POST", headers: { "Content-Type": type }, body: JSON.stringify(body) });

  it("serves the guest page only under the secret link", async () => {
    expect(url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/j\/[a-f0-9]{32}$/);
    expect((await jam.start()).url).toBe(url);
    const page = await fetch(url);
    expect(page.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(await page.text()).toContain("Monkey Jam");

    const origin = new URL(url).origin;
    for (const path of ["/", "/api/health", `/j/${"0".repeat(32)}`, `/j/${"0".repeat(32)}/state`]) {
      expect((await fetch(origin + path)).status).toBe(404);
    }
  });

  it("refuses requests that arrive under a domain name", async () => {
    const { port, pathname } = new URL(url);
    const status = await new Promise((resolve) => {
      http.get({ host: "127.0.0.1", port, path: pathname, headers: { Host: "evil.example" } }, (res) => {
        res.resume();
        resolve(res.statusCode);
      });
    });
    expect(status).toBe(404);
  });

  it("searches, takes songs and hands them to the host once", async () => {
    const found = await (await fetch(`${url}/search?q=rain`)).json();
    expect(found.results[0]).toEqual({ id: "abcdefghijk", title: "About rain", artist: "Someone", duration: 61 });

    expect((await add({ ...found.results[0], name: "  Sam  " })).status).toBe(200);
    const additions = jam.sync({ nowPlaying: { title: "T", artist: "A", secret: 1 }, queue: [] });
    expect(additions).toEqual([{ seq: 1, id: "abcdefghijk", title: "About rain", artist: "Someone", duration: 61, name: "Sam" }]);
    expect(jam.sync({})).toEqual(additions); // not confirmed yet
    expect(jam.sync({ got: 1 })).toEqual([]);

    jam.sync({ nowPlaying: { title: "T", artist: "A", secret: 1 }, queue: [{ title: "Next", artist: "B" }] });
    expect(await (await fetch(`${url}/state`)).json()).toEqual({
      nowPlaying: { title: "T", artist: "A" },
      queue: [{ title: "Next", artist: "B" }],
    });
  });

  it("rejects junk, form posts and floods", async () => {
    expect((await add({ id: "../../x", title: "t" })).status).toBe(400);
    expect((await add({ id: "abcdefghijk" })).status).toBe(400);
    expect((await add({ id: "abcdefghijk", title: "t" }, "text/plain")).status).toBe(415);
    let last = 200;
    for (let i = 0; i < 25 && last === 200; i++) last = (await add({ id: "abcdefghijk", title: "t" })).status;
    expect(last).toBe(429);
  });

  it("closes completely when ended", async () => {
    jam.stop();
    expect(jam.sync({})).toBeNull();
    await expect(fetch(url)).rejects.toThrow();
    const again = await jam.start();
    expect(again.url).not.toBe(url);
    url = again.url;
  });

  it("needs a home network", async () => {
    const offline = createJam({ findAddress: () => null, search: async () => [] });
    expect(await offline.start()).toBeNull();
  });
});

describe("a Jam stopped before it has finished starting", () => {
  it("stays stopped", async () => {
    const jam = createJam({ findAddress: () => "127.0.0.1", search: async () => [] });
    const starting = jam.start();
    jam.stop();
    expect(await starting).toBeNull();
    expect(jam.status()).toEqual({ url: null });
    // And can be started afresh.
    expect((await jam.start()).url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/j\//);
    jam.stop();
  });
});
