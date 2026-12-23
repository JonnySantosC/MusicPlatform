import { describe, expect, it } from "vitest";
import { chaptersFrom, createBooks, length, searchAddress } from "../server/books.mjs";
import { createSegments, segmentsAddress } from "../server/segments.mjs";

const answer = (body, status = 200) => ({ ok: status < 300, status, json: async () => body });

const files = [
  { name: "ch10_64kb.mp3", format: "64Kbps MP3", title: "Ten", length: "1:05" },
  { name: "ch2_64kb.mp3", format: "64Kbps MP3", title: "<b>Two</b>", length: "61.4" },
  { name: "ch2.mp3", format: "VBR MP3" },
  { name: "cover.jpg", format: "JPEG" },
];

describe("audiobooks", () => {
  it("lists one file per chapter, in reading order", () => {
    expect(chaptersFrom(files)).toEqual([
      { file: "ch2_64kb.mp3", title: "Two", duration: 61 },
      { file: "ch10_64kb.mp3", title: "Ten", duration: 65 },
    ]);
    expect(chaptersFrom([{ name: "a.mp3", format: "VBR MP3" }])).toHaveLength(1);
    expect(length("1:02:03")).toBe(3723);
    expect(length("soon")).toBe(0);
  });

  it("does not pass search syntax on", () => {
    const query = decodeURIComponent(searchAddress('a) OR collection:(x" *', "es").split("q=")[1].split("&fl")[0]);
    // Only the words are left: no brackets, colons, quotes or joining words of theirs.
    const [, title] = /AND \(title:\(([^()]*)\) OR creator:\(/.exec(query);
    expect(title.split(/\s+/)).toEqual(["a", "collection", "x"]);
    expect(query).toContain("AND language:(spa OR Spanish)");
  });

  it("only hands out chapters the book really has", async () => {
    const books = createBooks({
      fetchImpl: async () => answer({ metadata: { title: "A Tale", collection: ["librivoxaudio"] }, files }),
    });
    expect(await books.address("tale_1", "ch2_64kb.mp3")).toBe("https://archive.org/download/tale_1/ch2_64kb.mp3");
    expect(await books.address("tale_1", "../../secret")).toBeNull();
    const other = createBooks({ fetchImpl: async () => answer({ metadata: { collection: "software" }, files }) });
    await expect(other.book("game")).rejects.toThrow("Not an audiobook");
  });
});

describe("talking parts of videos", () => {
  it("sends only the start of the id's hash", () => {
    const address = segmentsAddress("dQw4w9WgXcQ");
    expect(address).toMatch(/skipSegments\/[0-9a-f]{4}\?/);
    expect(address).not.toContain("dQw4w9WgXcQ");
  });

  it("keeps the marks of the video that was asked for", async () => {
    const lookup = createSegments({
      fetchImpl: async () =>
        answer([
          { videoID: "otherVideo1", segments: [{ segment: [1, 9], category: "music_offtopic" }] },
          {
            videoID: "dQw4w9WgXcQ",
            segments: [
              { segment: [200, 210], category: "music_offtopic", videoDuration: 213 },
              { segment: [0, 12.5], category: "music_offtopic", videoDuration: 213 },
              { segment: [20, 30], category: "sponsor" },
              { segment: [0, 0], category: "music_offtopic" },
            ],
          },
        ]),
    });
    expect(await lookup("dQw4w9WgXcQ")).toEqual({ duration: 213, parts: [[0, 12.5], [200, 210]] });
    const nothing = createSegments({ fetchImpl: async () => answer("Not Found", 404) });
    expect(await nothing("dQw4w9WgXcQ")).toEqual({ duration: 0, parts: [] });
  });
});
