import { describe, expect, it } from "vitest";
import { merge, same } from "./merge";

describe("combining two windows' changes", () => {
  it("keeps what each one added and removed", () => {
    expect(merge(["a", "b"], ["a", "b", "mine"], ["b", "theirs"])).toEqual(["b", "mine", "theirs"]);
  });

  it("combines songs added to the same playlist", () => {
    const list = (...ids: string[]) => [{ id: "p", name: "Mix", tracks: ids.map((id) => ({ id })) }];
    expect(merge(list("a"), list("a", "b"), list("a", "c"))).toEqual(list("a", "b", "c"));
  });

  it("adds up listens counted in both", () => {
    const plays = (at: number[]) => at.map((t) => ({ id: "s", at: t }));
    expect(merge(plays([1]), plays([3, 1]), plays([2, 1]))).toEqual(plays([3, 2, 1]));
  });

  it("keeps the value shown here when both changed it, and leaves number lists whole", () => {
    expect(merge("flat", "rock", "vocal")).toBe("rock");
    expect(merge([0, 0], [1, 0], [0, 2])).toEqual([1, 0]);
  });

  it("ignores key order", () => {
    expect(same({ a: 1, b: undefined, c: 2 }, { c: 2, a: 1 })).toBe(true);
  });
});
