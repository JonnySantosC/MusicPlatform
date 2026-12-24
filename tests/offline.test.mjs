import { afterAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createSavedLyrics } from "../server/saved-lyrics.mjs";
import { createDiscover } from "../server/discover.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "monkey-offline-"));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

const offline = async () => {
  throw new Error("no signal");
};
const found = (exact) => ({ exact, versions: [{ syncedLyrics: "[00:01.00]hi" }] });
const rules = (key, loose) => ({ key, loose, good: (v) => v.exact, worthKeeping: (v) => v.versions.length > 0 });

describe("lyrics kept on the device", () => {
  it("answers without asking again when the timing fits", async () => {
    const store = createSavedLyrics(path.join(dir, "a"));
    await store.keep(rules("Song|200"), async () => found(true));
    expect(await store.keep(rules("song|200"), offline)).toEqual(found(true));
  });

  it("asks again when it does not fit, and falls back with no signal", async () => {
    const store = createSavedLyrics(path.join(dir, "b"));
    await store.keep(rules("song|200", "song"), async () => found(false));
    let asked = 0;
    await store.keep(rules("song|200", "song"), async () => (asked++, found(false)));
    expect(asked).toBe(1);
    // The length is not known this time.
    expect(await store.keep(rules("song|0", "song"), offline)).toEqual(found(false));
  });

  it("does not remember that nothing was found", async () => {
    const store = createSavedLyrics(path.join(dir, "c"));
    await store.keep(rules("song"), async () => ({ exact: false, versions: [] }));
    await expect(store.keep(rules("song"), offline)).rejects.toThrow("no signal");
  });
});

describe("downloading a chapter", () => {
  const reply = (chunks) => async () => new Response(new ReadableStream({
    async start(controller) {
      for (const chunk of chunks) {
        if (chunk instanceof Error) return controller.error(chunk);
        controller.enqueue(new TextEncoder().encode(chunk));
      }
      controller.close();
    },
  }));

  it("keeps the whole file, or nothing at all", async () => {
    const target = path.join(dir, "book-1.mp3");
    await createDiscover({ external: reply(["ab", "cd"]) }).save("https://x", target);
    expect(fs.readFileSync(target, "utf8")).toBe("abcd");

    const cut = path.join(dir, "book-2.mp3");
    await expect(createDiscover({ external: reply(["ab", new Error("cut")]) }).save("https://x", cut)).rejects.toThrow();
    const big = path.join(dir, "book-3.mp3");
    await expect(createDiscover({ external: reply(["abcdef"]) }).save("https://x", big, 3)).rejects.toThrow("too large");
    expect(fs.readdirSync(dir).filter((f) => f.startsWith("book-"))).toEqual(["book-1.mp3"]);
  });
});
