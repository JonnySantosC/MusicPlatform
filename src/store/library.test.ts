import { describe, expect, it } from "vitest";
import { dayPart, daylist, recap, topArtists, type LibrarySource } from "./library";

const at = (hour: number, dayOffset = 0) => new Date(2026, 5, 10 - dayOffset, hour).getTime();

const lib: LibrarySource = {
  tracks: [],
  favorites: [],
  favoriteTracks: [],
  playlists: [],
  recentlyPlayed: [],
  offlineTracks: {},
  playCounts: {
    aaaaaaaaaaa: { count: 5, title: "Morning song", artist: "Sun - Topic" },
    bbbbbbbbbbb: { count: 2, title: "Night song", artist: "Moon" },
  },
  playHistory: [
    { id: "aaaaaaaaaaa", at: at(8) },
    { id: "aaaaaaaaaaa", at: at(9, 1) },
    { id: "bbbbbbbbbbb", at: at(23, 1) },
    { id: "bbbbbbbbbbb", at: at(23, 400) },
  ],
};

describe("daylist", () => {
  it("splits the day into four parts", () => {
    expect([6, 13, 19, 2].map((h) => dayPart(at(h)))).toEqual(["morning", "afternoon", "evening", "night"]);
  });

  it("picks what is usually played around now", () => {
    const day = daylist(lib, at(10));
    expect(day.name).toBe("Wednesday morning");
    expect(day.tracks.map((t) => t.title)).toEqual(["Morning song"]);
  });
});

describe("recap", () => {
  it("counts only the chosen period", () => {
    const data = recap(lib, at(0, 30));
    expect(data.plays).toBe(3);
    expect(data.songs.map((s) => [s.title, s.plays])).toEqual([["Morning song", 2], ["Night song", 1]]);
    expect(data.artists[0]).toEqual({ name: "Sun", plays: 2 });
    expect(data.minutes).toBe(Math.round((3 * 210) / 60));
    expect(data.busiest?.plays).toBe(2);
    expect(data.favouritePart).toBe("morning");
  });

  it("uses the full play counts for all time", () => {
    expect(recap(lib, 0).plays).toBe(7);
  });

  it("ranks artists by plays", () => {
    expect(topArtists(lib, 5)).toEqual(["Sun", "Moon"]);
  });
});
