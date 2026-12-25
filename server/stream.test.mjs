// The real server with a stand-in yt-dlp that writes half a song, then waits to
// be told to write the rest: what arrives before that was sent while the song
// was still coming in.
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { announced, rangeOf } from "./arriving.mjs";

const SIZE = 300_000;
const SONG = Buffer.alloc(SIZE, 0).map((_, i) => i % 251);

const FAKE = `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
if (args.includes("--help")) process.exit(0);
const id = args.at(-1).split("v=")[1];
const out = args[args.indexOf("-o") + 1];
const ext = id.startsWith("m4a") ? "m4a" : "webm";
const file = out.replace("%(ext)s", ext);
const song = Buffer.alloc(${SIZE}, 0).map((_, i) => i % 251);
fs.appendFileSync("runs.log", id + "\\n");
if (args.includes("--print")) console.log("MONKEY ${SIZE} " + ext + " https");
fs.writeFileSync(file + ".part", song.subarray(0, ${SIZE} / 2));
const wait = setInterval(() => {
  if (!fs.existsSync("go-" + id)) return;
  clearInterval(wait);
  if (id.startsWith("bad")) process.exit(1);
  fs.appendFileSync(file + ".part", song.subarray(${SIZE} / 2));
  fs.renameSync(file + ".part", file);
}, 20);
`;

const freePort = () =>
  new Promise((resolve) => {
    const server = net.createServer().listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

describe("what may be sent on while it arrives", () => {
  it("is a WebM file of a known size and nothing else", () => {
    expect(announced("MONKEY 1234 webm https")).toBe(1234);
    expect(announced("MONKEY 1234 webm http\r")).toBe(1234);
    expect(announced("MONKEY NA webm https")).toBeNull();
    expect(announced("MONKEY 1234 m4a https")).toBeNull();
    expect(announced("MONKEY 1234 webm m3u8_native")).toBeNull();
    expect(announced("[download] 50%")).toBeNull();
  });

  it("reads the stretches a player asks for", () => {
    expect(rangeOf("bytes=0-", 100)).toEqual({ start: 0, end: 99 });
    expect(rangeOf("bytes=10-19", 100)).toEqual({ start: 10, end: 19 });
    expect(rangeOf("bytes=-10", 100)).toEqual({ start: 90, end: 99 });
    expect(rangeOf("bytes=0-1,4-5", 100)).toBeNull();
    expect(rangeOf(undefined, 100)).toBeNull();
  });
});

// The stand-in is a script, which Windows cannot start by itself.
describe.skipIf(process.platform === "win32")("a song still coming in", () => {
  let home;
  let server;
  let base;
  const go = (id) => fs.writeFileSync(path.join(home, `go-${id}`), "");
  const runs = () => fs.readFileSync(path.join(home, "runs.log"), "utf8").split("\n").filter(Boolean);

  beforeAll(async () => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), "monkey-stream-"));
    fs.mkdirSync(path.join(home, "bin"));
    fs.writeFileSync(path.join(home, "bin", "yt-dlp"), FAKE, { mode: 0o755 });
    const port = await freePort();
    base = `http://127.0.0.1:${port}`;
    server = spawn(process.execPath, [fileURLToPath(new URL("./prod.mjs", import.meta.url))], {
      cwd: home,
      stdio: "ignore",
      env: { ...process.env, PORT: String(port), HOST: "127.0.0.1", MONKEY_BIN_DIR: path.join(home, "bin"), MONKEY_DIST: home },
    });
    for (let i = 0; i < 100; i++) {
      if (await fetch(`${base}/api/health`).then((r) => r.ok, () => false)) return;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error("the server did not start");
  }, 20_000);

  afterAll(() => {
    server?.kill();
    fs.rmSync(home, { recursive: true, force: true });
  });

  /** Reads until `n` bytes have come, leaving the rest to be read later. */
  async function read(reader, n, got = []) {
    while (got.reduce((a, b) => a + b.length, 0) < n) {
      const { value, done } = await reader.read();
      if (done) break;
      got.push(value);
    }
    return got;
  }

  it("starts playing before the download has finished", async () => {
    const res = await fetch(`${base}/api/stream/song0000001`, { headers: { Range: "bytes=0-" } });
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe(`bytes 0-${SIZE - 1}/${SIZE}`);
    expect(res.headers.get("content-type")).toBe("audio/webm");
    const reader = res.body.getReader();
    const got = await read(reader, SIZE / 2);
    expect(Buffer.concat(got).length).toBe(SIZE / 2);
    go("song0000001");
    await read(reader, SIZE, got);
    expect(Buffer.concat(got).equals(Buffer.from(SONG))).toBe(true);

    // Once whole it is an ordinary file, served without fetching it again.
    const again = await fetch(`${base}/api/stream/song0000001`, { headers: { Range: "bytes=100-199" } });
    expect(again.headers.get("etag")).toBeTruthy();
    expect(Buffer.from(await again.arrayBuffer()).equals(Buffer.from(SONG.subarray(100, 200)))).toBe(true);
    expect(runs().filter((id) => id === "song0000001")).toHaveLength(1);
  }, 20_000);

  it("waits for a stretch further on than has arrived", async () => {
    const asked = fetch(`${base}/api/stream/song0000002`, { headers: { Range: `bytes=${SIZE - 500}-` } }).then((r) => r.arrayBuffer());
    setTimeout(() => go("song0000002"), 400);
    expect(Buffer.from(await asked).equals(Buffer.from(SONG.subarray(SIZE - 500)))).toBe(true);
  }, 20_000);

  it("cuts the connection when the download fails part way", async () => {
    const res = await fetch(`${base}/api/stream/bad00000001`);
    expect(res.status).toBe(200);
    go("bad00000001");
    await expect(res.arrayBuffer()).rejects.toThrow();
  }, 20_000);

  it("waits for the whole of a file that is rewritten after landing", async () => {
    const asked = fetch(`${base}/api/stream/m4a00000001`);
    let answered = false;
    void asked.then(() => (answered = true));
    await new Promise((r) => setTimeout(r, 500));
    expect(answered).toBe(false);
    go("m4a00000001");
    const res = await asked;
    expect(res.headers.get("content-type")).toBe("audio/mp4");
    expect((await res.arrayBuffer()).byteLength).toBe(SIZE);
  }, 20_000);

  it("can be fetched before it is asked for", async () => {
    const warm = await fetch(`${base}/api/stream/song0000003?warm=1`);
    expect(warm.status).toBe(202);
    expect(await warm.json()).toEqual({ warming: true });
    // One at a time: a second guess waits its turn.
    expect(await (await fetch(`${base}/api/stream/song0000004?warm=1`)).json()).toEqual({ warming: true });
    await new Promise((r) => setTimeout(r, 300));
    expect(runs()).not.toContain("song0000004");
    go("song0000003");
    const res = await fetch(`${base}/api/stream/song0000003`);
    expect((await res.arrayBuffer()).byteLength).toBe(SIZE);
    expect(runs().filter((id) => id === "song0000003")).toHaveLength(1);
    // Then the next in line, without being asked again.
    go("song0000004");
    await expect.poll(() => runs()).toContain("song0000004");
  }, 20_000);

  it("is not downloaded a second time to keep it offline", async () => {
    const playing = fetch(`${base}/api/stream/song0000005`).then((r) => r.arrayBuffer());
    await new Promise((r) => setTimeout(r, 400));
    const kept = fetch(`${base}/api/offline/download/song0000005`);
    setTimeout(() => go("song0000005"), 200);
    expect(await (await kept).json()).toEqual({ id: "song0000005", size: SIZE });
    await playing;
    expect(runs().filter((id) => id === "song0000005")).toHaveLength(1);
  }, 20_000);
});
