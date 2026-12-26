import { describe, expect, it } from "vitest";
import { CONTENT_POLICY } from "./headers.mjs";

describe("what the pages may load", () => {
  it("takes pictures from the app and over https only", () => {
    const pictures = CONTENT_POLICY.split("; ").find((rule) => rule.startsWith("img-src"));
    expect(pictures).toBe("img-src 'self' data: blob: https:");
  });
});
