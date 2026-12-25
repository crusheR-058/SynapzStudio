<p align="left">
  <img src="public/logo.svg" alt="Synapz Studio Music" height="64" />
</p>

# Synapz Music

A Spotify-style music streaming app built with **React + TypeScript + Vite**. It
runs in the browser (installable as a PWA), as a desktop app for Windows and
macOS, and as an Android app. Unlike a mockup, it plays **real, full-length songs**.

Listening needs no account. Signing in with Google is optional and adds cloud sync —
likes, playlists and history across devices — plus friends and Listen Along.

On the website, `/` is the landing page for a browser that has never opened the player,
and the player for everyone else. `/welcome` always shows the landing page and `/app`
always opens the player ([`src/lib/entry.ts`](src/lib/entry.ts)).

Two sources power playback:

- **Audius** (default, no setup) — a free, legal decentralized network with
  full-track playback. Skews indie / electronic / hip-hop / lo-fi.
- **YouTube via yt-dlp** (keyless) — unlocks essentially everything, including
  the full **Hindi / Bollywood** catalog, old and new, as full-length audio.
  No API key, no Google account.

## Why two sources (and not Spotify's catalog)

Spotify / Apple Music / YouTube Music *catalogs* are licensed and DRM-protected —
no third-party app can legally redistribute them. Audius is a real streaming
network with a public API and full-track playback. For mainstream music that
isn't on Audius (e.g. most Bollywood), the app uses a small local helper that
shells out to [`yt-dlp`](https://github.com/yt-dlp/yt-dlp) to search YouTube and
resolve a direct audio stream, which the normal `<audio>` element plays.

## Hindi / Bollywood & the full catalog (keyless)

Open the **Bollywood** tab — the lanes (New Hits, Old Classics, 90s, Arijit
Singh, Romantic, Punjabi, Lo-Fi Hindi, Party) stream full songs from YouTube.
Regular search also shows a "From YouTube" section. **No setup or key required**,
as long as the dev server is running.

How it works: the local backend ([`server/index.mjs`](server/index.mjs)) exposes
`GET /yt/search?q=…`, which shells out to `yt-dlp` for search results (id, title,
channel, duration). Playback goes through YouTube's own IFrame player. On the
hosted site the same route is a serverless function backed by the YouTube Data
API.

### Requirements

- **`yt-dlp`** must exist at `bin/yt-dlp.exe` (Windows) or `bin/yt-dlp`
  (macOS/Linux). Download it from the
  [yt-dlp releases](https://github.com/yt-dlp/yt-dlp/releases/latest).
  Update occasionally (`yt-dlp -U`) since YouTube changes break old versions.
- The helper runs wherever the local backend does: `npm run dev` and the desktop
  app, which bundles both.

> Note: extracting YouTube audio this way is a gray area under YouTube's Terms.
> It's intended here for **personal, local listening**. An optional, fully
> ToS-compliant path also exists via the YouTube Data API — set
> `VITE_YOUTUBE_API_KEY` in `.env` (see `.env.example`) and searches use it
> first, with the local helper as the fallback.

## Run it

```bash
npm install
npm run dev      # starts BOTH the web app (5173) and the backend (8787)
```

`npm run dev` uses `concurrently` to run two processes:

- **web** — Vite dev server on http://localhost:5173 (proxies `/api` and `/yt`
  to the backend).
- **api** — the Express backend (`server/index.mjs`) on http://localhost:8787:
  keyless YouTube search (via `yt-dlp`) and Spotify playlist import.

(Run them separately with `npm run dev:web` / `npm run dev:api` if you prefer.)

Build the frontend for production:

```bash
npm run build
```

## Desktop app + Discord Rich Presence

Synapz also runs as a native desktop app for **Windows and macOS**, written in
Rust with [Tauri](https://tauri.app). It shows the same pages as the website and
brings its own local server, so the keyless YouTube/Bollywood search
works out of the box, and it adds **Discord Rich Presence** — while a song plays,
your Discord profile shows *"Listening to Synapz Music — &lt;song&gt; by &lt;artist&gt;"*
with album art and a live progress bar.

> Why desktop for this? Discord Rich Presence is delivered over a local IPC
> socket that a browser tab can't reach. The desktop shell talks to the Discord
> client directly — no browser extension or separate helper needed.

### Set up Discord Rich Presence (one time)

1. Create an application at <https://discord.com/developers/applications> and
   **name it exactly `Synapz Music`** (that name appears after "Listening to").
2. Copy its **Application (Client) ID**.
   It is a public id: replace `CLIENT_ID` in
   [`src-tauri/src/discord.rs`](src-tauri/src/discord.rs) with it.
3. *(Optional, nicer art)* Under **Rich Presence → Art Assets**, upload
   `synapz_logo` (large-image fallback) and `playing` / `paused` (small badges).
4. The Discord **desktop app must be running**. Toggle presence any time under
   **Account → Discord presence**.

### Run & build locally

You need [Rust](https://rustup.rs) and, on Windows, the Visual Studio C++ build
tools ([details](https://tauri.app/start/prerequisites/)). `bin/` must hold
`yt-dlp` for the system you build on; it is copied into the app.

```bash
npm run dev:desktop     # the app on the Vite server (hot reload)
npm run dist            # build an installer for this system
cd src-tauri && cargo test
```

Installers land in `src-tauri/target/release/bundle/`. Building one also signs it
for the updater, which needs the key from "Publish a release" in
`TAURI_SIGNING_PRIVATE_KEY`; to build without it, add
`-- --config '{"bundle":{"createUpdaterArtifacts":false}}'`. A Mac app can only be
built on a Mac (or CI).

The icons in `src-tauri/icons/` come from `public/icon.svg`. Run `npm run icons`
after changing it.

## Android app

The phone app in [`mobile/`](mobile/README.md) is React Native (Expo) and shares its
logic with the web app through `core/`. People install it from a file: the website
offers **Get the app** to anyone who opens it on an Android phone, and it is on the
[latest release](https://github.com/crusheR-058/SynapzStudio/releases/latest) as
`Synapz-Music.apk`. Android asks once to allow installs from the browser. A newer
version installs over the old one and keeps everything in it; Home says when there is
one.

## Publish a release

Push to `main`. If that changes anything the apps are made of,
[`.github/workflows/release.yml`](.github/workflows/release.yml) tests it, builds the
Windows and Android apps and publishes them as the next version. Installed desktop apps
download it by themselves and switch to it when they are closed; the Android app offers
it on Home. Nobody approves a version in between, and one that is out can only be
replaced by a newer one, so unfinished work belongs on a branch.

- **The number** counts up by itself: 1.7.0, 1.7.1 and so on. For a bigger step, raise it
  first: `npm version 1.8.0 --no-git-tag-version`.
- **The Mac apps** are only built on request: in the Actions tab, open **Release the
  apps**, choose **Run workflow** and tick the box.
- **To try the workflow itself**, run it the same way on another branch. It builds
  everything and stops at a draft release.

These go in the repo's Actions settings (Settings → Secrets and variables → Actions)
and the workflow stops without the required ones:

| Variable | |
| --- | --- |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | **Required** — sign-in and cloud sync, on computers and phones. |
| `VITE_YOUTUBE_API_KEY` | Optional — faster YouTube search; `yt-dlp` is used without it. |
| `VITE_LASTFM_API_KEY`, `VITE_LASTFM_API_SECRET` | Optional — one-click Last.fm. |

| Secret | |
| --- | --- |
| `TAURI_SIGNING_PRIVATE_KEY` | **Required** — the text of the desktop update key, made with `npx tauri signer generate`. Its public half is in `src-tauri/tauri.conf.json`. |
| `ANDROID_KEYSTORE` | **Required** — the Android key file in base64: `base64 -w0 android-release.jks`. Its key is called `synapz`. |
| `ANDROID_KEYSTORE_PASSWORD` | **Required** — the password of that file. |

**Keep a copy of both keys somewhere safe.** Installed apps only accept updates signed
with them. Without the desktop key nobody's app updates itself again; without the
Android key everyone has to remove the app before they can install a newer one.

The workflow opens a draft release, builds each app into that **one** draft, installs
and starts the Windows app to see that it works, adds the update files
([`scripts/update-feeds.mjs`](scripts/update-feeds.mjs)) and publishes the release once
all of them are in. A run that fails is tried once more by itself
([`retry-release.yml`](.github/workflows/retry-release.yml)). For people:

- **Windows:** `Synapz-Music-Setup-<v>.exe`
- **Android:** `Synapz-Music.apk`, the last release's if the phone app didn't change
- **macOS Apple Silicon:** `Synapz-Music-<v>-arm64.dmg`
- **macOS Intel:** `Synapz-Music-<v>-x64.dmg`

For installed apps: `latest.json`, the `.app.tar.gz` a Mac updates from, and the `.sig`
files. `latest.yml` and `latest-mac.yml` are for version 1.5.0 and older, which were
built with Electron: on Windows they update themselves to the new app, which takes over
the settings, playlists and music folder.

> Publishing from each job in parallel races and splits assets across duplicate draft
> releases — that's why the draft is opened first, in its own job.

### Opening the unsigned builds

- **Windows:** SmartScreen → **More info → Run anyway**.
- **macOS:** the `.dmg` app is **ad-hoc signed** (a free local signature) so Apple
  Silicon will run it — **right-click the app → Open → Open**. Ad-hoc signing is
  what stops the *"…is damaged and can't be opened"* error that plain-unsigned
  arm64 apps hit. If macOS still complains, clear the download quarantine:
  ```bash
  xattr -cr "/Applications/Synapz Music.app"
  ```

### Code signing (optional — removes the "unverified app" warnings)

Builds are **unsigned** by default, so first launch shows Windows SmartScreen
("More info → Run anyway") or macOS Gatekeeper ("right-click → Open"). The release
workflow signs once you add the matching repo secrets. This has not been tried with a
real certificate yet.

| Platform | Secrets | How to get them |
| --- | --- | --- |
| Windows | `WIN_CSC_LINK` (base64 of your `.pfx`), `WIN_CSC_KEY_PASSWORD` | An **OV/EV code-signing certificate** from a CA (DigiCert, Sectigo, …). Note: only an EV cert clears SmartScreen instantly; OV needs to build reputation. |
| macOS | `MAC_CSC_LINK` (base64 of a **Developer ID Application** `.p12`), `MAC_CSC_KEY_PASSWORD` | An **Apple Developer account** ($99/yr) → export the cert from Keychain. Apple's notarization is not set up: it also wants the bundled `yt-dlp` signed. |

Base64-encode a cert with `base64 -w0 cert.pfx` (Linux) or
`base64 -i cert.pfx` (macOS), and paste the output as the secret value.

## Accounts & cloud sync

- **No login wall.** Everything plays signed out; likes, playlists, stats and
  settings are kept in the browser.
- **Sign-in and data are Supabase** — Google sign-in through Supabase Auth, and
  Postgres with Row-Level Security so each account only sees its own rows. See
  [`SUPABASE.md`](SUPABASE.md) for the one-time setup, including
  [`supabase/social.sql`](supabase/social.sql) for the Friends tab.

## Features

**Listening**
- **Home** — always the same tiles, with new songs in them every day: a pick of the day,
  Bollywood, Hollywood, your recap, a discovery mix and moods to choose from.
- **Real streaming** — Audius tracks through `<audio>`, YouTube through the
  IFrame player; Bollywood, Hollywood, podcasts, radio and language stations.
- **Player** — queue, shuffle, repeat, seek, crossfade, playback speed, sleep
  timer, autoplay radio, synced lyrics shown like subtitles over the picture, media keys.
- **Local files** — play music from your own machine next to the streams. The
  desktop app remembers a music folder; the browser can open one for the session.

**Made for you**
- **Song radio** — play a song from search, Home or a genre lane and it is
  followed by related songs rather than by its neighbours in the list. Playlists,
  Liked Songs, artists and mixes still play in their own order, then carry on
  with related songs when they end. Every song also has a "Start radio" button.
  Recommendations come from YouTube's own mix for the song (desktop app), the
  tagged built-in catalogs and search — never from Audius.
- **Daily mixes** — auto-playlists built from your own listening (artist mixes,
  On Repeat, Rediscover, Discovery), refreshed each day.
- **Recap** — top songs and artists, listening by hour, streaks and a listening
  style for the month, year or all time, with a shareable image.

**Together**
- **Listen Along** — host a session and friends hear the same song in sync, with
  a room **chat**, emoji **reactions**, and **song requests** guests can vote on.
- **Friends** — add each other by link, see what friends are playing, and join
  their session in one click. Activity is only visible between people who have
  both added each other.
- **Shared playlists**, Spotify playlist import, and Discord Rich Presence.
- **Last.fm scrobbling** — connect in Settings. Needs a free Last.fm API key and
  secret, either pasted in the app or baked into the build with
  `VITE_LASTFM_API_KEY` / `VITE_LASTFM_API_SECRET`.

**Desktop app**
- **Tray icon** with transport controls and an optional "keep playing in the
  tray" when the window is closed.
- **Global hotkeys** — `Ctrl+Alt+Space` play/pause, `Ctrl+Alt+←/→` previous/next,
  `Ctrl+Alt+↑/↓` volume, `Ctrl+Alt+Shift+M` mini player.
- **Mini player** — a small always-on-top window with the artwork and controls.
- Taskbar thumbnail controls and automatic updates.

**Web app**
- **Installable (PWA)** — a service worker caches the app shell, so it installs
  to the home screen and opens offline. Music itself is always streamed.

## Project structure

```
src/
  main.tsx              entry
  app/
    App.tsx             layout, sidebar, most views, now-playing bar
    player.tsx          PlayerProvider — audio engine, queue, persistence
    listen.tsx          Listen Along: sync, chat, reactions, requests
    auth.tsx            Supabase sign-in behind the app's auth context
    features/           recap, mixes, friends, local files, room panel, settings
  lib/                  web-side helpers (catalogues, lastfm, local files, pwa…)
  styles/               fonts, theme tokens, component styles
core/                   platform-neutral logic: Audius, YouTube, lyrics, song colours, Home's songs, moods, mixes, recap, cloud, listen, social
src-tauri/              desktop app shell in Rust: local server, tray, mini player, Discord, updater
mobile/                 Android app (React Native)
server/ + api/          local backend and the matching Vercel functions
supabase/               database schema and migrations
public/sw.js            service worker for the installable web app
```

## Notes

- Audius discovery nodes can occasionally be slow or rate-limited; the client
  bootstraps a healthy host and falls back if one is unreachable. If a section
  fails to load, just retry.
- Some tracks on Audius are gated/premium and won't stream for free; those are
  filtered out where possible.

## Disclaimer

**Synapz Music is a personal, non-commercial, educational project — not a product
or a service, and not published or distributed to the public.**

- **Not affiliated** with YouTube, Google, Spotify, Audius, Discord, or any music
  label, artist, or rights holder. All trademarks belong to their respective owners.
- **Audius** is used through its public API for legal, full-track streaming.
- The optional **YouTube (`yt-dlp`) helper** extracts audio for **personal, local
  listening only**. Doing so may conflict with YouTube's Terms of Service. You are
  solely responsible for how you use it and for complying with YouTube's ToS,
  `yt-dlp`'s terms, and the copyright laws of your country.
- The baked song lists contain only public **references** (YouTube video IDs,
  titles, artists) — **no audio or copyrighted media files** are stored or
  distributed by this repository.
- Provided **"as is"**, with no warranty and no liability (see [`LICENSE`](LICENSE)).
  Nothing here is legal advice.

## License

Released under the [MIT License](LICENSE). © 2026 crusheR-058.
