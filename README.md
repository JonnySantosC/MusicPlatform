# Monkey Music

A personal music player that streams and downloads from YouTube Music, plays your
local files and the Internet Archive, with lyrics, EQ, effects, smart playlists,
radio, podcasts and offline listening. React + Vite, a small Node server, an
Android app, a Windows installer and an optional Tauri desktop shell.

## Away from home

**The Android app needs nothing from your computer.** It has its own server, so
it plays on mobile data with the computer off.

To reach the computer itself from anywhere (for an iPhone, or music files that
are on the computer), use [Tailscale](https://tailscale.com/pricing), free for
personal use. It links your own devices privately, without opening your router.

1. Install Tailscale on the computer and the phone, signed in to the same account.
2. On the computer, run `npm run app:lan`. Allow it if Windows asks.
3. Open Library there and copy the "Away from home" link to the phone.

The computer has to be on. A sleeping computer cannot be woken from a phone, so
for listening any time, set it never to sleep when plugged in (Windows Settings >
System > Power). While a phone is using it, Monkey Music also keeps it from going
to sleep by itself, until ten minutes after the phone stops (Windows and Mac;
closing a laptop's lid still puts it to sleep; `MONKEY_NO_AWAKE=1` turns this
off). Run
`npm run app:autostart:lan` once so it is ready again after a restart. The phone's
browser has its own library; use Library > Export and Import to copy playlists
across. This needs the `npm` version: the Windows installer's app stays on its
own computer.

## Downloads kept on the iPhone

An iPhone only lets a web app keep files and open offline from a secure
`https` address. Tailscale gives your computer one, reachable only by your own
devices:

1. In the Tailscale admin console, DNS page, turn on MagicDNS and HTTPS
   Certificates. The certificate lists your computer's name in a public log.
2. Run `npm run app:lan` on the computer. It asks Tailscale to serve the address.
3. Open **Library** on the computer and copy the "iPhone that keeps downloads"
   link into Safari on the iPhone, then add it to the Home Screen.

It is a new address, so it starts with an empty library: use Library > Export on
the old one and Import on the new. Download while the app is open and on screen;
songs are copied from the computer to the phone. They play with the computer off.
Each phone keeps its own library and downloads: deleting on one phone, or on
the computer, leaves the others as they are. Searching and new songs still need
the computer.

Songs leave a phone only when you delete them in the app (one, all, a user, or
Settings reset) or remove the Home Screen icon. iOS could also clear them if the
phone ran critically short of space; the app asks it not to. If the computer is
renamed its address changes, and the new address starts empty.

## Who can get in

The https address is never public. To get in by it, all of these must be true:

1. The device is signed in to Tailscale and reaches your computer (traffic is
   encrypted end to end).
2. Its Tailscale account is the one your computer uses, or one you have written
   in `.tailscale-people`.
3. It has the link with your key.
4. You have approved that device on the computer. A new device shows a 4-digit
   code, and the computer asks whether to let it in. Library lists the approved
   devices, each with **Remove**: a lost or sold phone is shut out at once.

Traffic from Tailscale Funnel (the public internet) is always refused.

Once your iPhone uses the https address, run `npm run app:private` in place of
`app:lan` (`npm run app:autostart:private` at sign-in). Then nothing is open on
your Wi-Fi at all; the plain `http` links stop working, so export anything you
still want from them first.

Also worth doing, free: turn on two-step sign-in for the account you use with
Tailscale, and give the computer a name that does not identify you.

To change the key (every link then has to be sent again), delete `.lan-key` and
start the app again.

## Sharing with someone

1. They install Tailscale and sign in with their own account.
2. In your Tailscale admin console, Machines, your computer, **Share**, and send
   them the invitation.
3. Add the name they sign in with as a line in the file `.tailscale-people` in
   the Monkey Music folder. Remove the line to shut them out again.
4. Send them the https link from Library, and approve their phone when the
   computer asks.

A guest can search, listen and download to their own phone. They cannot delete
what is saved on your computer (no phone can), see your downloads or music files, or control
what your computer is playing.

Sharing a machine shows them that whole computer, so limit them to this app. In
the admin console, Access controls, replace the rule that lets everyone reach
everything with:

```json
"grants": [
  { "src": ["autogroup:member"], "dst": ["*"], "ip": ["*"] },
  { "src": ["autogroup:shared"], "dst": ["*"], "ip": ["tcp:443"] }
]
```

## iPhone and iPad

There is no App Store version: Monkey Music runs in Safari from your computer, and
becomes a full-screen app when you add it to the Home Screen.

1. Start it on the computer with `npm run app:lan` (and Tailscale, above, to use
   it away from home).
2. Open the link from Library in **Safari** on the iPhone or iPad.
3. Tap **Share**, then **Add to Home Screen**, and use Monkey Music from that icon from
   then on. It keeps its own library, apart from Safari's.

Songs are sent as AAC so they keep playing with the screen locked. The equalizer,
effects and crossfade are off there, because iOS stops that kind of sound when
the screen locks; Settings > iPhone and iPad turns them on if you would rather
have them. The full screen animation still follows the beat: Monkey Music reads a second
copy of the song to measure it (not with Data Saver set to Always, or for radio
and recordings over 15 minutes). Volume follows the side buttons.

## Features

- **English and Spanish:** every screen, message and the DJ's voice. Each device
  starts in its own language; change it under Settings > Language · Idioma. Song
  titles, artists and podcasts stay as their makers wrote them.
- **Sidebar:** fold it down to icons with the button at its top, or Ctrl+B.
- **Users:** several people can share one device, each with their own music,
  playlists, likes, downloads and settings (Settings > Who is listening). The
  device stays signed in until someone switches. The program running Monkey Music also
  keeps a second copy of the users on that device, so they come back if the
  browser's data is cleared (API keys are not in it). Private Session is the one
  setting that ends when the app restarts. A user can set a 4-digit PIN, asked
  before anyone switches to them or removes them; it stops slips, it is not real
  security.
- **On the go:** a data saver (Settings > On the go) streams a smaller version
  on mobile data, Smart Downloads keeps your 25 most played songs saved (on
  Wi-Fi only), and with no signal Monkey Music moves on to your downloads by itself.
- **Find:** Ctrl/Cmd+K searches songs, artists, playlists and actions. Your
  own songs appear as you type in Search. Artist and album pages (**Go to
  Album** in a song's menu), search history, Internet Archive. Scroll down for more
  results, up to 100 a search.
- **Moods and genres:** tiles on the Search page (Chill, Workout, Reggaeton,
  Bachata, Jazz and more) start a mix of single songs, without the hour-long
  compilations.
- **Follow artists:** their new albums and singles show on Home and in
  Discover.
- **Albums:** add one to your library; they are listed with your playlists.
- **Daily Drive:** the latest episodes of your podcasts with your songs in
  between (on Home, once you follow a show).
- **Jump back in:** Home keeps the playlists, albums, artists and moods you
  played last.
- **Suggested songs:** under a playlist, more like what is in it, added one at a
  time (on mobile data only when you ask).
- **Fans also like:** artist pages show who else turns up in music like theirs.
- **Repeat Rewind:** a smart playlist of songs you once played a lot and have not
  heard this month.
- **A Month Ago:** what you were playing about a month back; any day in History
  can be saved as a playlist.
- **Quick Picks:** up to twelve single songs on Home for this time of day, from
  what you have been playing and liking; one press plays.
- **Replay:** Smart Playlists keeps a list of your most played songs for each of
  the last six months.
- **Your own Smart Playlists:** **New Smart Playlist** picks songs by your rules
  (artist, title, liked, downloaded, times played, last played, length), all of
  them or any one, in the order you choose; the list keeps itself up to date.
- **Chapters:** long videos, mixes and podcast episodes that have them show the
  current one under the title in full screen; press it to jump to another.
- **Time left:** press the song length at the end of a seek bar.
- **Your Home:** **Settings > Customize Home Screen** picks which boxes show and
  their size. **Compact Mode** (there, or lower in Settings) turns them into small
  squares on a phone and a computer.
- **Samples:** swipe through thirty-second clips of songs you do not have; like,
  save or play the whole one.
- **Discover:** top charts by country, new releases from artists you play,
  internet radio, podcasts you can follow and resume.
- **For you:** My Flow (endless personal mix, leaning familiar, balanced or
  towards discovery), Discover Weekly, a time-of-day mix,
  daily mixes, smart playlists, radio from any song, a spoken DJ, playlists from
  a written description.
- **Your library:** **Add Songs** inside a playlist; playlists with drag reorder, find, sort, download all,
  folders (pick one under a playlist's name), your own picture and description;
  find,
  sort, shuffle and Keep Downloaded in Liked Music; find in Downloads; pick several songs at once to play next, move to a
  playlist or remove; reshuffle what is up next; import from YouTube Music,
  Spotify CSV, M3U or a text list, export to CSV; pins; undo for removals. Smart
  playlists, artist pages, your scanned music, the list of playlists, saved albums
  and followed artists can be sorted too, and turned round.
- **Control:** "Don't play this song or artist" and 30-day snooze; private
  session; leave a song or a whole playlist out of your mixes (sleep sounds,
  the children's songs) without deleting anything.
- **Visuals:** a music-reactive background with ten styles (Rainbow Rings,
  Ring Bloom, Soft Beads, Urchin, Ribbon Tunnel, Red Rivers, Night Streaks,
  Neon Streaks, Blue Cascade and Bubbles), each in its own colours
  or tinted from the cover, rainbow, gold or blue, with calm to lively
  reaction. It is quiet behind the app (Soft, Medium or Bright, your choice) and
  bright in full screen. "Visuals
  Only" (or V) fills the whole screen with the line being sung over it.
  Settings > Background animation also has the earlier "Classic" look and
  "Cover Colors", which tints the screen from the cover with nothing moving.
- **Listening:** crossfade, silent endings skipped, EQ with your own presets,
  reverb, speed, one-press Slowed + Reverb and Sped Up, mono audio, Sing mode (turns the voice down on stereo songs),
  Loop part (repeat from one press to the next), the words under your finger
  while you drag the seek bar, the time left in the queue and when it ends,
  synced lyrics with timing adjustment, the words of the line lighting up as it
  is sung (Settings > Word-by-word lyrics; the pace is worked out from the
  line's timing), translation into English or Spanish,
  share cards, floating mini player, sleep timer (15, 30 or 60 minutes, your own
  number, the end of the song or chapter, or after three songs), wake-up alarm with a playlist of
  your choice (if a browser holds its sound back, it starts on your next tap),
  a minute's warning with **+15 min** before the sleep timer stops the music,
  resume where you left off, number keys 0-9 to jump through a song.
- **Quick to start:** a song plays while it is still downloading, the top search
  result is fetched before you press it (not on mobile data; the switch is
  Settings > Preload Next Track), a list downloads a few songs at a time, and
  recently played songs are kept ready.
- **Previous queue:** played something else and lost what you had lined up? The
  button in the queue brings it back, at the same song and place (until the app
  closes).
- **You and a song:** Song Info shows how often you have played it, when you
  last did and which playlists hold it.
- **Sort by habit:** playlists and Liked Music can be ordered by Most Played or
  Recently Played.
- **Keep Downloaded:** switch it on for a playlist and its songs are saved for
  offline, including ones you add later (on Wi-Fi only). Smart Playlists have
  **Download All**.
- **Podcasts:** New Episodes lists the last month of the shows you follow, and
  each show and audiobook remembers its own speed, apart from your music.
  The button beside an episode downloads it, to play with no signal.
  **Auto-download** on a followed show keeps its three newest unheard episodes
  saved and clears the finished ones it saved. It waits out mobile data where the
  phone says it is on it (an iPhone does not say).
- **Song instead of the music video** (on unless you switch it off in
  Settings): a video that runs longer than its song plays the song's own audio
  upload, so there is no talking and the lyrics line up. If the app cannot tell,
  or picks wrong, **Song Version...** in a song's menu (or under the lyrics)
  lets you choose.
- **Background sounds** (in the queue, or under More on a phone): rain, ocean waves, brown or white noise,
  made on the device, alone or under the music; the sleep timer ends them.
- **Storage and reset** (Settings): delete all downloads, clear temporary files,
  reset Home and recommendations (likes and playlists stay), or erase everything.
- **Voice search** (Android app, and the browser on the computer itself) and
  **Save queue** as a playlist.
- **Shuffle** gives every song a turn before any comes back.
- **A song that is gone:** if YouTube withdraws an upload, another copy of the
  same song is found and put in its place.
- **iPhone and iPad:** press and hold a song for its menu.
- **Compact Mode:** smaller Home boxes, and tighter lists and settings.
- **Phones:** a floating glass tab bar (with Playlists), and a glass "More" sheet
  that a swipe down closes. In a phone browser the bar folds into the page you
  are on while music plays, with the player beside it (press it to open it
  again); in the Android app it stays put. Tap or swipe up on the player for full
  screen (swipe down to leave it). Swipe a song right to queue it or left to like
  it; double-tap the big cover to like. On Android, press and hold the app's icon
  for Search, Liked Music, Playlists and Discover.
- **See-through glass:** Settings > Blurred Glass off shows the page sharp behind
  the tab bar and player.
- **Search tab:** press it again to start typing; sending the search puts the
  keyboard away.
- **iPhone downloads on the phone:** opened over the Tailscale `https` address,
  a download is also copied into the iPhone's own storage, and the app opens and
  plays it with the computer off. See "Downloads kept on the iPhone" below.
- **Folded tab bar:** the page you are on at the left, the player in the middle,
  Search on the right.
- **Background sounds:** on a phone they are under More; on a computer, in the
  queue panel.
- **Downloads carry on:** a list you download keeps going with the screen locked
  or the app closed. On iPhone and in a browser the computer does it (the songs
  are saved there); the Android app stays awake with a notification.
- **Quick ways in:** paste a YouTube link into search to play it; on Android,
  Share from YouTube to Monkey Music; right-click the installed app's icon for Search,
  Liked Music, Library and Discover.
- **Monkey Connect:** open the computer's phone link (`npm run app:lan`) and the
  phone becomes a remote for it: see what plays, pause, skip, seek, set the
  volume, follow the lyrics, pick from the queue, send or queue a song there
  from its menu, or move the music to the phone and back. Keep Monkey Music open on the computer and click it once after opening, or the
  browser will not let the phone start sound. Works from a browser or Home Screen
  app, not the Android app, which plays on its own.
- **Together:** Jam lets people on your Wi-Fi add songs from their phones.
  **Blend** swaps a short code with someone else who has Monkey Music (by message, or
  Share to the Android app) and makes one mix from both tastes, with a taste
  match score. Nothing is uploaded.
  **Share** on a playlist makes a message holding its songs; the other person
  pastes it under Playlists (Library on a computer), or shares it to the Android
  app.
- **Audiobooks:** free public-domain books (LibriVox) under Discover, with each
  chapter's place remembered, a Continue listening list and whole-book download.
- **Offline:** downloads keep their artwork and lyrics on the device. **Offline
  Only** plays nothing but downloads, so music uses no data.
- **Skip Talking Parts** (Settings, off until you turn it on): jumps over spoken
  intros and outros in music videos that listeners have marked.
- **Song or Video:** in full screen, switch the cover for the song's video
  (up to 480p, in step with the sound; it uses more data).
- **Lock screen lyrics** (Settings): the line being sung shows on the lock screen
  and on a car's display.
- **Share a song:** from its menu, as a link anyone can open.
- **Bookmarks:** save a moment in a song, episode or chapter (the Bookmark
  button in full screen, the song's menu, or B) and play from there later; they
  are listed in Library.
- **Start and stop times:** from a song's menu, skip a long intro, talking or
  a long ending every time that song plays.
- **Your own music files:** what you scan stays listed in Library, whatever is
  in the queue.
- **Cover colours:** playlist and album pages take the colour of their cover.
- **Downloads in order:** by when they were saved, title, artist or size.
- **Skip 15 / 30 seconds:** on podcasts and audiobooks the shuffle and repeat
  buttons become back 15 and forward 30, on the lock screen too.
- **Lyrics on or off:** the Lyrics button in full screen (or Y, or Settings >
  Song Lyrics) hides the words everywhere and stops fetching them. Settings >
  Lyrics size makes them small, normal or large.
- **Instrumental breaks:** synced lyrics show three dots filling up while there
  is no singing.
- **Find a playlist:** with more than six, Add to Playlist has a search box.
- **Duplicates:** a playlist that holds the same song twice says so and removes
  the extra copies (live versions and remixes are left alone).
- **Car mode:** very large buttons, swipe to skip, screen stays on.
- **Guess the Song:** ten seconds of your own music and four names to pick from,
  with your best streak kept.
- **About the music:** song credits, concerts, lossless files from the Internet
  Archive with a quality badge.
- **Your Sound:** stats including time listened, milestones, history, a recap
  you can save as a picture, and optional ListenBrainz scrobbling.

Press `?` in the app for keyboard shortcuts.

## Setup

1. Install [Node.js](https://nodejs.org) 22 LTS (20.19 or newer works).
2. Get `yt-dlp` and `ffmpeg`: put `yt-dlp.exe` and `ffmpeg.exe` in a `bin`
   folder here, or install them so they are on your PATH.
3. `npm install`

## Install on another Windows PC

```bash
npm run installer
```

This makes `release/MonkeyMusic-Setup.exe` (needs [NSIS](https://nsis.sourceforge.io)
on the machine building it; GitHub Actions also builds it, under Actions > Apps >
MonkeyMusic-Windows). Copy it to the other PC and run it. It brings its own Node and
yt-dlp, so nothing else is needed. The file is not signed, so Windows SmartScreen
asks first: **More info > Run anyway**. Each PC keeps its own library.

## Android app

A standalone app: it runs its own server on the phone, so no PC is needed.

```bash
npm run build
```

```bash
cd android
gradle :app:assembleRelease
```

You need JDK 17, the Android SDK and Gradle 8.14. Set `MONKEY_KEYSTORE` (path to
your `.jks` file, alias `monkey`) and `MONKEY_KEYSTORE_PASSWORD` to sign with your own
key. **Keep that key:** Android only installs an update over the app if it was
signed with the same one. GitHub Actions signs with it too if you add the
repository secrets `MONKEY_KEYSTORE_BASE64` and `MONKEY_KEYSTORE_PASSWORD`.

Copy `app-arm64-v8a-release.apk` to the phone, open it and allow installs from
that source. The phone app also has a home screen widget. Jam is only on the PC.

## Free services

Nothing here needs a paid account.

| Feature | Source |
| --- | --- |
| Charts, albums, new releases, podcast search | Apple iTunes (no key) |
| Internet radio | radio-browser.info (no key) |
| Song credits | MusicBrainz (no key) |
| Lossless audio | Internet Archive (no key) |
| Audiobooks | LibriVox recordings on the Internet Archive (no key) |
| Talking parts of videos | [SponsorBlock](https://sponsor.ajay.app) data, [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/), personal use (no key) |
| Lyric translation | The browser's translator, or MyMemory (daily limit) |
| Prompted playlists, DJ lines | Built-in rules; better with a free Gemini key |
| Concerts | Search links; dates in the app with a free Ticketmaster key |
| Scrobbling | A free ListenBrainz token |

Keys go in Settings and stay on your device. Dolby Atmos is not included: no free
source offers it.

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
| `npm run app:lan` | Same, and allow phones on your Wi-Fi (with the secret link under Library) |
| `npm run app:stop` | Stop the server |
| `npm run app:autostart` | Start the server each time you sign in to Windows |
| `npm run app:autostart:remove` | Undo that |

The server must be running for search, streaming and local files. Run
`npm run app:autostart` once so it always is. Server log: `.monkey-server.log`.

## Coming from an older version

Monkey Music starts fresh: it does not read what earlier versions saved.

- **Computer:** run `npm run app:stop` before you update.
- **Windows installer:** it removes the earlier program and its shortcuts.
- **Android:** this is a new app to the phone. Uninstall the old one.
- **iPhone and iPad:** delete the old Home Screen icon and add the app again
  from Safari.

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

- **This computer only.** The server does not listen on your network, and it
  refuses requests from other websites.
- **Phones on the Wi-Fi** (`npm run app:lan`) need the secret link shown under
  Library. Anyone else on that Wi-Fi is turned away. The connection is plain
  HTTP, so use it at home and not on public Wi-Fi. A phone with the link can also
  control what the computer plays (Monkey Connect), and only with songs from Monkey Music's
  own sources.
- **Jam** opens a second door that only knows the guest page, behind its own
  secret link. It closes when you end it, or 15 minutes after Monkey Music is closed.
- **No scripts from outside.** The app only runs its own code, and a podcast or
  radio address can never point back into your home network.
- **Downloads are checked.** The installer's Node.js and yt-dlp are verified
  against the checksums their makers publish. yt-dlp updates itself weekly from
  its official releases, because YouTube changes often. On Windows an unpacked
  copy of it, which starts much sooner, is fetched from the same releases,
  checked the same way, and looked at once a day.
- **No admin rights.** The Windows app installs for your user only.

The installer and the APK are not signed by a paid certificate authority, so
Windows and Android warn you the first time. Only install files you built or got
from someone you trust.
