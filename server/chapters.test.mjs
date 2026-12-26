// Chapters from a video, a feed's own list, a chapter file and show notes.
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fileChapters, textLines, videoChapters, writtenChapters } from "./chapters.mjs";
import { createDiscover, parseFeed } from "./discover.mjs";

describe("chapters written in show notes", () => {
  it("are read from lines that start or end with a time", () => {
    const notes = "<p>Recorded live (10:30)</p><ul><li>0:00 Intro</li><li>[05:10] - Guest &amp; news</li><li>Listener mail - 45:00</li><li>1:02:03 | Goodbye</li></ul>";
    expect(writtenChapters(textLines(notes))).toEqual([
      { time: 0, title: "Intro" },
      { time: 310, title: "Guest & news" },
      { time: 2700, title: "Listener mail" },
      { time: 3723, title: "Goodbye" },
    ]);
  });

  it("are not made out of times mentioned in passing", () => {
    expect(writtenChapters("We meet at 10:30 every week.\nSee you 11:00 tomorrow")).toEqual([]);
    expect(writtenChapters("0:00 One\n5:00 Two")).toEqual([]);
    // Times of day, not a way through the episode.
    expect(writtenChapters("12:00 Lunch\n13:00 Talk\n14:00 Coffee")).toEqual([]);
  });
});

describe("chapters of a video and of a chapter file", () => {
  it("are tidied, and one alone is no use", () => {
    expect(videoChapters({ chapters: [{ start_time: 100, title: " Two " }, { start_time: 0, title: "One" }] })).toEqual([
      { time: 0, title: "One" },
      { time: 100, title: "Two" },
    ]);
    expect(videoChapters({ chapters: [{ start_time: 0, title: "All of it" }] })).toEqual([]);
    expect(videoChapters({})).toEqual([]);
    expect(fileChapters({ chapters: [{ startTime: 0, title: "Hi" }, { startTime: 30, title: "Hidden", toc: false }, { startTime: -1, title: "x" }] })).toEqual([{ time: 0, title: "Hi" }]);
  });
});

const FEED = `<rss><channel><title>Show</title>
<item><title>Listed</title><guid>a</guid><enclosure url="https://cdn.example/a.mp3"/>
  <psc:chapters><psc:chapter start="00:00:00.000" title="Start"/><psc:chapter start="00:02:00" title="Middle"/></psc:chapters>
  <description><![CDATA[0:00 x<br>1:00 y<br>2:00 z]]></description></item>
<item><title>Noted</title><guid>b</guid><enclosure url="https://cdn.example/b.mp3"/>
  <content:encoded><![CDATA[<p>0:00 Open</p><p>2:00 Talk</p><p>30:00 Close</p>]]></content:encoded>
  <description>Short</description></item>
<item><title>Filed</title><guid>c</guid><enclosure url="https://cdn.example/c.mp3"/>
  <podcast:chapters url="https://cdn.example/c.json" type="application/json+chapters"/></item>
</channel></rss>`;

describe("chapters of an episode", () => {
  it("come from the feed's list, else its notes", () => {
    const [listed, noted, filed] = parseFeed(FEED).episodes;
    expect(listed.chapters.map((c) => c.title)).toEqual(["Start", "Middle"]);
    expect(noted.chapters.map((c) => c.time)).toEqual([0, 120, 1800]);
    expect(filed.chapters).toEqual([]);
    expect(filed.chaptersUrl).toBe("https://cdn.example/c.json");
  });

  it("come from the publisher's chapter file when there is one", async () => {
    const asked = [];
    const discover = createDiscover({
      fetchImpl: async () => new Response(JSON.stringify({ results: [{ feedUrl: "https://feeds.example/x", artistName: "Host" }] })),
      external: async (url) => {
        asked.push(url);
        return new Response(url.endsWith(".json") ? JSON.stringify({ chapters: [{ startTime: 0, title: "From the file" }, { startTime: 9, title: "More" }] }) : FEED);
      },
    });
    expect((await discover.chapters("9", "c")).map((c) => c.title)).toEqual(["From the file", "More"]);
    expect((await discover.chapters("9", "a")).map((c) => c.title)).toEqual(["Start", "Middle"]);
    expect(await discover.chapters("9", "nope")).toBe(null);
    expect(asked).toEqual(["https://feeds.example/x", "https://cdn.example/c.json"]);
  });
});

const FAKE = `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
if (args.includes("--help")) process.exit(0);
fs.appendFileSync("runs.log", JSON.stringify(args) + "\\n");
if (args.some((a) => a.includes("v=none0000000"))) console.log("{}");
else console.log(JSON.stringify({ chapters: [{ start_time: 0, title: "Intro" }, { start_time: 600.5, title: "Song two" }] }));
`;

const freePort = () =>
  new Promise((resolve) => {
    const server = net.createServer().listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

// The stand-in is a script, which Windows cannot start by itself.
describe.skipIf(process.platform === "win32")("the computer asked for a video's chapters", () => {
  let home;
  let server;
  let base;

  beforeAll(async () => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), "monkey-chapters-"));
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

  it("asks yt-dlp once, only for the chapters", async () => {
    const get = (id) => fetch(`${base}/api/chapters/${id}`).then(async (r) => [r.status, await r.json()]);
    const [first, second] = await Promise.all([get("abcdefghijk"), get("abcdefghijk")]);
    expect(first).toEqual([200, { chapters: [{ time: 0, title: "Intro" }, { time: 600.5, title: "Song two" }] }]);
    expect(second).toEqual(first);
    expect(await get("none0000000")).toEqual([200, { chapters: [] }]);
    expect((await get("bad")).at(0)).toBe(400);
    const runs = fs.readFileSync(path.join(home, "runs.log"), "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line));
    const mine = runs.filter((args) => args.includes("%(.{chapters})j"));
    expect(mine).toHaveLength(2);
    expect(mine[0]).toContain("--skip-download");
    expect(mine[0].at(-2)).toBe("--print");
  }, 20_000);
});
