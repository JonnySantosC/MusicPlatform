import { describe, expect, it } from "vitest";
import { videoLink } from "./links";

const watch = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";

describe("video links", () => {
  it("reads the usual kinds of link", () => {
    for (const link of [
      watch,
      "https://youtu.be/dQw4w9WgXcQ?si=abc",
      "https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=RDabc",
      "https://m.youtube.com/shorts/dQw4w9WgXcQ",
    ]) {
      expect(videoLink(link)).toBe(watch);
    }
  });

  it("finds the link inside shared text", () => {
    expect(videoLink("Listen to this: https://youtu.be/dQw4w9WgXcQ today")).toBe(watch);
  });

  it("ignores everything else", () => {
    for (const text of [
      "daft punk",
      "https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ",
      "https://www.youtube.com/playlist?list=PLabc",
      "https://youtu.be/short",
      "file:///watch?v=dQw4w9WgXcQ",
    ]) {
      expect(videoLink(text)).toBeNull();
    }
  });
});
