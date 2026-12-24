import { describe, expect, it } from "vitest";
import { parseSongList, toCsv } from "./songList";
import { bestMatch, freshPicks, nextAt, weekOf } from "./picking";
import { countsAsListen } from "./scrobble";
import type { Track } from "./store/player";

const track = (id: string, title: string, artist = "Artist", duration = 200): Track => ({
  id, title, artist, duration, coverUrl: "", audioUrl: "",
});

describe("reading song lists", () => {
  it("reads an Exportify (Spotify) CSV with quotes and commas", () => {
    const csv = '\ufeff"Track URI","Track Name","Artist Name(s)"\r\n"x","One, Two","A ""B"""\r\n"y","Solo","C"\r\n';
    expect(parseSongList(csv)).toEqual([
      { title: "One, Two", artist: 'A "B"' },
      { title: "Solo", artist: "C" },
    ]);
  });

  it("reads plain lines and M3U", () => {
    expect(parseSongList("1. Band - Tune\n# note\nOnly Title\n")).toEqual([
      { artist: "Band", title: "Tune" },
      { artist: "", title: "Only Title" },
    ]);
    expect(parseSongList("#EXTM3U\n#EXTINF:200,Band - Tune\n/music/a.mp3\n")).toEqual([{ artist: "Band", title: "Tune" }]);
  });

  it("writes CSV that reads back and cannot run as a formula", () => {
    const csv = toCsv([{ title: '=HYPERLINK("x")', artist: "A, B" }]);
    expect(csv).toContain(`"'=HYPERLINK(""x"")","A, B"`);
    expect(parseSongList(csv)[0].artist).toBe("A, B");
  });
});

describe("matching a named song", () => {
  it("prefers the song itself over covers, lives and long mixes", () => {
    const results = [
      track("1", "Tune (Cover)", "Someone"),
      track("2", "Tune - Live at the Hall", "Band"),
      track("3", "Band - Tune (Official Audio)", "Band - Topic"),
      track("4", "Band Tune 1 hour", "Band", 3600),
    ];
    expect(bestMatch(results, { title: "Tune", artist: "Band", duration: 201 })?.id).toBe("3");
    expect(bestMatch([], { title: "x", artist: "y" })).toBeNull();
  });
});

describe("Discover Weekly", () => {
  it("changes on Mondays", () => {
    expect(weekOf(new Date(2026, 0, 5).getTime())).toBe(weekOf(new Date(2026, 0, 11, 23).getTime()));
    expect(weekOf(new Date(2026, 0, 12).getTime())).not.toBe(weekOf(new Date(2026, 0, 11).getTime()));
  });

  it("only picks songs you have not heard, taking turns", () => {
    const picks = freshPicks(
      [[track("a", "A"), track("b", "B")], [track("c", "C"), track("d", "Old"), track("e", "Mix", "x", 4000)]],
      new Set(["b", "old|artist"])
    );
    expect(picks.map((t) => t.id)).toEqual(["a", "c"]);
  });
});

describe("alarm and scrobbling rules", () => {
  it("finds the next time the clock shows it", () => {
    const now = new Date(2026, 0, 5, 8, 0).getTime();
    expect(new Date(nextAt("09:30", now)).getHours()).toBe(9);
    expect(new Date(nextAt("07:00", now)).getDate()).toBe(6);
  });

  it("counts half a song or four minutes", () => {
    expect(countsAsListen(99, 200)).toBe(false);
    expect(countsAsListen(100, 200)).toBe(true);
    expect(countsAsListen(240, 1000)).toBe(true);
    expect(countsAsListen(20, 30)).toBe(false);
  });

  it("reads back its own file unchanged, even a name that starts like a formula", () => {
    const songs = [{ title: "-1; the end", artist: "@band" }];
    expect(parseSongList(toCsv(songs))).toEqual(songs);
  });

  it("splits only on the mark the file uses", () => {
    expect(parseSongList("Track Name,Artist\nYes; No,Band")).toEqual([{ title: "Yes; No", artist: "Band" }]);
    expect(parseSongList("Title;Artist\nOne, two;Band")).toEqual([{ title: "One, two", artist: "Band" }]);
  });
});
