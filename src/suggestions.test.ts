import { describe, expect, it } from "vitest";
import { seedArtists, similarArtists } from "./suggestions";
import type { Track } from "./store/player";

const song = (id: string, artist: string, source: Track["source"] = "youtube"): Track =>
  ({ id, title: id, artist, coverUrl: `/c/${id}`, audioUrl: "", source }) as Track;

describe("suggestions", () => {
  it("asks about a playlist's main artists, two at a time", () => {
    const list = [song("1", "A"), song("2", "B"), song("3", "B"), song("4", "C"), song("5", "C"), song("6", "C"), song("7", "News", "podcast")];
    expect(seedArtists(list, 0)).toEqual(["C", "B"]);
    expect(seedArtists(list, 1)).toEqual(["A", "C"]);
    expect(seedArtists([song("1", "A - Topic")], 3)).toEqual(["A"]);
    expect(seedArtists([], 0)).toEqual([]);
  });

  it("names other artists once, leaving out the one in hand and the blocked", () => {
    const found = [song("1", "Queen"), song("2", "Queen, David Bowie"), song("3", "Kiss"), song("4", "kiss"), song("5", "Ratt"), song("6", "Poison")];
    const block = { blockedSongs: {}, blockedArtists: ["Ratt"] };
    expect(similarArtists(found, "Queen", block).map((a) => a.name)).toEqual(["Kiss", "Poison"]);
    expect(similarArtists(found, "Queen", block, 1)).toHaveLength(1);
  });
});
