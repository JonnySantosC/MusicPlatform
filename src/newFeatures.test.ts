import { beforeEach, describe, expect, it } from "vitest";
import { usePlayerStore, type Track } from "./store/player";
import { keepsPitch, rateOf } from "./speed";
import { queueLength, spanText } from "./queueLength";
import { aboutAMonthAgo } from "./store/library";
import { sanitizePersisted } from "./store/sanitize";

const song = (id: string, source = "youtube", artist = "Band"): Track =>
  ({ id, title: id, artist, duration: 200, coverUrl: "", audioUrl: `/api/stream/${id}`, source }) as Track;

describe("slowed and sped up", () => {
  beforeEach(() => usePlayerStore.setState({ tracks: [song("a")], currentIndex: 0, playbackRate: 1, reverbMix: 0.14, pitchFollows: false, showSpeeds: {} }));
  const state = () => usePlayerStore.getState();

  it("moves speed and pitch together, and back", () => {
    state().setVibe("slowed");
    expect([rateOf(state()), state().reverbMix, keepsPitch(state())]).toEqual([0.85, 0.45, false]);
    state().setVibe("sped");
    expect([rateOf(state()), keepsPitch(state())]).toEqual([1.2, false]);
    state().setVibe(null);
    expect([rateOf(state()), state().reverbMix, keepsPitch(state())]).toEqual([1, 0.14, true]);
  });

  it("keeps the voice as it is at a speed chosen by itself, and on podcasts", () => {
    state().setVibe("slowed");
    state().setPlaybackRate(1.25);
    expect(keepsPitch(state())).toBe(true);
    state().setVibe("slowed");
    usePlayerStore.setState({ tracks: [song("p", "podcast", "Show")] });
    expect([rateOf(state()), keepsPitch(state())]).toEqual([1, true]);
  });

  it("is kept after a restart", () => {
    expect(sanitizePersisted({ pitchFollows: true }).pitchFollows).toBe(true);
  });
});

describe("time left in the queue", () => {
  it("adds up what is left, and says how many lengths are unknown", () => {
    expect(queueLength([{ duration: 200 }, { duration: 100 }, { duration: 0 }], 50)).toEqual({ seconds: 250, unknown: 1 });
    expect(queueLength([{ duration: 200 }], 500)).toEqual({ seconds: 0, unknown: 0 });
  });

  it("reads as minutes, then hours", () => {
    expect(spanText(20)).toBe("1 min");
    expect(spanText(48 * 60)).toBe("48 min");
    expect(spanText(125 * 60)).toBe("2 h 5 min");
  });
});

describe("a month ago", () => {
  it("lists what was played then, the most played first", () => {
    const now = Date.UTC(2026, 5, 30);
    const ago = (days: number, id: string) => ({ id, at: now - days * 86_400_000 });
    const history = [ago(1, "new"), ago(25, "once"), ago(30, "twice"), ago(40, "twice"), ago(90, "old")];
    expect(aboutAMonthAgo(history, now)).toEqual(["twice", "once"]);
  });
});
