import { describe, expect, it } from "vitest";
import { COLOR_CHOICES, paletteAt, SCENES } from "./options";
import { BUILDERS } from "./scenes";

describe("the choices", () => {
  it("has a scene to build for every name on the list", () => {
    expect(SCENES).toHaveLength(10);
    expect(Object.keys(BUILDERS).sort()).toEqual(SCENES.map(([id]) => id).sort());
  });

  it("keeps each scene's own colours unless others are asked for", () => {
    expect(COLOR_CHOICES[0][0]).toBe("original");
    const cover: [[number, number, number], [number, number, number]] = [[1, 0, 0], [0, 1, 0]];
    expect(paletteAt("original", cover, 3)).toBeNull();
    expect(paletteAt("cover", cover, 0)![0][0]).toBeCloseTo(1, 5);
    expect(paletteAt("gold", cover, 0)).not.toEqual(paletteAt("blue", cover, 0));
    expect(paletteAt("rainbow", cover, 0)).not.toEqual(paletteAt("rainbow", cover, 10));
  });
});
