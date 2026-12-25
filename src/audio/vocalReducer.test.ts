import { describe, expect, it } from "vitest";
import { startMonoWatch, watchMono } from "./vocalReducer";

const listen = (checks: [number, number][]) =>
  checks.reduce((watch, [sides, middle]) => watchMono(watch, sides, middle), startMonoWatch());

describe("spotting a mono recording", () => {
  it("decides after a few checks with identical sides", () => {
    expect(listen(Array(8).fill([0, 0.2])).mono).toBe(true);
  });

  it("stays decided through a silence, until the sides differ", () => {
    const decided = Array<[number, number]>(8).fill([0, 0.2]);
    expect(listen([...decided, [0, 0.001]]).mono).toBe(true);
    expect(listen([...decided, [0.05, 0.2]]).mono).toBe(false);
  });

  it("is not fooled by silence or a stereo song", () => {
    expect(listen(Array(20).fill([0, 0.001])).mono).toBe(false);
    expect(listen([...Array(7).fill([0, 0.2]), [0.05, 0.2], [0, 0.2]]).mono).toBe(false);
  });
});
