import { expect, test } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createDeviceSave } from "../server/device-save.mjs";

test("the copy of the users is saved whole and read back", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "aura-copy-"));
  const save = createDeviceSave(path.join(dir, "copy.json"));
  expect(await save.read()).toEqual({ items: {} });
  await save.write({ items: { "aura-profiles": "{}" }, extra: 1 });
  expect(await save.read()).toEqual({ items: { "aura-profiles": "{}" } });
  for (const bad of [null, {}, { items: [] }, { items: { a: 1 } }]) await expect(save.write(bad)).rejects.toThrow();
  expect(await save.read()).toEqual({ items: { "aura-profiles": "{}" } });
  await fs.rm(dir, { recursive: true });
});
