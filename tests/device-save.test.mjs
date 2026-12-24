import { expect, test } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createDeviceSave } from "../server/device-save.mjs";

test("the copy of the users is saved whole and read back", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "monkey-copy-"));
  const save = createDeviceSave(path.join(dir, "copy.json"));
  expect(await save.read()).toEqual({ items: {} });
  await save.write({ items: { "monkey-profiles": "{}" }, extra: 1 });
  expect(await save.read()).toEqual({ items: { "monkey-profiles": "{}" } });
  for (const bad of [null, {}, { items: [] }, { items: { a: 1 } }]) await expect(save.write(bad)).rejects.toThrow();
  expect(await save.read()).toEqual({ items: { "monkey-profiles": "{}" } });
  await fs.rm(dir, { recursive: true });
});
