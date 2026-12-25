import { describe, expect, it } from "vitest";
import { arrange, turned } from "./utils/list";
import { arrangePlaylists } from "./sorting";

const song = (title: string, artist = "A", duration = 100) => ({ id: title, title, artist, duration });
const titles = (list: { title: string }[]) => list.map((s) => s.title);

describe("sorting songs", () => {
  it("files letters the way a person would", () => {
    const songs = [song("Track 10"), song("zebra"), song("Éxtasis"), song("Track 2"), song("eden")];
    expect(titles(arrange(songs, "", "title"))).toEqual(["eden", "Éxtasis", "Track 2", "Track 10", "zebra"]);
  });

  it("keeps one artist's songs in title order, and the list given as it was", () => {
    const songs = [song("b", "Muse"), song("a", "Muse"), song("z", "Adele")];
    expect(titles(arrange(songs, "", "artist"))).toEqual(["z", "a", "b"]);
    expect(titles(turned(songs, true))).toEqual(["z", "a", "b"]);
    expect(titles(songs)).toEqual(["b", "a", "z"]);
  });
});

describe("sorting playlists", () => {
  const lists = [
    { name: "workout", tracks: [1] },
    { name: "Chill", tracks: [1, 2, 3] },
    { name: "Ánimo", tracks: [1, 2, 3] },
  ];
  const names = (list: { name: string }[]) => list.map((p) => p.name);

  it("by when they were made, by name, or fullest first", () => {
    expect(names(arrangePlaylists(lists, "custom", false))).toEqual(["workout", "Chill", "Ánimo"]);
    expect(names(arrangePlaylists(lists, "custom", true))).toEqual(["Ánimo", "Chill", "workout"]);
    expect(names(arrangePlaylists(lists, "name", false))).toEqual(["Ánimo", "Chill", "workout"]);
    expect(names(arrangePlaylists(lists, "songs", false))).toEqual(["Ánimo", "Chill", "workout"]);
    expect(names(arrangePlaylists(lists, "songs", true))).toEqual(["workout", "Chill", "Ánimo"]);
  });
});
