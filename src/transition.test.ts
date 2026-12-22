import { afterEach, describe, expect, it, vi } from "vitest";
import { crossfade, settle } from "./transition";

let skip = vi.fn();

/** A browser that, like the real one, makes the change some time after being asked. */
function browser(ready: Promise<void> = Promise.resolve()) {
  const waiting: (() => void)[] = [];
  skip = vi.fn();
  vi.stubGlobal("window", { matchMedia: () => ({ matches: false }), addEventListener: () => {}, removeEventListener: () => {} });
  vi.stubGlobal("document", {
    visibilityState: "visible",
    startViewTransition: (update: () => void) => {
      waiting.push(update);
      return { ready, finished: Promise.resolve(), skipTransition: skip };
    },
  });
  return () => waiting.splice(0).forEach((update) => update());
}

afterEach(() => vi.unstubAllGlobals());

describe("crossfade", () => {
  it("changes the screen once, when the browser is ready", () => {
    const frame = browser();
    const update = vi.fn();
    crossfade(update);
    expect(update).not.toHaveBeenCalled();
    frame();
    frame();
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("can be made to happen at once, and is not repeated", () => {
    const frame = browser();
    const update = vi.fn();
    crossfade(update);
    settle();
    expect(update).toHaveBeenCalledTimes(1);
    frame();
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("keeps changes in order when they come faster than frames", () => {
    const frame = browser();
    const done: string[] = [];
    crossfade(() => done.push("open"));
    crossfade(() => done.push("close"));
    expect(done).toEqual(["open"]);
    frame();
    expect(done).toEqual(["open", "close"]);
  });

  it("gives up on a fade that does not start", () => {
    vi.useFakeTimers();
    browser(new Promise(() => {}));
    const update = vi.fn();
    crossfade(update);
    vi.advanceTimersByTime(700);
    expect(skip).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("changes straight away where there is no cross-fade", () => {
    const update = vi.fn();
    crossfade(update);
    expect(update).toHaveBeenCalledTimes(1);
  });
});
