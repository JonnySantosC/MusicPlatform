// Lyrics already found are kept on this device, so downloaded songs still have
// their words with no signal, and are not fetched twice over mobile data.
import crypto from "node:crypto";
import fsp from "node:fs/promises";
import path from "node:path";

const MONTH = 30 * 24 * 60 * 60 * 1000;

export function createSavedLyrics(dir, { max = 3000, now = Date.now } = {}) {
  let writes = 0;
  const file = (key) => path.join(dir, `${crypto.createHash("sha1").update(key.toLowerCase()).digest("hex")}.json`);

  async function read(key) {
    try {
      const saved = JSON.parse(await fsp.readFile(file(key), "utf8"));
      return saved?.data ? saved : null;
    } catch {
      return null;
    }
  }

  async function prune() {
    const names = await fsp.readdir(dir);
    if (names.length <= max) return;
    const files = await Promise.all(
      names.map(async (name) => ({ name, at: (await fsp.stat(path.join(dir, name))).mtimeMs }))
    );
    files.sort((a, b) => a.at - b.at);
    await Promise.all(files.slice(0, files.length - max).map((f) => fsp.rm(path.join(dir, f.name), { force: true })));
  }

  async function write(key, data) {
    try {
      await fsp.mkdir(dir, { recursive: true });
      await fsp.writeFile(file(key), JSON.stringify({ at: now(), data }));
      if (writes++ % 50 === 0) await prune();
    } catch {
      // no room: the lyrics are still shown, just not kept
    }
  }

  /**
   * The answer for `key`. A saved one that is `good` is used straight away; any
   * saved one is used when `load` cannot reach the service. `loose` finds the
   * song again when its length is not known.
   */
  async function keep({ key, loose = key, good, worthKeeping }, load) {
    const saved = await read(key);
    if (saved && good(saved.data) && now() - saved.at < MONTH) return saved.data;
    try {
      const found = await load();
      if (!worthKeeping(found)) return saved?.data ?? found;
      await write(key, found);
      if (loose !== key) await write(loose, found);
      return found;
    } catch (err) {
      const old = saved ?? (await read(loose));
      if (old) return old.data;
      throw err;
    }
  }

  return { keep };
}
