import { describe, expect, it, vi } from "vitest";
import { appleAddress, isIOS } from "./platform";
import { onLyricLine, setLyricLine, shownAs } from "./nowShowing";
import { songMessage } from "./shareSong";
import { generatePlaylist } from "./ai/generate";

describe("telling an iPhone or iPad apart", () => {
  it("knows an iPad that calls itself a Mac", () => {
    expect(isIOS("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", "iPhone", 5)).toBe(true);
    expect(isIOS("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", "MacIntel", 5)).toBe(true);
    expect(isIOS("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", "MacIntel", 0)).toBe(false);
    expect(isIOS("Mozilla/5.0 (Linux; Android 15)", "Linux armv8l", 5)).toBe(false);
  });

  it("asks for Apple's audio format for streamed songs only", () => {
    expect(appleAddress("/api/stream/abc123")).toBe("/api/stream/abc123?format=m4a");
    expect(appleAddress("/api/stream/abc123?quality=low")).toBe("/api/stream/abc123?quality=low&format=m4a");
    expect(appleAddress("/api/local/stream?path=a")).toBe("/api/local/stream?path=a");
    expect(appleAddress("https://example.com/show.mp3")).toBe("https://example.com/show.mp3");
  });
});

describe("the lock screen's words", () => {
  it("shows the line being sung, then the song again", () => {
    const song = { title: "Song", artist: "Singer" };
    const changed = vi.fn();
    const stop = onLyricLine(changed);
    setLyricLine("la la");
    setLyricLine("la la");
    expect(shownAs(song)).toEqual({ title: "la la", artist: "Song · Singer" });
    setLyricLine("");
    expect(shownAs(song)).toEqual(song);
    expect(changed).toHaveBeenCalledTimes(2);
    stop();
  });
});

describe("sharing a song", () => {
  it("sends a link that opens it", () => {
    expect(songMessage({ id: "abc", title: "Song", artist: "Singer - Topic" })).toBe(
      "Song – Singer\nhttps://music.youtube.com/watch?v=abc"
    );
    expect(songMessage({ id: "p1", title: "Episode", artist: "Show", source: "podcast" })).toBe("Episode – Show");
  });
});

describe("closing a prompted playlist while it searches", () => {
  it("ends quietly", async () => {
    const stop = new AbortController();
    let asked = 0;
    // The panel is closed while the first search is still on its way.
    vi.stubGlobal("fetch", (_: string, init?: { signal?: AbortSignal }) => {
      asked += 1;
      return new Promise((_, fail) => {
        init?.signal?.addEventListener("abort", () => fail(new DOMException("closed", "AbortError")));
        queueMicrotask(() => stop.abort());
      });
    });
    const made = await generatePlaylist("chill jazz", { useTaste: false, onProgress: () => {}, signal: stop.signal });
    expect(made.tracks).toEqual([]);
    // No search was started after it was closed.
    expect(asked).toBeGreaterThan(0);
    expect(asked).toBeLessThanOrEqual(2);
    vi.unstubAllGlobals();
  });
});
