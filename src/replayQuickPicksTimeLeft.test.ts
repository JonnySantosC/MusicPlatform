import { describe, expect, it } from "vitest";
import { quickPicks, replayLists, youtubeTrack } from "./store/library";
import { sanitizePersisted } from "./store/sanitize";

const now = new Date(2026, 2, 20, 9, 0).getTime();
const HOUR = 60 * 60 * 1000;
const songs = ["a", "b", "c", "d", "e"].map((id) => youtubeTrack(id, `Song ${id}`, "Someone"));

const library = (history: [string, number][], more = {}) => ({
  tracks: songs,
  favorites: [] as string[],
  favoriteTracks: [],
  playlists: [],
  recentlyPlayed: [],
  offlineTracks: {},
  playCounts: {},
  playHistory: history.map(([id, at]) => ({ id, at })),
  ...more,
});

const march = new Date(2026, 2, 5, 12).getTime();
const february = new Date(2026, 1, 5, 12).getTime();

describe("Replay", () => {
  it("makes a list per month, newest first, most played on top", () => {
    const lists = replayLists(
      library([["a", march], ["b", march], ["b", march + 1], ["c", march], ["c", february], ["d", february], ["e", february]]),
      now
    );
    expect(lists.map((l) => l.id)).toEqual(["replay-2026-03", "replay-2026-02"]);
    expect(lists[0].tracks.map((t) => t.id)).toEqual(["b", "a", "c"]);
    expect(lists[0].name).toContain("2026");
    expect(lists[0].description).toBe("4 plays that month");
  });

  it("skips a month with too little in it", () => {
    expect(replayLists(library([["a", march], ["a", march + 1], ["b", march]]), now)).toEqual([]);
  });
});

describe("Quick Picks", () => {
  it("puts what is played at this hour first", () => {
    const morning = now - 24 * HOUR;
    const night = now - 34 * HOUR;
    const picks = quickPicks(library([["a", night], ["a", night - 1], ["b", morning]]), now);
    expect(picks.map((t) => t.id)).toEqual(["b", "a"]);
  });

  it("leaves out what was heard within the hour, and counts likes", () => {
    const picks = quickPicks(library([["a", now - HOUR / 2], ["b", now - 48 * HOUR]], { favorites: ["c"] }), now);
    expect(picks.map((t) => t.id)).toEqual(["b", "c"]);
  });
});

describe("Time left", () => {
  it("is remembered, and only as yes or no", () => {
    expect(sanitizePersisted({ showTimeLeft: true }).showTimeLeft).toBe(true);
    expect(sanitizePersisted({ showTimeLeft: "yes" }).showTimeLeft).toBeUndefined();
  });
});
