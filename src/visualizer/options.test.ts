import { describe, expect, it } from "vitest";
import { paletteAt, sceneFor, SCENES } from "./options";
import { toHsl, type Color } from "./colors";

const cover: [Color, Color] = [[0.9, 0.2, 0.2], [0.2, 0.9, 0.2]];

describe("visualizer choices", () => {
  it("keeps a chosen scene, and gives each song its own on Auto", () => {
    expect(sceneFor("rings", "abc")).toBe("rings");
    expect(sceneFor("auto", "vid00000001")).toBe(sceneFor("auto", "vid00000001"));
    const used = new Set(Array.from({ length: 40 }, (_, i) => sceneFor("auto", `song-${i}`)));
    expect(used.size).toBe(SCENES.length);
  });

  it("stays near the cover's colour, or uses the chosen one", () => {
    expect(Math.abs(toHsl(paletteAt("cover", cover, 100)[0])[0] - 0) % 346).toBeLessThanOrEqual(14);
    const [blue] = paletteAt("blue", cover, 0);
    expect(blue[2]).toBeGreaterThan(blue[0]);
    const [gold] = paletteAt("gold", cover, 0);
    expect(gold[0]).toBeGreaterThan(gold[2]);
    expect(toHsl(paletteAt("rainbow", cover, 20)[0])[0]).toBeCloseTo(180);
  });
});
