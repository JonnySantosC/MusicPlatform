import { beforeEach, describe, expect, it } from "vitest";
import { usePlayerStore, type Track } from "./store/player";
import { arrange, songScores } from "./utils/list";

const song = (id: string): Track => ({ id, title: id, artist: "A", coverUrl: "", audioUrl: `/a/${id}` });
const store = () => usePlayerStore.getState();
const queue = () => store().tracks.map((t) => t.id).join("");
const fresh = usePlayerStore.getState();
beforeEach(() => usePlayerStore.setState(fresh, true));

describe("the queue you had before", () => {
  it("comes back with its song and place, and again the other way", () => {
    usePlayerStore.setState({ tracks: ["a", "b", "c"].map(song), currentIndex: 1, progress: 42 });
    store().replaceQueueAndPlay(["x", "y"].map(song), 0);
    store().restoreLastQueue();
    expect([queue(), store().currentIndex, store().progress, store().isPlaying]).toEqual(["abc", 1, 42, true]);
    store().restoreLastQueue();
    expect(queue()).toBe("xy");
    store().restoreLastQueue();
    expect(queue()).toBe("abc");
  });

  it("is not replaced by picking another song of the same list", () => {
    usePlayerStore.setState({ tracks: ["a", "b"].map(song), currentIndex: 0 });
    store().replaceQueueAndPlay(["x", "y"].map(song), 0);
    store().replaceQueueAndPlay(["x", "y"].map(song), 1);
    store().restoreLastQueue();
    expect(queue()).toBe("ab");
  });

  it("outlives emptying the queue, and there is none at the start", () => {
    store().restoreLastQueue();
    expect(queue()).toBe("");
    usePlayerStore.setState({ tracks: ["a"].map(song) });
    store().clearQueue();
    store().restoreLastQueue();
    expect(queue()).toBe("a");
  });
});

describe("sleeping after some songs", () => {
  it("counts from what was asked, and the other timers forget it", () => {
    store().sleepAfterTrack(3);
    expect([store().sleepAtTrackEnd, store().sleepSongsLeft]).toEqual([true, 3]);
    store().sleepAfterTrack();
    expect(store().sleepSongsLeft).toBe(1);
    store().startSleepTimer(10);
    expect([store().sleepAtTrackEnd, store().sleepSongsLeft]).toEqual([false, 0]);
    store().sleepAfterTrack(2);
    store().clearSleepTimer();
    expect(store().sleepSongsLeft).toBe(0);
  });
});

describe("sorting by what you play", () => {
  const songs = ["a", "b", "c", "d"].map(song);

  it("puts the most played first and leaves ties as they were", () => {
    const scores = songScores("plays", { c: { count: 5 }, b: { count: 1 } }, []);
    expect(arrange(songs, "", "plays", scores).map((t) => t.id)).toEqual(["c", "b", "a", "d"]);
  });

  it("puts the last heard first", () => {
    const scores = songScores("recent", {}, [{ id: "d", at: 900 }, { id: "a", at: 500 }, { id: "d", at: 100 }]);
    expect(arrange(songs, "", "recent", scores).map((t) => t.id)).toEqual(["d", "a", "b", "c"]);
    expect(songs.map((t) => t.id)).toEqual(["a", "b", "c", "d"]);
  });
});
