# Aura Music

A personal music player that streams and downloads from YouTube Music, plays your
local files and the Internet Archive, with lyrics, EQ, effects, smart playlists
and offline listening. React + Vite, a small Node server, and an optional Tauri
desktop shell.

## Setup

1. Install [Node.js](https://nodejs.org) 22 LTS (20.19 or newer works).
2. Get `yt-dlp` and `ffmpeg`: put `yt-dlp.exe` and `ffmpeg.exe` in a `bin`
   folder here, or install them so they are on your PATH.
3. `npm install`

## Everyday use: browser and installed app

```bash
npm run app
```

This checks the code, builds it, restarts the server at
<http://localhost:5173> and opens the browser. The installed desktop app uses the
same address, so **both always show the same version**. Run it again after every
code change or `git pull`. An open window updates by itself; if music is playing
it shows a **Reload** button. The version is shown at the bottom of Settings.

| Command | What it does |
| --- | --- |
| `npm run app` | Build and (re)start |
| `npm run app:lan` | Same, and allow phones on your Wi-Fi |
| `npm run app:stop` | Stop the server |
| `npm run app:autostart` | Start the server each time you sign in to Windows |
| `npm run app:autostart:remove` | Undo that |

The server must be running for search, streaming and local files. Run
`npm run app:autostart` once so it always is. Server log: `.aura-server.log`.

## Casting to a TV or speaker

Press the cast button in the player bar (Google Chrome) and pick a Chromecast,
Google TV or Nest speaker on the same network. The queue, pause, seek, volume and
sleep timer keep working. EQ, effects and playback speed apply only on this
computer, and the Tauri desktop build cannot cast.

A cast device cannot reach `localhost`, so the first cast opens a second port
that serves only the songs you cast, behind unguessable links. Windows may ask to
allow Node.js through the firewall: allow it on **private** networks. If it picks
the wrong network adapter, set `AURA_CAST_ADDRESS` to your PC's Wi-Fi address.

## Development

```bash
npm run dev
```

Hot reload at <http://localhost:5173>. This stops the `npm run app` server first;
run `npm run app` again when you are done.

```bash
npm run lint
npm test
npm run build
```

`npm run build` type-checks everything before building. GitHub Actions runs the
same three commands on every push.

## Desktop build (Tauri, optional)

The Tauri app is a separate program with its own copy of the interface, so it
only changes when you rebuild it. Put `yt-dlp.exe`, `ffmpeg.exe` and
`ffprobe.exe` in `src-tauri/binaries`, then:

```bash
npm run sidecar
npm run tauri build
```

Its library is stored separately from the browser's. Move it across with
Library > Export / Import backup.

## Where your data lives

| Data | Place |
| --- | --- |
| Likes, playlists, history, settings | The browser's storage for `localhost:5173` |
| Downloaded songs | `.offline-cache/` |
| Temporary streams | `.stream-cache/` |
| Allowed local music folders | `.local-roots.json` |

The browser and the installed app share a library when the app was installed from
that same browser (for example both Edge, or both Chrome).

## Security

The app and its API only listen on this PC (`app:lan` and `dev` also listen on
your network) and refuse requests from other websites. Casting opens one extra
port that serves only cast songs. There is no password, so only use LAN mode on a
network you trust.
