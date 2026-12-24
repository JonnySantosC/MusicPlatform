// With cookies blocked (Safari's "Block All Cookies", among others) even reading
// window.localStorage throws, and nothing would start. A stand-in held in memory
// lets Monkey Music run; it is gone when the page closes.
//
// This runs before anything else, so it must not import anything.

class MemoryStorage implements Storage {
  readonly #held = new Map<string, string>();
  get length() {
    return this.#held.size;
  }
  key(index: number) {
    return [...this.#held.keys()][index] ?? null;
  }
  getItem(key: string) {
    return this.#held.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.#held.set(key, String(value));
  }
  removeItem(key: string) {
    this.#held.delete(key);
  }
  clear() {
    this.#held.clear();
  }
}

/** Puts the stand-in wherever the real storage refuses. Says whether it had to. */
export function guardStorage(scope: object): boolean {
  let blocked = false;
  for (const name of ["localStorage", "sessionStorage"] as const) {
    try {
      (scope as Window)[name].getItem("");
    } catch {
      Object.defineProperty(scope, name, { configurable: true, value: new MemoryStorage() });
      blocked = true;
    }
  }
  return blocked;
}

/** True when this browser will not keep anything. */
export const storageBlocked = typeof window !== "undefined" && guardStorage(window);
