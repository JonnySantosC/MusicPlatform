import { describe, expect, it } from "vitest";
import { isCover, MAX_COVER, middleSquare } from "./cover";

describe("playlist pictures", () => {
  it("takes the middle square", () => {
    expect(middleSquare(400, 300)).toEqual({ x: 50, y: 0, side: 300 });
    expect(middleSquare(300, 500)).toEqual({ x: 0, y: 100, side: 300 });
  });

  it("accepts only small pictures held as data", () => {
    expect(isCover("data:image/jpeg;base64,abcd")).toBe(true);
    expect(isCover("data:image/svg+xml;base64,abcd")).toBe(false);
    expect(isCover("javascript:alert(1)")).toBe(false);
    expect(isCover(`data:image/png;base64,${"a".repeat(MAX_COVER)}`)).toBe(false);
    expect(isCover(5)).toBe(false);
  });
});
