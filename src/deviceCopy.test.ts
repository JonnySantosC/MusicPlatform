import { describe, expect, it } from "vitest";
import { inCopy, restore, snapshot } from "./deviceCopy";
import { deviceName } from "./profiles";

function storage(start: Record<string, string> = {}): Storage {
  const data = { ...start };
  const own = {
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => {
      data[k] = v;
    },
    removeItem: (k: string) => {
      delete data[k];
    },
  };
  return new Proxy(own as unknown as Storage, {
    ownKeys: () => Reflect.ownKeys(data),
    getOwnPropertyDescriptor: (_, k) => Reflect.getOwnPropertyDescriptor(data, k),
  });
}

const saved = {
  "monkey-profiles": '{"current":"u1"}',
  "monkey-music-store-v10": "{}",
  "monkey-music-store-v10@u1": '{"compactMode":true}',
  "monkey-music-keys": '{"gemini":"secret"}',
  "monkey-music-keys@u1": '{"listenbrainz":"secret"}',
  "monkey-music-store-v10-unreadable-backup": "x",
  "other-app": "y",
};

describe("the second copy on the device", () => {
  it("holds the users and their libraries, and no keys", () => {
    const copy = JSON.parse(snapshot(storage(saved))!);
    expect(Object.keys(copy.items).sort()).toEqual(["monkey-music-store-v10", "monkey-music-store-v10@u1", "monkey-profiles"]);
    expect(inCopy("monkey-weekly")).toBe(true);
  });

  it("is not written while nothing of a user's is saved", () => {
    expect(snapshot(storage())).toBeNull();
    expect(snapshot(storage({ "monkey-alarm": "1" }))).toBeNull();
  });

  it("comes back into an emptied browser, and never over what is there", () => {
    const empty = storage();
    const copy = JSON.parse(snapshot(storage(saved))!);
    expect(restore(empty, copy)).toBe(true);
    expect(empty.getItem("monkey-music-store-v10@u1")).toBe('{"compactMode":true}');

    const used = storage({ "monkey-music-store-v10": "mine" });
    expect(restore(used, copy)).toBe(false);
    expect(used.getItem("monkey-music-store-v10")).toBe("mine");
  });

  it("keeps what fits when there is not room for all of it", () => {
    const small = storage();
    const put = small.setItem.bind(small);
    const full = new Proxy(small, {
      get: (target, key) =>
        key === "setItem"
          ? (k: string, v: string) => {
              if (k.startsWith("monkey-music-store")) throw new Error("full");
              put(k, v);
            }
          : Reflect.get(target, key),
    });
    expect(restore(full, JSON.parse(snapshot(storage(saved))!))).toBe(true);
    expect(full.getItem("monkey-profiles")).toBe('{"current":"u1"}');
    expect(full.getItem("monkey-music-store-v10")).toBeNull();
  });

  it("takes only Monkey Music's own text from a copy", () => {
    const empty = storage();
    expect(restore(empty, { items: { "other-app": "z", "monkey-music-keys": "k", "monkey-profiles": 5 } })).toBe(false);
    expect(restore(empty, null)).toBe(false);
  });

  it("names the device", () => {
    expect(deviceName("Mozilla/5.0 (Linux; Android 14; wv) Mobile Safari")).toBe("Android phone");
    expect(deviceName("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe("Windows computer");
    expect(deviceName("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)")).toBe("iPhone");
  });
});
