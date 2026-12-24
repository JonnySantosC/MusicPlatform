import http from "node:http";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createMonkeyApiMiddleware } from "../server/backend.mjs";
import { localQuality, pickArchiveFile } from "../server/quality.mjs";

const files = [
  { name: "show.mp3", format: "VBR MP3" },
  { name: "cd/show.flac", format: "Flac" },
  { name: "hi/show 01.flac", format: "24bit Flac" },
  { name: "notes.txt", format: "Text" },
];

describe("choosing the best file", () => {
  it("takes 24-bit FLAC when asked for lossless", () => {
    expect(pickArchiveFile(files, true).name).toBe("hi/show 01.flac");
    expect(pickArchiveFile(files, false).name).toBe("show.mp3");
    expect(pickArchiveFile([files[0]], true)).toBeNull();
  });

  it("labels lossless local files only", () => {
    expect(localQuality({ lossless: true, codec: "FLAC", bitsPerSample: 24, sampleRate: 96000 })).toBe("FLAC 24/96");
    expect(localQuality({ lossless: true, codec: "PCM", bitsPerSample: 16, sampleRate: 44100 })).toBe("WAV 16/44.1");
    expect(localQuality({ lossless: false, codec: "MPEG 1 Layer 3" })).toBeUndefined();
  });
});

describe("lossless archive search", () => {
  let server;
  let base;
  const asked = [];

  beforeAll(async () => {
    const real = globalThis.fetch;
    vi.stubGlobal("fetch", async (input, init) => {
      const url = String(input);
      if (!url.startsWith("https://archive.org/")) return real(input, init);
      asked.push(url);
      return Response.json(
        url.includes("advancedsearch")
          ? { response: { docs: [{ identifier: "gig1", title: "A Gig", creator: ["Band"] }] } }
          : { files }
      );
    });
    const api = createMonkeyApiMiddleware();
    server = http.createServer((req, res) => api(req, res));
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  afterAll(() => {
    server.close();
    vi.unstubAllGlobals();
  });

  it("asks for FLAC items and links the 24-bit file", async () => {
    const data = await (await fetch(`${base}/api/archive/search?q=jazz&lossless=1`)).json();
    expect(decodeURIComponent(asked[0])).toContain("AND format:(Flac)");
    expect(data.results[0]).toMatchObject({
      audioUrl: "https://archive.org/download/gig1/hi/show%2001.flac",
      quality: "FLAC 24-bit",
      artist: "Band",
    });
  });
});
