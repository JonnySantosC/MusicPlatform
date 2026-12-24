import { describe, expect, it } from "vitest";
import { createMusicBrainz, pickRecording, summarise } from "../server/credits.mjs";
import { chunkLines, QuotaError, translateLines } from "../server/translate.mjs";
import { findConcerts } from "../server/concerts.mjs";

describe("song credits", () => {
  const recording = {
    id: "r1",
    title: "Song",
    "artist-credit": [{ name: "Band" }],
    "first-release-date": "1999-04-01",
    releases: [{ title: "Later Box", date: "2005" }, { title: "The Album", date: "1999-04-01" }],
    relations: [
      { type: "producer", artist: { name: "Pat" } },
      { type: "instrument", attributes: ["guitar"], artist: { name: "Gil" } },
      { type: "performance", work: { relations: [{ type: "composer", artist: { name: "Cam" } }, { type: "lyricist", artist: { name: "Lee" } }] } },
    ],
  };

  it("lists roles and the earliest album", () => {
    const info = summarise(recording);
    expect(info.album).toBe("The Album");
    expect(info.roles).toEqual([
      { role: "producer", names: ["Pat"] },
      { role: "guitar", names: ["Gil"] },
      { role: "composer", names: ["Cam"] },
      { role: "lyricist", names: ["Lee"] },
    ]);
  });

  it("prefers the original over live versions", () => {
    const versions = [
      { id: "live", score: 100, disambiguation: "live, 2005", releases: [1, 2, 3, 4] },
      { id: "single", score: 100, releases: [1] },
      { id: "album", score: 95, releases: [1, 2, 3] },
      { id: "other song", score: 40, releases: [1, 2, 3, 4, 5] },
    ];
    expect(pickRecording(versions, "Song").id).toBe("album");
    expect(pickRecording(versions, "Song (Live)").id).toBe("live");
  });

  it("tries again when MusicBrainz is busy", async () => {
    let calls = 0;
    const fetchImpl = async () => {
      calls += 1;
      if (calls < 3) return new Response("busy", { status: 503 });
      return Response.json({ recordings: [] });
    };
    expect(await createMusicBrainz({ gapMs: 5, fetchImpl })("A", "B")).toBeNull();
    expect(calls).toBe(3);
  });

  it("asks politely, one request at a time, and ignores weak matches", async () => {
    const calls = [];
    const fetchImpl = async (url, init) => {
      calls.push({ url: String(url), at: Date.now(), agent: init.headers["User-Agent"] });
      if (url.includes("?query=")) return Response.json({ recordings: [{ id: "r1", score: calls.length === 1 ? 100 : 40 }] });
      return Response.json(recording);
    };
    const credits = createMusicBrainz({ gapMs: 40, fetchImpl });
    expect((await credits('Ba"nd', "Song")).title).toBe("Song");
    expect(await credits("Band", "Other")).toBeNull();
    expect(decodeURIComponent(calls[0].url)).toContain('recording:"Song" AND artist:"Ba nd"');
    expect(calls[1].at - calls[0].at).toBeGreaterThanOrEqual(35);
    expect(calls[0].agent).toMatch(/MonkeyMusic/);
  });
});

describe("translation", () => {
  it("splits long lyrics into small requests", () => {
    const chunks = chunkLines(Array.from({ length: 10 }, () => "x".repeat(100)), 450);
    expect(chunks.map((c) => c.length)).toEqual([4, 4, 2]);
  });

  it("does not ask about a stretch of empty lines", async () => {
    let asked = 0;
    const count = async () => {
      asked += 1;
      return new Response(JSON.stringify({ responseStatus: 200, responseData: { translatedText: "x" } }));
    };
    // A line as long as a request may be, then nothing: the blanks are a request of their own.
    expect(await translateLines(["é".repeat(300), "", ""], "es", "en", count)).toEqual(["x", "", ""]);
    expect(asked).toBe(1);
  });

  it("keeps lines matched up and reports a used-up allowance", async () => {
    const ok = async (url) => {
      const text = new URL(url).searchParams.get("q");
      return Response.json({ responseStatus: 200, responseData: { translatedText: text.toUpperCase() } });
    };
    expect(await translateLines(["uno", "", "dos"], "es", "en", ok)).toEqual(["UNO", "", "DOS"]);
    const full = async () => Response.json({ responseStatus: 429, responseData: {} });
    await expect(translateLines(["uno"], "es", "en", full)).rejects.toBeInstanceOf(QuotaError);
  });
});

describe("concerts", () => {
  it("reads Ticketmaster events and drops unsafe links", async () => {
    const events = await findConcerts("Band", "abc123abc123", async (url) => {
      expect(url).toContain("keyword=Band");
      return Response.json({
        _embedded: {
          events: [
            { name: "Tour", url: "javascript:alert(1)", dates: { start: { localDate: "2027-05-01" } }, _embedded: { venues: [{ name: "Hall", city: { name: "Town" }, country: { countryCode: "US" } }] } },
          ],
        },
      });
    });
    expect(events).toEqual([{ name: "Tour", date: "2027-05-01", venue: "Hall", city: "Town, US", url: null }]);
  });
});
