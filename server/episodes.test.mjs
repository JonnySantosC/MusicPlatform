// Podcast episodes saved to the computer and played without the feed.
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { episodeExtension, episodeId } from "./discover.mjs";

const asked = [];
vi.mock("./safe-fetch.mjs", async (original) => ({
  ...(await original()),
  safeFetch: async (url) => {
    asked.push(url);
    if (url.includes("feeds.example")) {
      return new Response(`<rss><channel><title>Show</title><item><title>Ep</title><guid>g 1</guid><enclosure url="https://cdn.example/1.m4a?x=1"/></item></channel></rss>`);
    }
    return new Response("0123456789".repeat(200));
  },
}));

const home = process.cwd();
const folder = fs.mkdtempSync(path.join(os.tmpdir(), "monkey-episodes-"));
let server;
let base;

beforeAll(async () => {
  // The downloads live under the folder the server is started in.
  process.chdir(folder);
  const real = globalThis.fetch;
  vi.stubGlobal("fetch", (url, options) =>
    String(url).startsWith("https://itunes.apple.com")
      ? Promise.resolve(new Response(JSON.stringify({ results: [{ feedUrl: "https://feeds.example/x", artistName: "Host" }] })))
      : real(url, options)
  );
  const { createMonkeyApiMiddleware } = await import("./backend.mjs");
  const api = createMonkeyApiMiddleware({ lan: false });
  server = http.createServer((req, res) => void api(req, res));
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}`;
});

afterAll(async () => {
  await new Promise((r) => server.close(r));
  process.chdir(home);
  vi.unstubAllGlobals();
  fs.rmSync(folder, { recursive: true, force: true });
});

const get = (url, headers) => fetch(base + url, { headers });

describe("an episode saved for no signal", () => {
  const name = episodeId("9", "g 1");
  const address = `id=9&guid=g%201&as=${name}`;

  it("has the same name in the app and on both servers", () => {
    // Also asserted by the Android tests.
    expect(name).toBe("pod-9-1074rq1");
    expect(episodeExtension("https://cdn.example/1.m4a?x=1")).toBe(".m4a");
    expect(episodeExtension("https://cdn.example/listen")).toBe(".mp3");
  });

  it("cannot be saved under another's name", async () => {
    expect((await get("/api/discover/podcast/save?id=9&guid=g%201&as=pod-9-zzz")).status).toBe(400);
    expect((await get("/api/discover/podcast/save?id=9&guid=g%201&as=..%2Fbad")).status).toBe(400);
  });

  it("is saved, played from the computer, and deleted", async () => {
    const saved = await get(`/api/discover/podcast/save?${address}`);
    expect(await saved.json()).toEqual({ id: name, size: 2000 });
    const list = await (await get("/api/offline/list")).json();
    expect(list.files.map((f) => f.id)).toEqual([name]);
    asked.length = 0;
    const part = await get(`/api/discover/podcast/play?${address}`, { Range: "bytes=2-5" });
    expect(part.status).toBe(206);
    expect(part.headers.get("content-type")).toBe("audio/mp4");
    expect(await part.text()).toBe("2345");
    expect(asked).toEqual([]);
    expect((await get(`/api/offline/delete/${name}`)).status).toBe(200);
    expect((await (await get("/api/offline/list")).json()).files).toEqual([]);
  });
});
