// The second copy of this device's users and libraries (see src/deviceCopy.ts).
// Only the computer Monkey Music runs on may read or write it.
import fsp from "node:fs/promises";
import path from "node:path";

const MOST_BYTES = 12 * 1024 * 1024;

export function createDeviceSave(file = path.resolve(process.cwd(), ".device-save.json")) {
  let writing = Promise.resolve();

  async function read() {
    try {
      return JSON.parse(await fsp.readFile(file, "utf8"));
    } catch {
      return { items: {} };
    }
  }

  async function write(copy) {
    const items = copy?.items;
    if (!items || typeof items !== "object" || Array.isArray(items)) throw new Error("not a copy");
    if (!Object.values(items).every((v) => typeof v === "string")) throw new Error("not a copy");
    // One at a time, and whole or not at all.
    const next = writing.then(async () => {
      const handle = await fsp.open(`${file}.new`, "w", 0o600);
      try {
        await handle.writeFile(JSON.stringify({ items }));
        // On the disk before it takes the old one's place, in case the power goes.
        await handle.sync();
      } finally {
        await handle.close();
      }
      await fsp.rename(`${file}.new`, file);
    });
    writing = next.catch(() => {});
    await next;
  }

  return { read, write, MOST_BYTES };
}
