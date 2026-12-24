import http from "node:http";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { connectOrder, connectSong, createConnect } from "../server/connect.mjs";
import { createMonkeyApiMiddleware } from "../server/backend.mjs";

const A = "window-aaaa";
const B = "window-bbbb";
const song = { id: "v1", title: "Song", artist: "Band", audioUrl: "/api/stream/v1", coverUrl: "/api/cover/v1", duration: 200, source: "youtube" };
const playing = (id, extra = {}) => ({ id, song, playing: true, position: 10, duration: 200, volume: 0.5, ...extra });

describe("what may pass between phone and computer", () => {
  it("takes only songs Monkey Music itself could have made", () => {
    expect(connectSong(song)).toEqual(song);
    expect(connectSong({ ...song, audioUrl: "https://archive.org/download/a/b.mp3", source: "archive" })).toBeTruthy();
    expect(connectSong({ ...song, audioUrl: "/api/local/stream?path=C%3A%5CWait%20for%20it...mp3", source: "local" })).toBeTruthy();
    expect(connectSong({ ...song, audioUrl: "/api/%2E%2E/secret" })).toBeNull();
    for (const audioUrl of ["https://evil.example/a.mp3", "file:///etc/passwd", "//evil.example/a", "/api/../secret", "javascript:alert(1)", ""]) {
      expect(connectSong({ ...song, audioUrl })).toBeNull();
    }
    expect(connectSong({ ...song, coverUrl: "//evil.example/x.png" }).coverUrl).toBe("/icon-512.png");
    expect(connectSong({ ...song, title: "x".repeat(900), extra: "no" })).toMatchObject({ title: "x".repeat(300) });
    expect(connectSong({ ...song, extra: "no" }).extra).toBeUndefined();
  });

  it("takes only orders it knows, within bounds", () => {
    expect(connectOrder({ type: "next", value: 9 })).toEqual({ type: "next" });
    expect(connectOrder({ type: "volume", value: 7 })).toEqual({ type: "volume", value: 1 });
    expect(connectOrder({ type: "seek", value: -5 })).toEqual({ type: "seek", value: 0 });
    for (const bad of [null, {}, { type: "shutdown" }, { type: "seek" }, { type: "volume", value: "1" }, { type: "song", song: {} }]) {
      expect(connectOrder(bad)).toBeNull();
    }
  });
});

describe("the computer's queue", () => {
  it("is told only when asked, names only, and no more than twenty", () => {
    const connect = createConnect();
    const queue = Array.from({ length: 30 }, (_, i) => ({ id: `s${i}`, title: "T", artist: "A", audioUrl: "file:///x" }));
    connect.report(playing(A, { queue: [...queue] }));
    expect(connect.look().queue).toBeUndefined();
    expect(connect.look(true).queue).toHaveLength(20);
    expect(connect.look(true).queue[0]).toEqual({ id: "s0", title: "T", artist: "A" });
    connect.report(playing(A, { queue: "nonsense" }));
    expect(connect.look(true).queue).toEqual([]);
  });

  it("can be added to and jumped around", () => {
    expect(connectOrder({ type: "queue", song })).toEqual({ type: "queue", song });
    expect(connectOrder({ type: "queue", song: { ...song, audioUrl: "https://evil.example/a" } })).toBeNull();
    expect(connectOrder({ type: "jump", id: "s1", extra: 1 })).toEqual({ type: "jump", id: "s1" });
    expect(connectOrder({ type: "jump" })).toBeNull();
  });
});

describe("Monkey Connect", () => {
  it("shows what is playing, moving on between reports", () => {
    let time = 1000;
    const connect = createConnect({ now: () => time });
    expect(connect.look()).toBeNull();
    connect.report(playing(A));
    time += 3000;
    expect(connect.look()).toMatchObject({ playing: true, position: 13, volume: 0.5, song: { title: "Song" } });
    connect.report(playing(A, { playing: false, position: 20 }));
    time += 5000;
    expect(connect.look().position).toBe(20);
  });

  it("hands an order to the waiting window at once, and keeps it if none is waiting", async () => {
    const connect = createConnect();
    connect.report(playing(A));
    const held = connect.wait(A);
    expect(connect.order({ type: "pause" })).toBe(true);
    expect((await held).orders).toEqual([{ type: "pause" }]);
    connect.order({ type: "next" });
    expect((await connect.wait(A)).orders).toEqual([{ type: "next" }]);
    connect.close();
  });

  it("gives orders to the window that is playing", async () => {
    let time = 0;
    const connect = createConnect({ now: () => time });
    connect.report(playing(A));
    time += 1000;
    connect.report(playing(B, { playing: false }));
    connect.order({ type: "pause" });
    expect((await connect.wait(A)).orders).toHaveLength(1);
    connect.report(playing(A, { playing: false }));
    time += 1000;
    connect.report(playing(B));
    connect.order({ type: "next" });
    expect((await connect.wait(B)).orders).toEqual([{ type: "next" }]);
    connect.close();
  });

  it("forgets a window that hung up or fell silent", async () => {
    let time = 0;
    const connect = createConnect({ now: () => time });
    connect.report(playing(A));
    let hangUp;
    const held = connect.wait(A, (gone) => (hangUp = gone));
    hangUp();
    expect((await held).orders).toEqual([]);
    time += 7000;
    expect(connect.look()).toBeNull();
    expect(connect.order({ type: "play" })).toBe(false);
  });

  it("lets a held request go after a while", async () => {
    vi.useFakeTimers();
    const connect = createConnect({ holdMs: 1000 });
    const held = connect.wait(A);
    await vi.advanceTimersByTimeAsync(1001);
    expect(await held).toEqual({ orders: [], watched: false });
    vi.useRealTimers();
  });

  it("does not take reports or orders that make no sense", () => {
    const connect = createConnect();
    expect(connect.report({ id: "x" })).toBe(false);
    expect(connect.report(null)).toBe(false);
    expect(connect.order({ type: "pause" })).toBe(false);
    connect.close();
  });

  it("keeps only a few windows, making room for new ones", async () => {
    const connect = createConnect();
    // Reloading over and over leaves old windows behind: a new one still gets in.
    for (let i = 0; i < 20; i++) expect(connect.report(playing(`window-${i}-xxxx`))).toBe(true);
    for (let i = 12; i < 20; i++) connect.wait(`window-${i}-xxxx`);
    expect(await connect.wait("window-extra-xx")).toBeNull();
    connect.close();
  });
});

describe("Monkey Connect over real HTTP", () => {
  let server;
  let base;

  beforeAll(async () => {
    const api = createMonkeyApiMiddleware({ lan: true });
    server = http.createServer((req, res) => {
      // The test says which device a request comes from.
      Object.defineProperty(req.socket, "remoteAddress", { value: req.headers["x-test-from"] ?? "127.0.0.1", configurable: true });
      api(req, res);
    });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${server.address().port}`;
  });

  afterAll(() => {
    server.closeAllConnections();
    server.close();
  });

  const call = async (action, body, phone = false) => {
    const res = await fetch(`${base}/api/connect/${action}`, {
      method: body ? "POST" : "GET",
      headers: { "Content-Type": "application/json", ...(phone && { "x-test-from": "192.168.1.30" }) },
      body: body && JSON.stringify(body),
    });
    return { status: res.status, data: await res.json() };
  };

  it("lets the computer report and obey, and the phone look and press", async () => {
    expect((await call("state")).data).toMatchObject({ here: true, lan: true, player: null });
    expect((await call("report", playing(A))).data.ok).toBe(true);
    const held = call(`wait?id=${A}`);
    const seen = await call("state", null, true);
    expect(seen.data).toMatchObject({ here: false, player: { playing: true, song: { id: "v1" } } });
    // The look woke the window, to have it report afresh.
    expect((await held).data).toEqual({ orders: [], watched: true });
    const next = call(`wait?id=${A}`);
    expect((await call("order", { type: "pause" }, true)).status).toBe(200);
    expect((await next).data.orders).toEqual([{ type: "pause" }]);
  });

  it("keeps each side to its own part", async () => {
    expect((await call(`wait?id=${A}`, null, true)).status).toBe(403);
    expect((await call("report", playing(B), true)).status).toBe(404);
    expect((await call("order", { type: "pause" })).status).toBe(404);
  });

  it("refuses a request another website could have sent", async () => {
    const res = await fetch(`${base}/api/connect/order`, {
      method: "POST",
      headers: { Origin: "https://evil.example", "x-test-from": "192.168.1.30" },
      body: JSON.stringify({ type: "pause" }),
    });
    expect(res.status).toBe(403);
  });
});
