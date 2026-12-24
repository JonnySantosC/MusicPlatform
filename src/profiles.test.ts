import { describe, expect, it } from "vitest";
import { cleanRegistry, MAIN, scoped } from "./profiles";

describe("users on one device", () => {
  it("starts with one, who owns what was already saved", () => {
    const registry = cleanRegistry(null);
    expect(registry.current).toBe(MAIN);
    expect(registry.list).toHaveLength(1);
    expect(scoped("monkey-music-resume", MAIN)).toBe("monkey-music-resume");
    expect(scoped("monkey-music-resume", "u1")).toBe("monkey-music-resume@u1");
  });

  it("ignores damaged entries and a current user who is gone", () => {
    const registry = cleanRegistry({
      current: "nobody",
      list: [{ id: "u1", name: "  Sam  ", color: "red" }, { id: "../x", name: "Bad" }, { id: "u1", name: "Twice" }, null],
    });
    expect(registry.list.map((p) => p.name)).toEqual(["Sam"]);
    expect(registry.current).toBe("u1");
  });
});
