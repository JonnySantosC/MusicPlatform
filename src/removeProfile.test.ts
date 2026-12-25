import { afterEach, describe, expect, it, vi } from "vitest";

/** A browser's storage holding two users, with `current` signed in. */
function device(current: string) {
  const data: Record<string, string> = {
    "monkey-profiles": JSON.stringify({ current, list: [{ id: "main", name: "A" }, { id: "u1", name: "B" }] }),
    "monkey-music-store-v10": "library of A",
    "monkey-books": "books of A",
    "monkey-music-store-v10@u1": "library of B",
    "monkey-books@u1": "books of B",
    "monkey-music-keys": JSON.stringify({ gemini: "shared", listenbrainz: "A" }),
  };
  const storage = new Proxy(
    {
      getItem: (k: string) => data[k] ?? null,
      setItem: (k: string, v: string) => void (data[k] = v),
      removeItem: (k: string) => void delete data[k],
    } as unknown as Storage,
    { ownKeys: () => Reflect.ownKeys(data), getOwnPropertyDescriptor: (_, k) => Reflect.getOwnPropertyDescriptor(data, k) }
  );
  vi.stubGlobal("window", { localStorage: storage });
  vi.stubGlobal("localStorage", storage);
  return data;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("removing a user", () => {
  it("takes everything of theirs and nothing of anyone else's", async () => {
    const data = device("main");
    const { removeProfile, readRegistry } = await import("./profiles");
    removeProfile("u1");
    expect(readRegistry().list.map((p) => p.id)).toEqual(["main"]);
    expect(Object.keys(data).filter((k) => k.endsWith("@u1"))).toEqual([]);
    expect(data["monkey-music-store-v10"]).toBe("library of A");
  });

  it("can remove the first user, keeping what serves the whole device", async () => {
    const data = device("u1");
    const { removeProfile } = await import("./profiles");
    removeProfile("main");
    expect(data["monkey-music-store-v10"]).toBeUndefined();
    expect(data["monkey-books"]).toBeUndefined();
    expect(JSON.parse(data["monkey-music-keys"])).toEqual({ gemini: "shared" });
    expect(data["monkey-music-store-v10@u1"]).toBe("library of B");
  });

  it("does nothing for the one signed in or a stranger", async () => {
    const data = device("main");
    const before = JSON.stringify(data);
    const { removeProfile } = await import("./profiles");
    removeProfile("main");
    removeProfile("u9");
    expect(JSON.stringify(data)).toBe(before);
  });
});
