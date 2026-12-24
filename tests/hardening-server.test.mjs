import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { isAllowedLocalPath } from "../server/backend.mjs";
import { createMusicBrainz } from "../server/credits.mjs";
import { guardedLookup, isPublicAddress } from "../server/safe-fetch.mjs";

describe("outside addresses written unusually", () => {
  it("sees through IPv6 ways of writing a private address", () => {
    for (const ip of ["::ffff:7f00:1", "::ffff:c0a8:101", "64:ff9b::7f00:1", "2002:7f00:1::", "fd00::1", "fe80::1", "::1"]) {
      expect(isPublicAddress(ip), ip).toBe(false);
    }
    for (const ip of ["2606:4700::1111", "::ffff:808:808", "64:ff9b::808:808", "8.8.8.8"]) {
      expect(isPublicAddress(ip), ip).toBe(true);
    }
  });

  it("checks the address the connection really uses", async () => {
    const answer = (address) => guardedLookup(async () => [{ address, family: 4 }]);
    const ask = (lookup) => new Promise((done) => lookup("x", {}, (err, address) => done(err ? err.message : address)));
    expect(await ask(answer("127.0.0.1"))).toBe("Blocked address");
    expect(await ask(answer("93.184.216.34"))).toBe("93.184.216.34");
  });
});

describe("music folders", () => {
  it.skipIf(process.platform === "win32")("does not follow a shortcut out of the folder", () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "monkey-"));
    const music = path.join(base, "music");
    fs.mkdirSync(music);
    fs.writeFileSync(path.join(base, "secret.txt"), "x");
    fs.writeFileSync(path.join(music, "song.mp3"), "x");
    fs.symlinkSync(path.join(base, "secret.txt"), path.join(music, "link.mp3"));
    expect(isAllowedLocalPath(path.join(music, "song.mp3"), [music])).toBe(true);
    expect(isAllowedLocalPath(path.join(music, "link.mp3"), [music])).toBe(false);
    fs.rmSync(base, { recursive: true });
  });
});

describe("the credits queue", () => {
  it("turns people away rather than grow without end", async () => {
    const credits = createMusicBrainz({ gapMs: 1, fetchImpl: async () => new Response('{"recordings":[]}') });
    const all = await Promise.allSettled(Array.from({ length: 20 }, () => credits("A", "B")));
    expect(all.filter((r) => r.status === "rejected")).toHaveLength(8);
    await expect(credits("A", "B")).resolves.toBeNull();
  });
});
