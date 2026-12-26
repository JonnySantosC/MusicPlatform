// Charts, albums and new releases (Apple's free iTunes service), internet
// radio (Radio Browser) and podcasts (their own RSS feeds). No keys needed.
import { XMLParser } from "fast-xml-parser";
import { createTtlCache } from "./limit.mjs";
import fs from "node:fs";
import fsp from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { readText, safeFetch } from "./safe-fetch.mjs";
import { fileChapters, listedChapters, textLines, writtenChapters } from "./chapters.mjs";

const ITUNES = "https://itunes.apple.com";
const RADIO = ["https://de1.api.radio-browser.info", "https://de2.api.radio-browser.info"];
const HEADERS = { "User-Agent": "MonkeyMusic/1.0" };
const DAY = 24 * 60 * 60 * 1000;

const artwork = (url) => String(url || "").replace(/\/\d+x\d+bb/, "/600x600bb");
const year = (date) => (date ? String(date).slice(0, 4) : null);

/** A name as two places would both write it: no accents, brackets or marks. */
const sameName = (text) =>
  String(text ?? "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** The album a song is on, preferring the artist's own over singles and collections. */
export function albumOfSong(results, title, artist) {
  const wanted = sameName(title);
  const by = sameName(artist);
  if (!wanted || !by) return null;
  const whole = (all, part) => Boolean(part) && ` ${all} `.includes(` ${part} `);
  const rank = (r) =>
    (r.collectionArtistName === "Various Artists" ? 2 : 0) + (/ - (single|ep)$/i.test(r.collectionName ?? "") ? 1 : 0);
  const found = results
    .filter((r) => r.kind === "song" && r.collectionId && sameName(r.trackName) === wanted)
    .filter((r) => whole(sameName(r.artistName), by) || whole(by, sameName(r.artistName)))
    .sort((a, b) => rank(a) - rank(b));
  return found.length ? String(found[0].collectionId) : null;
}

export function albumsFrom(results, artist) {
  const seen = new Set();
  return results
    .filter((a) => a.wrapperType === "collection" && a.collectionId)
    .filter((a) => !artist || String(a.artistName).toLowerCase().includes(artist.toLowerCase()))
    .sort((a, b) => String(b.releaseDate).localeCompare(String(a.releaseDate)))
    .filter((a) => {
      // Clean and explicit editions are listed separately.
      const key = String(a.collectionName).toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((a) => ({
      id: String(a.collectionId),
      title: a.collectionName,
      artist: a.artistName,
      artwork: artwork(a.artworkUrl100),
      year: year(a.releaseDate),
      releaseDate: a.releaseDate ?? null,
      songs: a.trackCount ?? 0,
    }));
}

export function chartFrom(feed) {
  const entries = [].concat(feed?.feed?.entry ?? []);
  return entries.map((e) => ({
    title: e["im:name"]?.label ?? "Unknown",
    artist: e["im:artist"]?.label ?? "Unknown Artist",
    artwork: artwork(e["im:image"]?.at(-1)?.label),
    album: e["im:collection"]?.["im:name"]?.label ?? null,
  }));
}

/** "1:02:03", "62:03" or "3723" become seconds. */
export function seconds(value) {
  const parts = String(value ?? "").trim().split(":").map(Number);
  if (!parts.length || parts.some((n) => !Number.isFinite(n))) return 0;
  return parts.reduce((total, part) => total * 60 + part, 0);
}

const plain = (value, max) =>
  String(value?.["#text"] ?? value ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@", processEntities: true });

/** An episode's name among the downloads: the same as the app gives it (src/discover.ts). */
export function episodeId(show, guid) {
  let h = 2166136261;
  for (let i = 0; i < guid.length; i++) h = Math.imul(h ^ guid.charCodeAt(i), 16777619);
  return `pod-${show}-${(h >>> 0).toString(36)}`;
}

/** The ending an episode's file is kept under, from its address. */
export function episodeExtension(address) {
  const found = /\.(mp3|m4a|mp4|opus)$/i.exec(new URL(address).pathname);
  return found ? `.${found[1].toLowerCase()}` : ".mp3";
}

/** The parts of an episode as the feed lists them, or as its notes do. */
function chaptersOf(item) {
  const listed = listedChapters(item);
  if (listed.length) return listed;
  const written = [item["content:encoded"], item.description]
    .map((notes) => writtenChapters(textLines(notes?.["#text"] ?? notes ?? "")));
  return written[0].length >= written[1].length ? written[0] : written[1];
}

const web = (address) => (/^https?:\/\//i.test(address ?? "") ? address : undefined);

export function parseFeed(xml) {
  const channel = parser.parse(xml)?.rss?.channel;
  if (!channel) throw new Error("Not a podcast feed");
  const episodes = []
    .concat(channel.item ?? [])
    .map((item) => {
      const url = item.enclosure?.["@url"];
      if (!url || !/^https?:\/\//i.test(url)) return null;
      return {
        guid: plain(item.guid ?? url, 500),
        title: plain(item.title, 300) || "Episode",
        date: Number.isNaN(Date.parse(item.pubDate)) ? null : new Date(item.pubDate).toISOString(),
        duration: seconds(item["itunes:duration"]),
        description: plain(item.description ?? item["itunes:summary"], 600),
        chapters: chaptersOf(item),
        // Asked for only when the episode is played.
        chaptersUrl: web(item["podcast:chapters"]?.["@url"]),
        url,
      };
    })
    .filter(Boolean)
    .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "")) // undated last
    .slice(0, 200);
  return { title: plain(channel.title, 200), description: plain(channel.description, 800), episodes };
}

/** Resolves once more can be written, or once there is nobody to write to. */
const roomIn = (res) =>
  new Promise((resolve) => {
    const done = () => {
      res.off("drain", done);
      res.off("close", done);
      resolve();
    };
    res.on("drain", done);
    res.on("close", done);
  });

export function createDiscover({ fetchImpl = (...a) => fetch(...a), external = safeFetch, stallMs = 30_000 } = {}) {
  const cache = createTtlCache({ ttlMs: 15 * 60 * 1000, max: 300 });
  const stations = new Map(); // id -> stream address

  async function json(url) {
    const res = await fetchImpl(url, { headers: HEADERS, signal: AbortSignal.timeout(12000) });
    if (!res.ok) throw new Error(`${new URL(url).hostname} ${res.status}`);
    return res.json();
  }

  async function radio(path) {
    let failure;
    for (const server of RADIO) {
      try {
        return await json(`${server}/json/${path}`);
      } catch (err) {
        failure = err;
      }
    }
    throw failure;
  }

  const rememberStations = (list) =>
    list
      .filter((s) => s.stationuuid && s.url_resolved && !s.hls)
      .map((s) => {
        stations.delete(s.stationuuid);
        stations.set(s.stationuuid, s.url_resolved);
        if (stations.size > 2000) stations.delete(stations.keys().next().value);
        return {
          id: s.stationuuid,
          name: String(s.name).trim().slice(0, 100),
          country: s.countrycode || "",
          tags: String(s.tags || "").split(",").slice(0, 3).join(", "),
          quality: [s.codec, s.bitrate ? `${s.bitrate} kbps` : ""].filter(Boolean).join(" "),
          icon: String(s.favicon || "").startsWith("https://") ? s.favicon : "",
        };
      });

  const lookup = (id) => cache(`lookup:${id}`, () => json(`${ITUNES}/lookup?id=${encodeURIComponent(id)}&entity=podcast`));

  async function feed(id) {
    return cache(`feed:${id}`, async () => {
      const show = (await lookup(id)).results?.[0];
      if (!show?.feedUrl) throw new Error("Unknown podcast");
      const res = await external(show.feedUrl, { headers: HEADERS, signal: AbortSignal.timeout(20000) });
      if (!res.ok) throw new Error(`feed ${res.status}`);
      const xml = await readText(res, 15_000_000);
      return {
        ...parseFeed(xml),
        id: String(id),
        author: show.artistName ?? "",
        artwork: artwork(show.artworkUrl600 ?? show.artworkUrl100),
      };
    });
  }

  const albums = (artist) =>
    cache(`albums:${artist.toLowerCase()}`, async () => {
      const data = await json(
        `${ITUNES}/search?term=${encodeURIComponent(artist)}&entity=album&attribute=artistTerm&limit=60`
      );
      return albumsFrom(data.results ?? [], artist);
    });

  return {
    charts: (country) =>
      cache(`charts:${country}`, async () => chartFrom(await json(`${ITUNES}/${country}/rss/topsongs/limit=50/json`))),

    albums,

    songAlbum: (title, artist) =>
      cache(`song-album:${artist.toLowerCase()}|${title.toLowerCase()}`, async () => {
        const data = await json(`${ITUNES}/search?term=${encodeURIComponent(`${artist} ${title}`)}&entity=song&limit=25`);
        return albumOfSong(data.results ?? [], title, artist);
      }),

    album: (id) =>
      cache(`album:${id}`, async () => {
        const data = await json(`${ITUNES}/lookup?id=${encodeURIComponent(id)}&entity=song&limit=200`);
        const results = data.results ?? [];
        const info = results.find((r) => r.wrapperType === "collection");
        if (!info) throw new Error("Unknown album");
        const tracks = results
          .filter((r) => r.wrapperType === "track" && r.kind === "song")
          .sort((a, b) => (a.discNumber ?? 1) - (b.discNumber ?? 1) || (a.trackNumber ?? 0) - (b.trackNumber ?? 0))
          .map((t) => ({
            title: t.trackName,
            artist: t.artistName,
            duration: Math.round((t.trackTimeMillis ?? 0) / 1000),
          }));
        return { ...albumsFrom([info], null)[0], tracks };
      }),

    /** Albums and singles from the last few months by these artists. */
    async newReleases(artists, now = Date.now()) {
      const lists = await Promise.all(artists.slice(0, 8).map((a) => albums(a).catch(() => [])));
      const recent = lists
        .flat()
        .filter((a) => {
          const at = Date.parse(a.releaseDate);
          return at > now - 120 * DAY && at <= now + DAY;
        })
        .sort((a, b) => String(b.releaseDate).localeCompare(String(a.releaseDate)));
      return [...new Map(recent.map((a) => [a.id, a])).values()].slice(0, 40);
    },

    async stations({ q = "", tag = "", country = "" }) {
      const query = new URLSearchParams({ hidebroken: "true", order: "clickcount", reverse: "true", limit: "60" });
      if (q) query.set("name", q);
      if (tag) query.set("tag", tag);
      if (country) query.set("countrycode", country);
      return cache(`radio:${query}`, async () => rememberStations(await radio(`stations/search?${query}`)));
    },

    async stationAddress(id) {
      if (!stations.has(id)) rememberStations(await radio(`stations/byuuid/${encodeURIComponent(id)}`));
      return stations.get(id) ?? null;
    },

    podcasts: (q) =>
      cache(`podcasts:${q.toLowerCase()}`, async () => {
        const data = await json(`${ITUNES}/search?media=podcast&limit=30&term=${encodeURIComponent(q)}`);
        return (data.results ?? [])
          .filter((p) => p.collectionId && p.feedUrl)
          .map((p) => ({
            id: String(p.collectionId),
            title: p.collectionName,
            author: p.artistName,
            artwork: artwork(p.artworkUrl600 ?? p.artworkUrl100),
          }));
      }),

    feed,

    async episodeAddress(id, guid) {
      return (await feed(id)).episodes.find((e) => e.guid === guid)?.url ?? null;
    },

    /** The publisher's chapter file if there is one, else what the feed says. */
    async chapters(id, guid) {
      const episode = (await feed(id)).episodes.find((e) => e.guid === guid);
      if (!episode) return null;
      if (episode.chaptersUrl) {
        const listed = await cache(`chapters:${episode.chaptersUrl}`, async () => {
          const res = await external(episode.chaptersUrl, { headers: HEADERS, signal: AbortSignal.timeout(10000) });
          if (!res.ok) throw new Error(`chapters ${res.status}`);
          return fileChapters(JSON.parse(await readText(res, 1_000_000)));
        }).catch(() => []);
        if (listed.length) return listed;
      }
      return episode.chapters;
    },

    /** Downloads a file from outside to `target`: all of it, or nothing. */
    async save(address, target, max = 500 * 1024 * 1024) {
      const upstream = await external(address, { headers: HEADERS, signal: AbortSignal.timeout(10 * 60 * 1000) });
      if (!upstream.ok || !upstream.body) throw new Error(`download ${upstream.status}`);
      const part = `${target}.${process.pid}-${Math.random().toString(36).slice(2)}.part`;
      try {
        let size = 0;
        await pipeline(
          upstream.body,
          async function* (chunks) {
            for await (const chunk of chunks) {
              size += chunk.length;
              if (size > max) throw new Error("file too large");
              yield chunk;
            }
          },
          fs.createWriteStream(part)
        );
        await fsp.rename(part, target);
      } finally {
        await fsp.rm(part, { force: true });
      }
    },

    /** Streams a radio station or episode through to the player. */
    async pipe(address, req, res) {
      // Left already, while the address was being looked up: ask for nothing.
      if (res.destroyed) return;
      const controller = new AbortController();
      res.on("close", () => controller.abort());
      const connect = setTimeout(() => controller.abort(), 20000);
      const headers = { ...HEADERS };
      if (req.headers.range) headers.Range = req.headers.range;
      const upstream = await external(address, { headers, signal: controller.signal }).finally(() => clearTimeout(connect));
      if (!upstream.ok || !upstream.body) {
        controller.abort();
        throw new Error(`stream ${upstream.status}`);
      }
      res.statusCode = upstream.status;
      for (const name of ["content-type", "content-length", "content-range", "accept-ranges"]) {
        const value = upstream.headers.get(name);
        if (value) res.setHeader(name, value);
      }
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      // Never let a stream be shown as a web page from Monkey Music's own address.
      const type = upstream.headers.get("content-type") || "";
      if (!/^(audio|video|application\/(ogg|octet-stream))/i.test(type)) res.setHeader("Content-Type", "audio/mpeg");
      let stalled = false;
      try {
        const chunks = upstream.body[Symbol.asyncIterator]();
        for (;;) {
          // Timed only while waiting for the station: a paused player is not a stall.
          let timer;
          const { value, done } = await Promise.race([
            chunks.next(),
            new Promise((_, reject) => {
              timer = setTimeout(() => {
                stalled = true;
                reject(new Error("stream stalled"));
              }, stallMs);
            }),
          ]).finally(() => clearTimeout(timer));
          if (done) break;
          // A listener who has left will never say "drain" or "close" again.
          if (!res.write(value) && !res.destroyed) await roomIn(res);
          if (res.destroyed) break;
        }
      } catch {
        // the player closed the stream, or the station stopped sending
      }
      // Nobody is listening: stop the station too.
      if (res.destroyed) controller.abort();
      // A stall must look like a broken stream, not like the end of the song.
      if (stalled) {
        controller.abort();
        res.destroy();
      } else res.end();
    },
  };
}
