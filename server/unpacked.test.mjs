import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { checksumFor, fetchUnpacked, unpackedCopy } from "./unpacked.mjs";

let dir;
beforeEach(() => (dir = fs.mkdtempSync(path.join(os.tmpdir(), "monkey-unpacked-"))));
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

/** A release holding `zip`, and what was asked of it. */
function release(zip, sum = createHash("sha256").update(zip).digest("hex")) {
  const asked = [];
  return {
    asked,
    get: async (url) => {
      asked.push(url.split("/").at(-1));
      return Buffer.from(url.endsWith("SUMS") ? `${"0".repeat(64)}  yt-dlp.exe\n${sum}  yt-dlp_win.zip\n` : zip);
    },
    unpack: async (archive, to) => fs.writeFileSync(path.join(to, "yt-dlp.exe"), fs.readFileSync(archive)),
    check: async () => {},
  };
}

describe("the unpacked yt-dlp", () => {
  it("reads the checksum for the file asked for", () => {
    expect(checksumFor(`${"a".repeat(64)}  yt-dlp_win.zip\n`, "yt-dlp_win.zip")).toBe("a".repeat(64));
    expect(checksumFor(`${"a".repeat(64)} *yt-dlp_win.zip\r\n`, "yt-dlp_win.zip")).toBe("a".repeat(64));
    expect(checksumFor("<html>Not found</html>", "yt-dlp_win.zip")).toBeNull();
  });

  it("is fetched once, and again only when there is a newer one", async () => {
    expect(unpackedCopy(dir)).toBeNull();
    const first = release("one");
    const exe = await fetchUnpacked(dir, first);
    expect(unpackedCopy(dir)).toBe(exe);
    expect(fs.readFileSync(exe, "utf8")).toBe("one");

    const same = release("one");
    expect(await fetchUnpacked(dir, same)).toBe(exe);
    expect(same.asked).toEqual(["SHA2-256SUMS"]);

    const newer = await fetchUnpacked(dir, release("two"));
    expect(unpackedCopy(dir)).toBe(newer);
    // The one before is left until the next look: it may still be running.
    expect(fs.existsSync(exe)).toBe(true);
    await fetchUnpacked(dir, release("two"));
    expect(fs.existsSync(exe)).toBe(false);
  });

  it("refuses a download that does not match its checksum", async () => {
    const exe = await fetchUnpacked(dir, release("good"));
    await expect(fetchUnpacked(dir, release("tampered", "b".repeat(64)))).rejects.toThrow(/checksum/);
    expect(unpackedCopy(dir)).toBe(exe);
  });

  it("is not used when it will not start", async () => {
    const broken = { ...release("broken"), check: async () => Promise.reject(new Error("will not start")) };
    await expect(fetchUnpacked(dir, broken)).rejects.toThrow("will not start");
    expect(unpackedCopy(dir)).toBeNull();
    expect(fs.readdirSync(dir)).toEqual([]);
  });
});
