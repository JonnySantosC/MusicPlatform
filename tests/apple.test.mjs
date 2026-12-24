import { afterAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createLanGate } from "../server/lan-gate.mjs";
import { chunkLines, clipBytes, translateLines } from "../server/translate.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "monkey-apple-"));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

function ask(gate, url, { cookie } = {}) {
  const headers = {};
  const res = { statusCode: 200, setHeader: (n, v) => (headers[n] = v), end: (body) => (res.body = body) };
  const blocked = gate({ url, headers: cookie ? { cookie } : {}, socket: { remoteAddress: "192.168.1.30" } }, res);
  return { blocked, status: res.statusCode, headers, body: res.body };
}

describe("adding Monkey Music to an iPhone's Home Screen", () => {
  const key = "abcdefgh23";
  const manifestFile = path.join(dir, "manifest.json");
  fs.writeFileSync(manifestFile, JSON.stringify({ name: "Monkey Music", start_url: "/" }));
  const gate = createLanGate(key, { manifestFile });

  it("puts the key in the address the Home Screen app opens, for a phone already let in", () => {
    const reply = ask(gate, "/manifest.json", { cookie: `monkey_key=${key}` });
    expect(reply.blocked).toBe(true);
    expect(JSON.parse(reply.body)).toEqual({ name: "Monkey Music", start_url: `/?key=${key}` });
    expect(reply.headers["Cache-Control"]).toBe("no-store");
  });

  it("never gives the key to anyone else", () => {
    // Served as the plain file, by the usual route.
    expect(ask(gate, "/manifest.json").blocked).toBe(false);
    expect(ask(gate, "/manifest.json", { cookie: "monkey_key=wrongwrong" }).blocked).toBe(false);
  });
});

describe("lyric lines sent for translation", () => {
  it("are cut by bytes without splitting a character", () => {
    const line = "a" + "漢".repeat(200);
    const cut = clipBytes(line);
    expect(Buffer.byteLength(cut)).toBeLessThanOrEqual(450);
    expect(Buffer.byteLength(cut)).toBeGreaterThan(445);
    expect(line.startsWith(cut)).toBe(true);
    expect(clipBytes("😀".repeat(200))).toBe("😀".repeat(112));
    expect(clipBytes("short")).toBe("short");
    expect(chunkLines([cut, cut]).length).toBe(2);
  });

  it("never send a broken character to the service", async () => {
    let sent = "";
    await translateLines(["é".repeat(400)], "es", "en", async (url) => {
      sent = new URL(url).searchParams.get("q");
      return new Response(JSON.stringify({ responseStatus: 200, responseData: { translatedText: "e" } }));
    });
    expect(sent).toBe("é".repeat(225));
  });
});
