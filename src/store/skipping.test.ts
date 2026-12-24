import { beforeEach, describe, expect, it, vi } from "vitest";
import { usePlayerStore, type Track } from "./player";
import { onAudioWanted, publishAudioLevel, getAudioLevel, subscribeAudioLevel } from "../monkey-background/renderer/audioLevelBridge";

const song = (id: string): Track => ({ id, title: id, artist: "A", coverUrl: "", audioUrl: `/api/stream/${id}`, source: "youtube" });
const initial = usePlayerStore.getState();
const store = () => usePlayerStore.getState();
const queue = () => store().tracks.map((t) => t.id).join("");
const playing = () => store().tracks[store().currentIndex]?.id;
const load = (at: number, repeat: "off" | "all" | "one") => {
  store().replaceQueueAndPlay([song("a"), song("b"), song("c")], at);
  usePlayerStore.setState({ repeat, shuffle: false, progress: 0 });
};

beforeEach(() => usePlayerStore.setState(initial, true));

describe("Next and Previous", () => {
  it("moves on while one song repeats, and goes round from the last", () => {
    load(0, "one");
    store().nextTrack();
    expect(playing()).toBe("b");
    load(2, "one");
    store().nextTrack();
    expect([playing(), store().isPlaying]).toEqual(["a", true]);
  });

  it("does not go back past the first song unless the queue repeats", () => {
    load(0, "off");
    const before = store().restartEpoch;
    store().prevTrack();
    expect([playing(), store().restartEpoch]).toEqual(["a", before + 1]);
    for (const repeat of ["all", "one"] as const) {
      load(0, repeat);
      store().prevTrack();
      expect(playing()).toBe("c");
    }
  });

  it("starts the song again when everything before it is blocked", () => {
    load(1, "off");
    usePlayerStore.setState({ blockedSongs: { a: { title: "a", artist: "A", until: null } } });
    store().prevTrack();
    expect(playing()).toBe("b");
  });
});

describe("playing a song that is not in the queue", () => {
  it("goes in after the one that was on, which Previous goes back to", () => {
    load(1, "off");
    store().playTrackNow(song("z"));
    expect([queue(), playing()]).toEqual(["abzc", "z"]);
    store().prevTrack();
    expect(playing()).toBe("b");
  });

  it("is the whole queue when there was none", () => {
    store().playTrackNow(song("z"));
    expect([queue(), store().currentIndex]).toEqual(["z", 0]);
  });
});

describe("listening to the music", () => {
  it("says when something starts to draw, once, and fills the same levels", () => {
    const wake = vi.fn();
    const stopHearing = onAudioWanted(wake);
    const first = subscribeAudioLevel(() => {});
    const second = subscribeAudioLevel(() => {});
    expect(wake).toHaveBeenCalledTimes(1);
    const levels = getAudioLevel();
    publishAudioLevel(2, 0.5, -1, [0.25, 3]);
    expect(getAudioLevel()).toBe(levels);
    expect([levels.level, levels.bass, levels.onset, levels.spectrum[0], levels.spectrum[1]]).toEqual([1, 0.5, 0, 0.25, 1]);
    first();
    second();
    const third = subscribeAudioLevel(() => {});
    expect(wake).toHaveBeenCalledTimes(2);
    third();
    stopHearing();
  });
});
