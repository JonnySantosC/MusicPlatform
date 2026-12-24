import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseLyrics } from "./lyrics";
import { libraryMatches } from "./libraryMatches";
import { stillWanted } from "./stillWanted";
import { listen } from "./voice";
import { usePlayerStore, type Track } from "./store/player";

const song = (id: string, title = id, artist = "Band"): Track =>
  ({ id, title, artist, duration: 200, coverUrl: "", audioUrl: `/api/stream/${id}`, source: "youtube" }) as Track;

describe("lyrics with more than words in them", () => {
  it("leaves out what is written about the file", () => {
    const lines = parseLyrics("[ar:Band]\n[by:Translator]\n[re:editor]\n[00:01.00]first");
    expect(lines.map((l) => l.text)).toEqual(["first"]);
    // A heading in plain words is part of the words.
    expect(parseLyrics("[Chorus]\nla").map((l) => l.text)).toEqual(["[Chorus]", "la"]);
  });

  it("moves every line by the file's own offset", () => {
    expect(parseLyrics("[offset:+500]\n[00:02.00]a").find((l) => l.text === "a")?.time).toBe(1.5);
    expect(parseLyrics("[offset:-1000]\n[00:02.00]a").find((l) => l.text === "a")?.time).toBe(3);
    expect(parseLyrics("[offset:5000]\n[00:02.00]a")[0].time).toBe(0);
  });

  it("does not show the times of single words", () => {
    expect(parseLyrics("[00:01.00]<00:01.00>one <00:01.50>two")[0].text).toBe("one two");
  });
});

describe("searching your own songs", () => {
  it("still finds them without accents, and names that start the same first", () => {
    const known = [song("a", "My Halo"), song("b", "Halo", "Beyoncé")];
    for (let i = 0; i < 2; i++) {
      expect(libraryMatches(known, [], "halo")?.songs.map((t) => t.id)).toEqual(["b", "a"]);
      expect(libraryMatches(known, [], "beyonce")?.artists).toEqual(["Beyoncé"]);
    }
  });
});

describe("a mix that takes a while", () => {
  beforeEach(() => usePlayerStore.setState({ tracks: [song("a"), song("b")], currentIndex: 0 }));
  const player = () => usePlayerStore.getState();

  it("is still wanted while the song only moves on by itself", () => {
    const wanted = stillWanted();
    player().nextTrack();
    player().addToQueue(song("c"));
    player().playMix([song("d")], true);
    expect(wanted()).toBe(true);
  });

  it.each([
    ["another list", () => player().replaceQueueAndPlay([song("x")], 0)],
    ["one song", () => player().playTrackNow(song("x"))],
    ["a song in the queue", () => player().setCurrentIndex(1)],
    ["clearing the queue", () => player().clearQueue()],
    ["another mix", () => void stillWanted()],
  ])("is dropped after you choose %s", (_, choose) => {
    const wanted = stillWanted();
    choose();
    expect(wanted()).toBe(false);
  });
});

describe("speaking a search", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("says nothing more once called off", () => {
    const boxes: { onresult?: (e: unknown) => void; onend?: () => void }[] = [];
    let aborted = false;
    class Recognizer {
      onresult?: (e: unknown) => void;
      onend?: () => void;
      abort = () => (aborted = true);
      start() {
        boxes.push(this);
      }
    }
    vi.stubGlobal("window", { isSecureContext: true, SpeechRecognition: Recognizer });
    const heard = vi.fn();
    const failed = vi.fn();
    const callOff = listen(heard, failed);
    callOff();
    boxes[0].onresult?.({ results: [[{ transcript: "too late" }]] });
    boxes[0].onend?.();
    expect([aborted, heard.mock.calls, failed.mock.calls]).toEqual([true, [], []]);
  });

  it("ignores a late answer from the phone's voice box too", () => {
    const window: { MonkeyAndroid: { voiceSearch: () => void }; monkeyHeard?: (text: string) => void } = {
      MonkeyAndroid: { voiceSearch: () => {} },
    };
    vi.stubGlobal("window", window);
    const heard = vi.fn();
    listen(heard, vi.fn())();
    expect(window.monkeyHeard).toBeUndefined();
  });
});
