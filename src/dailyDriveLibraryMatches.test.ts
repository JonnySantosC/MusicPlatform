import { describe, expect, it } from "vitest";
import { weave } from "./dailyDrive";
import { libraryMatches } from "./libraryMatches";
import type { Track } from "./store/player";

const song = (id: string, title = id, artist = "Artist"): Track => ({ id, title, artist, coverUrl: "", audioUrl: `/a/${id}` });
const ids = (list: Track[]) => list.map((t) => t.id).join(" ");

describe("Daily Drive", () => {
  const songs = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => song(`s${n}`));

  it("puts three songs after each episode, for up to three shows", () => {
    const news = [song("n1"), song("n2"), song("n3"), song("n4")];
    expect(ids(weave(news, songs))).toBe("n1 s1 s2 s3 n2 s4 s5 s6 n3 s7 s8 s9");
  });

  it("still plays the news with few songs", () => {
    expect(ids(weave([song("n1"), song("n2")], songs.slice(0, 2)))).toBe("n1 s1 s2 n2");
    expect(weave([], songs)).toEqual([]);
  });
});

describe("matches from your library", () => {
  const known = [song("1", "Halo", "Beyoncé"), song("2", "Shallow Halo", "Other"), { ...song("3", "Halo FM", "Radio"), source: "radio" as const }];
  const lists = [{ id: "p", name: "Halo hits", tracks: [] }];

  it("waits for two letters", () => {
    expect(libraryMatches(known, lists, "h")).toBeNull();
    expect(libraryMatches(known, lists, "zz")).toBeNull();
  });

  it("ignores accents, leaves radio out and puts titles that start so first", () => {
    const found = libraryMatches([...known].reverse(), lists, "halo")!;
    expect(ids(found.songs)).toBe("1 2");
    expect(found.playlists).toHaveLength(1);
    expect(libraryMatches(known, lists, "beyonce")!.artists).toEqual(["Beyoncé"]);
  });
});
