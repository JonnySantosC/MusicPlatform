import { describe, expect, it } from "vitest";
import { applyPendingReset, askReset } from "./reset";
import { formatSize } from "./utils/size";
import { isMusicVideo, mayBeVideo, pickAudio, songAudioOf, songParts, withSongAudio } from "./songAudio";
import { lighter } from "./dataSaver";

function storage(items: Record<string, string>) {
  const map = new Map(Object.entries(items));
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    all: () => Object.fromEntries(map),
  } as unknown as Storage & { all(): Record<string, string> };
}

const saved = () =>
  storage({
    "monkey-music-store-v10": JSON.stringify({ favorites: ["a"], playCounts: { a: 3 }, volume: 0.5 }),
    "monkey-discover-weekly": "{}",
    "monkey-language": "es",
    other: "not ours",
  });

describe("Reset in Settings", () => {
  it("does nothing until asked", () => {
    const s = saved();
    const before = s.all();
    expect(applyPendingReset(s)).toBe(false);
    expect(s.all()).toEqual(before);
  });

  it("empties what was listened to and keeps the rest, once", () => {
    const s = saved();
    askReset(s, { libraryKey: "monkey-music-store-v10", fields: { playCounts: {} }, replace: false, drop: ["monkey-discover-weekly", "other"] });
    expect(applyPendingReset(s)).toBe(true);
    expect(JSON.parse(s.getItem("monkey-music-store-v10")!)).toEqual({ favorites: ["a"], playCounts: {}, volume: 0.5 });
    expect(s.getItem("monkey-discover-weekly")).toBeNull();
    // Only this app's own items, and the language stays.
    expect(s.getItem("other")).toBe("not ours");
    expect(s.getItem("monkey-language")).toBe("es");
    expect(applyPendingReset(s)).toBe(false);
  });

  it("can replace the whole library, leaving the user in place", () => {
    const s = saved();
    askReset(s, { libraryKey: "monkey-music-store-v10", fields: { favorites: [] }, replace: true, drop: [] });
    applyPendingReset(s);
    expect(JSON.parse(s.getItem("monkey-music-store-v10")!)).toEqual({ favorites: [] });
  });

  it("changes nothing when the wish or the library is damaged", () => {
    const s = saved();
    s.setItem("monkey-reset", "{not json");
    expect(applyPendingReset(s)).toBe(false);
    expect(s.getItem("monkey-music-store-v10")).toContain("playCounts");
  });
});

describe("sizes", () => {
  it("reads in KB or MB", () => {
    expect(formatSize(2048)).toBe("2 KB");
    expect(formatSize(3.5 * 1024 * 1024)).toBe("3.5 MB");
  });
});

describe("a music video plays its song's own audio", () => {
  const video = { id: "vid00000001", title: "KISS - Ride to It (Official Music Video)", artist: "KissVEVO", duration: 260, coverUrl: "", audioUrl: "/api/stream/vid00000001", source: "youtube" as const };
  const upload = (id: string, title: string, artist: string, duration: number) => ({ ...video, id, title, artist, duration, audioUrl: `/api/stream/${id}` });

  it("knows a music video by its title or channel", () => {
    expect(isMusicVideo(video)).toBe(true);
    expect(isMusicVideo({ title: "Song (Official)", artist: "A" })).toBe(true);
    expect(isMusicVideo({ title: "Artista - Tema (Video Oficial)", artist: "A" })).toBe(true);
    expect(isMusicVideo({ title: "Ride to It", artist: "Kiss - Topic" })).toBe(false);
    expect(isMusicVideo({ title: "Video Games", artist: "Lana Del Rey - Topic" })).toBe(false);
  });

  it("reads the artist and song out of the title", () => {
    expect(songParts(video)).toEqual({ artist: "KISS", title: "Ride to It" });
    expect(songParts({ title: "Ride to It", artist: "Kiss - Topic" })).toEqual({ artist: "Kiss", title: "Ride to It" });
  });

  it("picks the upload of the song, at the song's length", () => {
    const results = [
      video,
      upload("vid00000002", "KISS - Ride to It (Official Video)", "Kiss", 214),
      upload("vid00000003", "Ride to It (Live)", "Kiss - Topic", 214),
      upload("vid00000004", "Ride to It", "Somebody Else", 214),
      upload("vid00000005", "Kiss - Ride to It (Lyrics)", "Lyric Place", 215),
      upload("vid00000006", "Ride to It", "Kiss - Topic", 218),
      upload("vid00000007", "Ride to It", "Kiss - Topic", 300),
    ];
    const best = pickAudio(results, video, [214]);
    // A few seconds longer is still the song, and keeps the lyrics' length.
    expect([best?.track.id, best?.length]).toEqual(["vid00000006", 214]);
    // With no length to go by, only the label's own upload will do.
    expect(pickAudio(results.slice(0, 5), video, [])).toBeNull();
    expect(pickAudio(results, video, [])?.track.id).toBe("vid00000006");
    expect(pickAudio([upload("vid00000008", "Another Song", "Kiss - Topic", 214)], video, [214])).toBeNull();
    // A shorter edit's length serves when nothing matches the likeliest one.
    expect(pickAudio([upload("vid00000009", "Kiss - Ride to It", "A Fan", 185)], video, [214, 185])?.length).toBe(185);
    // Nothing as long as the video itself.
    expect(pickAudio([upload("vid00000010", "Ride to It", "Kiss - Topic", 258)], video, [258])).toBeNull();
  });

  it("looks at videos, not at the label's own uploads", () => {
    expect(mayBeVideo({ ...video, artist: "Kiss", title: "Kiss - Ride to It" })).toBe(true);
    expect(mayBeVideo({ ...video, artist: "Kiss - Topic" })).toBe(false);
    expect(mayBeVideo({ ...video, source: "archive" as never })).toBe(false);
  });

  it("marks what is swapped, and data saver still asks for the light copy", () => {
    const swapped = withSongAudio(video, "vid00000006", 213);
    expect([swapped.id, swapped.duration, songAudioOf(swapped), songAudioOf(video)]).toEqual(["vid00000001", 213, "vid00000006", undefined]);
    expect(lighter(swapped.audioUrl, "always", false)).toBe("/api/stream/vid00000006?as=vid00000001&quality=low");
  });
});
