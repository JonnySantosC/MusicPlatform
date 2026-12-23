import { describe, expect, it } from "vitest";
import { greeting, isHomeCard } from "./homeCards";
import { sanitizePersisted } from "./store/sanitize";

const at = (hour: number) => new Date(2026, 0, 1, hour);

describe("greeting", () => {
  it("fits the time of day", () => {
    expect(greeting(at(5))).toBe("Good morning");
    expect(greeting(at(12))).toBe("Good afternoon");
    expect(greeting(at(18))).toBe("Good evening");
    expect(greeting(at(2))).toBe("Good evening");
  });

  it("uses a name the user chose, not the one a device starts with", () => {
    expect(greeting(at(9), "Sam")).toBe("Good morning, Sam");
    expect(greeting(at(9), "User 1")).toBe("Good morning");
    expect(greeting(at(9), "Userland")).toBe("Good morning, Userland");
  });
});

describe("Home boxes put away", () => {
  it("keeps only boxes that exist, once each", () => {
    expect(isHomeCard("blend")).toBe(true);
    expect(isHomeCard("nothing")).toBe(false);
    expect(sanitizePersisted({ hiddenCards: ["blend", "nothing", 3, "blend", "samples"] }).hiddenCards).toEqual(["blend", "samples"]);
  });
});
