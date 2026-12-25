# Synapz Mobile

The Android app, in React Native with Expo. Shares its logic with the web and desktop
apps through `../core` — same types, same Supabase access, same Listen Along wire
protocol, same lyrics and song colours.

## Run it

```bash
cd mobile
npm install
cp .env.example .env        # add your Supabase URL + anon key
npx expo run:android        # needs the Android SDK and a phone or emulator
```

The app plays music without the `.env` values; it just can't sign in. **Expo Go will
not work**: background playback and the lock-screen controls need native settings that
only a build of this app has.

## Build the app people install

```bash
ANDROID_KEYSTORE_FILE=… ANDROID_KEYSTORE_PASSWORD=… npm run apk
```

makes `Synapz-Music.apk`, signed and ready to open on a phone (Android 7 or later). The
release workflow runs the same command and puts the file on the GitHub release, where
the website's **Get the app** link points and Home looks for newer versions
(`src/lib/update.ts`).

The key file is not in the repository. To make one for your own builds:

```bash
keytool -genkeypair -keystore android-release.jks -storetype PKCS12 -alias synapz \
  -keyalg RSA -keysize 4096 -validity 20000 -dname "CN=Synapz Music"
```

Android only installs an update over an app signed with the same key, so keep that file
and its password. The version comes from the `package.json` of the repository
(`app.config.js`). Releases count on from there, so a phone with a newer one refuses an
app you built yourself until you raise that version.

The `android/` folder is generated from `app.json` on every build. Change `app.json`,
not that folder.

On Windows, keep the repository in a short folder such as `D:\SynapzStudio`. The build
makes paths that are 200 characters longer than its own, and Windows stops at 260.

## How playback works

Two engines behind one queue, chosen per track:

| Source | Engine | Background | Lock screen |
|---|---|---|---|
| Audius | expo-audio | yes | yes |
| YouTube | embed, video visible | **no** | no |

YouTube tracks play only with the video on screen and pause when you leave the
app. That is not a limitation to route around: the embed's terms forbid
background and audio-only playback, and Play review looks for exactly this.
Never port the yt-dlp path from the desktop app to mobile.

The video is mounted once, over the navigator (`src/lib/VideoHost.tsx`). It is the
picture in the mini player, and the player screen pulls it into its own.

## How it looks

The app takes its colours from the picture of the song on show, like the web app.
`src/lib/songLight.tsx` decides which song that is and hands out the colours:

- `useColor()` gives the current colours, `useShown()` the scene the song is in.
- `themed((color) => ({ … }))` is `StyleSheet.create` for styles that follow them.
- `<Screen>` is the background every screen stands in; `<Picture>` shows a song's
  picture in a box of any shape.

Home shows the same songs as the website's. Both take them from `core/picks.ts`,
`core/moods.ts` and `core/mixes.ts`.

Sizes and typefaces are in `src/ui/theme.ts`. The typeface is Anek Devanagari
(`assets/fonts`, under the Open Font License), cut from the variable font to the four
styles in use. The original counts `·` and eight more characters as accents, so they take
no room; these files give them back their width.

## Catalogue

12,759 tracks are served as JSON from the web app, not bundled:

```bash
npm run catalog     # from the repo root — writes public/catalog/*.json
```

This runs automatically as part of `npm run build`, locally and on Vercel. Metro
has no dynamic `import()`, so bundling the catalogue would put 1.2 MB of
JavaScript in the APK and charge it on every cold start. Served and cached to
disk, the first launch fetches ~425 KB gzipped and every launch after that reads
from disk — including offline. It also means new music ships without a new version
of the app.

## Sharing code with web and desktop

Import shared modules through `@core/*`, aliased in **both** `metro.config.js`
and `tsconfig.json`. Metro is what resolves at runtime; tsconfig only satisfies
the typechecker. If you add an alias, add it to both or you will get a build that
typechecks and won't bundle.

`core/` never reads `import.meta.env` (Vite-only, a syntax error under Metro) and
never constructs a Supabase client. Both are injected by `src/lib/supabase.ts`,
which is imported for its side effect at the top of `src/app/_layout.tsx`.

## Google Play

Not published there. [`STORE.md`](STORE.md) has the listing and the forms for if it
ever is.
