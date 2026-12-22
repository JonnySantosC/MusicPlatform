import { describe, expect, it } from "vitest";
import { captionsToLrc, captionTrack, choose, cleanTitle, lookups, songFrom } from "../server/lyrics.mjs";

const result = (id, trackName, artistName, duration, synced = `[00:${id}0.00]words ${id}`) => ({
  id, trackName, artistName, duration, syncedLyrics: synced, plainLyrics: `words ${id}`,
});

describe("reading a video title", () => {
  it("drops what describes the video and keeps what describes the song", () => {
    expect(cleanTitle("Never Gonna Give You Up (Official Music Video) [4K Remaster]")).toBe("Never Gonna Give You Up");
    expect(cleanTitle("Song (Live at Wembley) | Official")).toBe("Song (Live at Wembley)");
    expect(cleanTitle("Song ft. Somebody (Remix)")).toBe("Song (Remix)");
  });

  it("finds the artist in the title, whatever the channel is called", () => {
    expect(songFrom("RickAstleyVEVO", "Rick Astley – Never Gonna Give You Up (Official Video)")).toEqual({
      artist: "Rick Astley", title: "Never Gonna Give You Up", channel: "RickAstley",
    });
    expect(songFrom("Adele - Topic", "Hello")).toEqual({ artist: "Adele", title: "Hello", channel: "Adele" });
  });
});

describe("choosing lyrics", () => {
  const song = songFrom("Rick Astley", "Never Gonna Give You Up");

  it("takes the version whose length matches, not the first one", () => {
    const got = choose(
      [result(1, "Never Gonna Give You Up", "Rick Astley", 300), result(2, "Never Gonna Give You Up", "Rick Astley", 213)],
      song, 212
    );
    expect(got.exact).toBe(true);
    expect(got.versions.map((v) => v.id)).toEqual(["2", "1"]);
    expect(got.versions[1].exact).toBe(false);
  });

  it("does not trust timing from an edit of another length", () => {
    const got = choose([result(1, "Never Gonna Give You Up", "Rick Astley", 213)], song, 245);
    expect(got.syncedLyrics).not.toBeNull();
    expect(got.exact).toBe(false);
  });

  it("refuses other songs and other people's songs of the same name", () => {
    const got = choose(
      [result(1, "Together Forever", "Rick Astley", 212), result(2, "Never Gonna Give You Up", "Barry White", 290)],
      song, 212
    );
    expect(got.versions).toEqual([]);
    expect(got.syncedLyrics).toBeNull();
  });

  it("prefers the studio recording unless a live one was asked for", () => {
    const both = [result(1, "Hello (Live)", "Adele", 295), result(2, "Hello", "Adele", 296)];
    expect(choose(both, songFrom("Adele", "Hello"), 295).versions[0].id).toBe("2");
    expect(choose(both, songFrom("Adele", "Hello (Live)"), 295).versions[0].id).toBe("1");
  });

  it("copes with accents, extra artists and channel names that are not the artist", () => {
    const found = [result(1, "Despacito", "Luis Fonsi, Daddy Yankee", 228)];
    expect(choose(found, songFrom("LuisFonsiVEVO", "Despacito ft. Daddy Yankee"), 229).exact).toBe(true);
    const accented = [result(2, "Déjà Vu", "Beyoncé", 240)];
    expect(choose(accented, songFrom("Beyonce", "Deja Vu"), 240).exact).toBe(true);
    // A record label's channel: only an identical title and length will do.
    expect(choose(found, songFrom("Some Label", "Despacito"), 228).versions).toHaveLength(1);
    expect(choose(found, songFrom("Some Label", "Despacito"), 280).versions).toHaveLength(0);
  });

  const timed = (id, seconds, start) => result(id, "Hello", "Adele", seconds, `[00:${String(start).padStart(2, "0")}.00]hello`);

  it("goes with what most results agree on", () => {
    const got = choose([timed(1, 263, 5), timed(2, 263, 36), timed(3, 263, 36)], songFrom("Adele", "Hello"), 263);
    expect(got.versions.map((v) => v.id)).toEqual(["2", "1"]);
  });

  it("distrusts a much longer video carrying the album's timing", () => {
    const album = [timed(1, 295, 6), timed(2, 295, 6), timed(3, 296, 6)];
    expect(choose([...album, timed(4, 367, 6)], songFrom("Adele", "Hello"), 367).exact).toBe(false);
    // Words that start later really were timed to the video.
    expect(choose([...album, timed(4, 367, 59)], songFrom("Adele", "Hello"), 367).exact).toBe(true);
  });

  it("reads titles that quote the song", () => {
    expect(songFrom("HYBE LABELS", "BTS (방탄소년단) 'Dynamite' Official MV")).toMatchObject({ artist: "BTS", title: "Dynamite" });
    expect(songFrom("Queen", "Don't Stop Me Now").title).toBe("Don't Stop Me Now");
  });

  it("asks the service for the exact length first", () => {
    expect(lookups(songFrom("Adele", "Hello"), 295)[0]).toContain("/get?artist_name=Adele&track_name=Hello&duration=295");
  });
});

describe("video captions", () => {
  const info = (subtitles, language = "en") => ({ language, subtitles });
  const json3 = (url) => [{ ext: "vtt", url }, { ext: "json3", url }];
  const address = "https://www.youtube.com/api/timedtext?v=x&fmt=json3";

  it("uses only captions written in the video's own language", () => {
    expect(captionTrack(info({ es: json3(address), "en-US": json3(`${address}&l=en`) }))).toBe(`${address}&l=en`);
    expect(captionTrack(info({ es: json3(address) }))).toBeNull();
    expect(captionTrack({ automatic_captions: { en: json3(address) }, language: "en" })).toBeNull();
  });

  it("never fetches from anywhere but YouTube", () => {
    expect(captionTrack(info({ en: json3("http://127.0.0.1/secret") }))).toBeNull();
    expect(captionTrack(info({ en: json3("https://www.youtube.com.evil.example/x") }))).toBeNull();
  });

  it("turns captions into timed lines", () => {
    const events = [
      { tStartMs: 0, segs: [{ utf8: "[Music]" }] },
      ...Array.from({ length: 8 }, (_, i) => ({ tStartMs: 61500 + i * 1000, segs: [{ utf8: "♪ line " }, { utf8: `${i} ♪` }] })),
    ];
    expect(captionsToLrc({ events }).split("\n")[0]).toBe("[01:01.50] line 0");
    expect(captionsToLrc({ events: events.slice(0, 4) })).toBeNull();
  });
});

describe("plain words next to timed ones", () => {
  const song = songFrom("Adele", "Hello");
  const found = (id, synced, plainText) => ({
    id, trackName: "Hello", artistName: "Adele", duration: 295, syncedLyrics: synced, plainLyrics: plainText,
  });
  const timed = found(1, "[00:10.00] Hello, it's me\n[00:20.00] I was wondering", null);

  it("are offered when the words differ", () => {
    const got = choose([timed, found(2, null, "Completely other words\nfor this one")], song, 295);
    expect(got.versions.map((v) => v.id)).toEqual(["1", "2"]);
  });

  it("are left out when they are the same words", () => {
    const got = choose([timed, found(2, null, "Hello, it's me\nI was wondering")], song, 295);
    expect(got.versions.map((v) => v.id)).toEqual(["1"]);
  });
});
