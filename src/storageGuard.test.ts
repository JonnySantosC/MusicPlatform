import { describe, expect, it } from "vitest";
import { guardStorage } from "./storageGuard";

const refusing = () => {
  const scope = {};
  for (const name of ["localStorage", "sessionStorage"]) {
    Object.defineProperty(scope, name, {
      configurable: true,
      get() {
        throw new Error("The operation is insecure.");
      },
    });
  }
  return scope as Window;
};

describe("a browser that blocks storage", () => {
  it("gets a stand-in that works like storage", () => {
    const scope = refusing();
    expect(guardStorage(scope)).toBe(true);
    scope.localStorage.setItem("a", "1");
    expect([scope.localStorage.getItem("a"), scope.localStorage.length, scope.localStorage.key(0)]).toEqual(["1", 1, "a"]);
    scope.localStorage.removeItem("a");
    expect(scope.localStorage.getItem("a")).toBeNull();
    expect(scope.sessionStorage.getItem("a")).toBeNull();
  });

  it("is left alone when its storage works", () => {
    const held = { getItem: () => null };
    const scope = { localStorage: held, sessionStorage: held };
    expect(guardStorage(scope)).toBe(false);
    expect(scope.localStorage).toBe(held);
  });
});
