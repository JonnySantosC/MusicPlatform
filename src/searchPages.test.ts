import { describe, expect, it } from "vitest";
import { followingPage } from "./searchPages";

describe("loading more search results", () => {
  it("asks YouTube for a longer list each time", () => {
    const second = followingPage("/api/search?q=luis%20miguel");
    expect(second).toBe("/api/search?q=luis+miguel&limit=40");
    expect(followingPage(second)).toBe("/api/search?q=luis+miguel&limit=60");
  });

  it("asks the Internet Archive for the next page", () => {
    expect(followingPage("/api/archive/search?q=jazz&lossless=1")).toBe("/api/archive/search?q=jazz&lossless=1&page=2");
  });
});
