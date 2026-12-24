import http from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { albumOfSong, albumsFrom, chartFrom, createDiscover, parseFeed, seconds } from "../server/discover.mjs";
import { isPublicAddress, readText, safeFetch } from "../server/safe-fetch.mjs";

describe("the outside-address guard", () => {
  it("refuses this computer and the home network", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "192.168.1.1", "172.20.0.1", "169.254.1.1", "100.100.0.1", "0.0.0.0", "224.0.0.1", "::1", "fd00::1", "fe80::1", "::ffff:192.168.0.1", "nonsense"]) {
      expect(isPublicAddress(ip), ip).toBe(false);
    }
    for (const ip of ["8.8.8.8", "172.32.0.1", "192.169.0.1", "100.128.0.1", "2606:4700::1111"]) {
      expect(isPublicAddress(ip), ip).toBe(true);
    }
  });

  it("checks every redirect", async () => {
    const lookup = async (host) => [{ address: host === "good.example" ? "93.184.216.34" : "192.168.0.10" }];
    const fetchImpl = async (url) =>
      String(url).includes("good")
        ? new Response(null, { status: 302, headers: { location: "http://router.example/admin" } })
        : new Response("secret");
    await expect(safeFetch("http://good.example/feed", { fetchImpl, lookup })).rejects.toThrow("Blocked");
    await expect(safeFetch("file:///etc/passwd", { fetchImpl, lookup })).rejects.toThrow("Unsupported");
    await expect(safeFetch("http://[::1]:4173/", { fetchImpl, lookup })).rejects.toThrow("Blocked");
  });
});

const FEED = `<?xml version="1.0"?><rss xmlns:itunes="x" version="2.0"><channel><title>Show</title>
<description><![CDATA[<p>About <b>things</b></p>]]></description>
<item><title>Old</title><guid isPermaLink="false">g1</guid><pubDate>Mon, 01 Jan 2024 10:00:00 GMT</pubDate>
<itunes:duration>1:02:03</itunes:duration><enclosure url="https://cdn.example/1.mp3" type="audio/mpeg"/></item>
<item><title>New &amp; better</title><guid>g2</guid><pubDate>Tue, 02 Jan 2024 10:00:00 GMT</pubDate>
<itunes:duration>90</itunes:duration><enclosure url="https://cdn.example/2.mp3"/></item>
<item><title>No audio</title></item></channel></rss>`;

describe("reading feeds and Apple's answers", () => {
  it("lists playable episodes, newest first", () => {
    const show = parseFeed(FEED);
    expect(show).toMatchObject({ title: "Show", description: "About things" });
    expect(show.episodes.map((e) => [e.title, e.guid, e.duration])).toEqual([["New & better", "g2", 90], ["Old", "g1", 3723]]);
    expect(() => parseFeed("<html></html>")).toThrow();
    expect(seconds("bad")).toBe(0);
  });

  it("reads charts and drops repeated album editions", () => {
    const chart = chartFrom({ feed: { entry: { "im:name": { label: "S" }, "im:artist": { label: "A" }, "im:image": [{ label: "https://x/55x55bb.png" }] } } });
    expect(chart).toEqual([{ title: "S", artist: "A", artwork: "https://x/600x600bb.png", album: null }]);
    const a = (id, name, date) => ({ wrapperType: "collection", collectionId: id, collectionName: name, artistName: "Band", releaseDate: date });
    expect(albumsFrom([a(1, "One", "2020"), a(2, "one", "2021"), a(3, "Two", "2022")], "band").map((x) => x.id)).toEqual(["3", "2"]);
  });
});

describe("podcast and radio streaming", () => {
  let server;
  let base;
  const asked = [];

  beforeAll(async () => {
    const fetchImpl = async (url) => {
      url = String(url);
      if (url.includes("/lookup")) return Response.json({ results: [{ feedUrl: "https://feeds.example/x", artistName: "Host" }] });
      return Response.json([{ stationuuid: "s1", name: " Jazz ", url_resolved: "https://radio.example/live", hls: 0 }, { stationuuid: "s2", url_resolved: "x", hls: 1 }]);
    };
    const external = async (address, init) => {
      asked.push([String(address), init.headers.Range]);
      if (String(address).includes("feeds")) return new Response(FEED);
      return new Response("audio-bytes", { status: 206, headers: { "content-type": "audio/mpeg", "content-range": "bytes 0-10/11" } });
    };
    const discover = createDiscover({ fetchImpl, external });
    server = http.createServer(async (req, res) => {
      const url = new URL(req.url, "http://x");
      if (url.pathname === "/stations") return res.end(JSON.stringify(await discover.stations({ tag: "jazz" })));
      const address = await discover.episodeAddress("42", url.searchParams.get("guid"));
      if (!address) return res.writeHead(404).end();
      return discover.pipe(address, req, res);
    });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  afterAll(() => server.close());

  it("offers stations a browser can play", async () => {
    const list = await (await fetch(`${base}/stations`)).json();
    expect(list).toEqual([expect.objectContaining({ id: "s1", name: "Jazz" })]);
  });

  it("streams an episode from its feed, passing seeking through", async () => {
    const res = await fetch(`${base}/play?guid=g1`, { headers: { Range: "bytes=0-10" } });
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe("bytes 0-10/11");
    expect(await res.text()).toBe("audio-bytes");
    expect(asked.at(-1)).toEqual(["https://cdn.example/1.mp3", "bytes=0-10"]);
    expect((await fetch(`${base}/play?guid=other`)).status).toBe(404);
  });
});

describe("a feed that unpacks into something enormous", () => {
  const stream = (chunks, pulled) =>
    new Response(
      new ReadableStream({
        pull(controller) {
          if (pulled.count >= chunks) return controller.close();
          pulled.count += 1;
          controller.enqueue(new Uint8Array(1000).fill(97));
        },
      })
    );

  it("is given up on while it is still arriving", async () => {
    const pulled = { count: 0 };
    await expect(readText(stream(100_000, pulled), 10_000)).rejects.toThrow("too large");
    expect(pulled.count).toBeLessThan(20);
  });

  it("is read whole when it fits", async () => {
    await expect(readText(stream(3, { count: 0 }), 10_000)).resolves.toBe("a".repeat(3000));
  });
});

describe("a station that stops sending", () => {
  it("breaks the stream instead of leaving it hanging", async () => {
    const external = async () =>
      new Response(new ReadableStream({ start: (c) => c.enqueue(new TextEncoder().encode("first")) }), {
        headers: { "content-type": "audio/mpeg", "content-length": "1000" },
      });
    const discover = createDiscover({ external, stallMs: 100 });
    const server = http.createServer((req, res) => discover.pipe("https://radio.example/live", req, res));
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    try {
      const res = await fetch(`http://127.0.0.1:${server.address().port}/`);
      await expect(res.text()).rejects.toThrow();
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });
});

describe("a listener who leaves while the station is thinking", () => {
  it("lets the stream go instead of holding it for ever", async () => {
    let give;
    // A station that hands over one more piece even after being told to stop.
    const external = async () =>
      new Response(new ReadableStream({ start: (c) => (give = () => c.enqueue(new Uint8Array(256 * 1024))) }), {
        headers: { "content-type": "audio/mpeg" },
      });
    const discover = createDiscover({ external, stallMs: 60_000 });
    let finished = false;
    let closed;
    const gone = new Promise((r) => (closed = r));
    const server = http.createServer((req, res) => {
      res.on("close", closed);
      void discover.pipe("https://radio.example/live", req, res).then(() => (finished = true));
    });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    try {
      const leaving = new AbortController();
      const asked = fetch(`http://127.0.0.1:${server.address().port}/`, { signal: leaving.signal }).catch(() => {});
      await expect.poll(() => Boolean(give)).toBe(true);
      leaving.abort();
      await gone;
      give();
      await expect.poll(() => finished, { timeout: 2000 }).toBe(true);
      await asked;
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });
});

describe("episodes without a date", () => {
  it("are listed after the dated ones", () => {
    const item = (title, date) =>
      `<item><title>${title}</title>${date ? `<pubDate>${date}</pubDate>` : ""}<enclosure url="https://cdn.example/${title}.mp3"/></item>`;
    const show = parseFeed(`<rss><channel><title>S</title>${item("none")}${item("new", "Tue, 02 Jan 2024 00:00:00 GMT")}${item("old", "Mon, 01 Jan 2024 00:00:00 GMT")}</channel></rss>`);
    expect(show.episodes.map((e) => e.title)).toEqual(["new", "old", "none"]);
  });
});

describe("finding a song's album", () => {
  const hit = (collectionId, trackName, artistName, collectionName, extra = {}) => ({ kind: "song", collectionId, trackName, artistName, collectionName, ...extra });
  const results = [
    hit(1, "Halo", "Beyoncé", "Now That's Hits", { collectionArtistName: "Various Artists" }),
    hit(2, "Halo", "Beyoncé", "Halo - Single"),
    hit(3, "Halo (Remastered)", "Beyoncé", "I Am... Sasha Fierce"),
    hit(4, "Halo", "Somebody Else", "Covers"),
    hit(5, "Halos", "Beyoncé", "Another"),
  ];

  it("prefers the artist's album over a single or a collection, ignoring accents and brackets", () => {
    expect(albumOfSong(results, "halo", "Beyonce")).toBe("3");
  });

  it("says nothing rather than guess", () => {
    expect(albumOfSong(results, "Halo", "Abba")).toBeNull();
    expect(albumOfSong(results, "Hal", "Beyonce")).toBeNull();
    expect(albumOfSong(results, "Halo", "")).toBeNull();
    expect(albumOfSong([hit(6, "Halo", "", "x")], "Halo", "Beyonce")).toBeNull();
  });
});
