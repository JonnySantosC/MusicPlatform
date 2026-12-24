import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { cutLockfile } from "../installer/lockfile.mjs";

const who = { name: "app", version: "1.0.0" };

describe("the installer's lockfile", () => {
  it("holds the server's libraries and all they need, at the tested versions", () => {
    const lock = JSON.parse(fs.readFileSync("package-lock.json", "utf8"));
    const libraries = ["music-metadata", "fast-xml-parser"];
    const { manifest, lockfile } = cutLockfile(lock, libraries, who);
    for (const library of libraries) {
      expect(manifest.dependencies[library]).toBe(lock.packages[`node_modules/${library}`].version);
    }
    const entries = Object.entries(lockfile.packages).filter(([path]) => path);
    expect(entries.length).toBeGreaterThan(libraries.length);
    for (const [path, entry] of entries) {
      expect(entry.integrity, path).toMatch(/^sha/);
      expect(entry.dev, path).toBeUndefined();
    }
    // Nothing of the web app comes along.
    expect(lockfile.packages["node_modules/react"]).toBeUndefined();
  });

  it("follows a second version kept inside a package", () => {
    const lock = {
      packages: {
        "node_modules/a": { version: "1.0.0", dependencies: { b: "^2" } },
        "node_modules/a/node_modules/b": { version: "2.0.0", dependencies: { c: "^1" } },
        "node_modules/b": { version: "1.0.0" },
        "node_modules/c": { version: "1.0.0", dev: true },
      },
    };
    const { lockfile } = cutLockfile(lock, ["a"], who);
    expect(Object.keys(lockfile.packages)).toEqual(["", "node_modules/a", "node_modules/a/node_modules/b", "node_modules/c"]);
    expect(lockfile.packages["node_modules/c"]).toEqual({ version: "1.0.0" });
  });

  it("stops rather than leave one out", () => {
    expect(() => cutLockfile({ packages: {} }, ["a"], who)).toThrow(/missing/);
  });
});
