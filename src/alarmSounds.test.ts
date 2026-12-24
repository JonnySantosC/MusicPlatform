import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const engine = vi.hoisted(() => ({
  held: false,
  unlock: vi.fn(async () => {}),
  fadeIn: vi.fn(),
  duck: vi.fn(),
  heldBack: vi.fn(() => false),
}));
vi.mock("./audio/audioEngine", () => ({ audioEngine: engine }));
vi.mock("./utils/toast", () => ({ pushToast: vi.fn() }));
const flow = vi.hoisted(() => ({ playFlow: vi.fn(async () => true) }));
vi.mock("./flow", () => flow);

const kept = new Map<string, string>();
const pressed = new Map<string, () => void>();
const elements: { played: number; paused: number; reject?: (e: Error) => void }[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  kept.clear();
  pressed.clear();
  elements.length = 0;
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
      removeItem: (k: string) => void kept.delete(k),
    },
    setTimeout: (run: () => void, ms: number) => setTimeout(run, ms),
    clearTimeout: (id: number) => clearTimeout(id),
    setInterval: (run: () => void, ms: number) => setInterval(run, ms),
    clearInterval: (id: number) => clearInterval(id),
    addEventListener: (type: string, run: () => void) => void pressed.set(type, run),
    removeEventListener: (type: string) => void pressed.delete(type),
  });
  vi.stubGlobal("document", { addEventListener: () => {}, visibilityState: "visible" });
  vi.stubGlobal(
    "Audio",
    class {
      played = 0;
      paused = 0;
      loop = false;
      src = "";
      volume = 1;
      reject?: (e: Error) => void;
      constructor() {
        elements.push(this);
      }
      play() {
        this.played += 1;
        return new Promise<void>((_, reject) => (this.reject = reject));
      }
      pause() {
        this.paused += 1;
      }
    }
  );
  vi.resetModules();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const song = { id: "a", title: "a", artist: "b", duration: 200, coverUrl: "", audioUrl: "/api/stream/a", source: "youtube" as const };

describe("the alarm", () => {
  async function ringing(held: boolean) {
    engine.heldBack.mockReturnValue(held);
    const { restoreAlarm } = await import("./alarm");
    const { usePlayerStore } = await import("./store/player");
    usePlayerStore.setState({ tracks: [song], currentIndex: 0, isPlaying: false, volume: 0 });
    kept.set("monkey-alarm", String(Date.now() - 1000));
    restoreAlarm();
    await vi.advanceTimersByTimeAsync(4000);
    return usePlayerStore;
  }

  it("is forgotten once it is playing", async () => {
    const player = await ringing(false);
    expect(player.getState().isPlaying).toBe(true);
    expect(player.getState().volume).toBeGreaterThan(0);
    expect(kept.has("monkey-alarm")).toBe(false);
  });

  it("is kept, and starts on a press, when the browser holds the sound back", async () => {
    const player = await ringing(true);
    expect(kept.has("monkey-alarm")).toBe(true);
    player.setState({ isPlaying: false });
    pressed.get("click")!();
    expect(player.getState().isPlaying).toBe(true);
    expect(kept.has("monkey-alarm")).toBe(false);
    expect([pressed.has("click"), pressed.has("keydown")]).toEqual([false, false]);
  });
});

describe("background sounds", () => {
  it("keeps the one chosen last when an earlier one was cut off", async () => {
    const { playSound, useAmbient } = await import("./ambient");
    playSound("rain");
    const first = elements[0].reject!;
    playSound("white");
    first(new Error("AbortError"));
    await vi.advanceTimersByTimeAsync(0);
    expect(useAmbient.getState().sound).toBe("white");
  });

  it("do not stop with a sleep timer that was cancelled, but do with one that ran out", async () => {
    const { playSound, useAmbient } = await import("./ambient");
    const { usePlayerStore } = await import("./store/player");
    playSound("rain");
    usePlayerStore.getState().startSleepTimer(1);
    usePlayerStore.getState().clearSleepTimer();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(useAmbient.getState().sound).toBe("rain");
    usePlayerStore.getState().startSleepTimer(1);
    await vi.advanceTimersByTimeAsync(59_500);
    // The player clears its own timer at the end, a moment before the sounds' turn.
    usePlayerStore.getState().clearSleepTimer();
    await vi.advanceTimersByTimeAsync(1000);
    expect(useAmbient.getState().sound).toBeNull();
  });
});

describe("the DJ", () => {
  it("talks once however many times it is started", async () => {
    let finish: (() => void)[] = [];
    flow.playFlow.mockImplementation(() => new Promise<boolean>((done) => finish.push(() => done(true))));
    const spoken: string[] = [];
    (window as unknown as { MonkeyAndroid: unknown }).MonkeyAndroid = {
      speak: (text: string) => spoken.push(text),
      stopSpeaking: () => {},
    };
    const { startDj, stopDj } = await import("./dj");
    const { usePlayerStore } = await import("./store/player");
    usePlayerStore.setState({ tracks: [song], currentIndex: 0, isPlaying: true });
    const presses = [startDj(), startDj()];
    finish.forEach((done) => done());
    await Promise.all(presses);
    finish = [];
    expect(spoken).toHaveLength(1);
    // Switched off while the mix is being made: it stays off.
    const third = startDj();
    stopDj();
    finish.forEach((done) => done());
    await third;
    expect(spoken).toHaveLength(1);
  });
});
