import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { downloaderReady, isDeleted, keepYtDlpFresh, updateYtDlp } from "./backend.mjs";
import { forget } from "./lan-gate.mjs";
import { JAM_PAGE } from "./jam-page.mjs";

const cannotStart = () => {
  throw new Error("EBUSY");
};

describe("a yt-dlp that cannot even be started", () => {
  it("is a failed update, and searching still works afterwards", async () => {
    await expect(updateYtDlp(cannotStart)).resolves.toBe(false);
    await expect(downloaderReady()).resolves.toBeUndefined();
  });

  it("is tried again at the next look", async () => {
    vi.useFakeTimers();
    try {
      const run = vi.fn(cannotStart);
      keepYtDlpFresh(path.join(os.tmpdir(), "monkey-no-such-stamp"), run);
      await vi.advanceTimersByTimeAsync(10);
      await vi.advanceTimersByTimeAsync(6 * 60 * 60 * 1000 + 10);
      expect(run.mock.calls.length).toBeGreaterThan(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("scanned folders", () => {
  it("are forgotten when deleted, not when their drive is away", () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "monkey-roots-"));
    expect(isDeleted(home)).toBe(false);
    expect(isDeleted(path.join(home, "gone"))).toBe(true);
    // Its parent is missing too: a drive or share that is not connected.
    expect(isDeleted(path.join(home, "usb", "Music"))).toBe(false);
    fs.rmSync(home, { recursive: true });
  });
});

describe("wrong guesses at the phone key", () => {
  it("cannot be wiped by a crowd of new addresses", () => {
    const now = 1_000_000;
    const wrong = new Map([["attacker", Array(20).fill(now)]]);
    for (let i = 0; i < 40; i++) {
      wrong.set(`new${i}`, [now]);
      forget(wrong, now, 10);
    }
    expect(wrong.size).toBe(10);
    expect(wrong.has("attacker")).toBe(true);
    expect(wrong.has("new39")).toBe(true);
    // Room is still made when everyone is shut out.
    const all = new Map(Array.from({ length: 12 }, (_, i) => [`a${i}`, Array(20).fill(now)]));
    forget(all, now, 10);
    expect([...all.keys()][0]).toBe("a2");
  });
});

describe("the Jam guest page", () => {
  it("asks less and less often once the Jam has ended", async () => {
    vi.useFakeTimers();
    try {
      const script = JAM_PAGE.slice(JAM_PAGE.lastIndexOf("<script>") + 8, JAM_PAGE.lastIndexOf("</script>"));
      const element = () => ({ value: "", textContent: "", style: {}, addEventListener() {}, append() {}, replaceChildren() {}, setAttribute() {} });
      const document = { hidden: false, addEventListener() {}, getElementById: element, querySelector: element, querySelectorAll: () => [], createElement: element, documentElement: element() };
      let answering = true;
      const fetch = vi.fn(async (url) => {
        if (!String(url).endsWith("/state")) return { ok: true, json: async () => ({}) };
        if (!answering) throw new Error("gone");
        return { ok: true, json: async () => ({ nowPlaying: null, queue: [] }) };
      });
      const storage = { getItem: () => null, setItem() {} };
      new Function("document", "fetch", "localStorage", "location", "navigator", script)(document, fetch, storage, { pathname: "/j/abc", search: "" }, { language: "en" });
      const asked = () => fetch.mock.calls.filter(([url]) => String(url).endsWith("/state")).length;
      await vi.advanceTimersByTimeAsync(60_000);
      expect(asked()).toBeGreaterThanOrEqual(15);
      answering = false;
      await vi.advanceTimersByTimeAsync(10 * 60_000);
      const before = asked();
      await vi.advanceTimersByTimeAsync(10 * 60_000);
      expect(asked() - before).toBeLessThanOrEqual(11);
      expect(asked() - before).toBeGreaterThanOrEqual(9);
    } finally {
      vi.useRealTimers();
    }
  });
});
