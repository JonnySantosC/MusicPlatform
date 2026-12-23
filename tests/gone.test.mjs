import { describe, expect, it } from "vitest";
import { isGone } from "../server/backend.mjs";

describe("a video YouTube will not serve", () => {
  it("is told apart from trouble that trying again can fix", () => {
    expect(isGone("ERROR: [youtube] abc: Video unavailable")).toBe(true);
    expect(isGone("ERROR: Private video. Sign in if you've been granted access")).toBe(true);
    expect(isGone("Sign in to confirm your age")).toBe(true);
    expect(isGone("Download timed out after 60s")).toBe(false);
    expect(isGone("Sign in to confirm you're not a bot")).toBe(false);
    expect(isGone("Requested format is not available")).toBe(false);
    expect(isGone("Unable to download webpage: timed out")).toBe(false);
  });
});
