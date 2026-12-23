# Deploying Synapz Music to Vercel

The app is a static Vite frontend + two small **serverless functions** in `/api`
(YouTube search and Spotify playlist import). Accounts and synced data live in
**Supabase**, which the browser talks to directly. `yt-dlp` runs only locally and
in the desktop app; on Vercel, YouTube search uses the **Data API**.

## What runs where

| Piece | Local dev (`npm run dev`) | Vercel (production) |
| --- | --- | --- |
| Frontend | Vite dev server `:5173` | static build in `dist/` |
| YouTube search | yt-dlp via Express `server/index.mjs` `:8787` (keyless, unlimited), or the Data API if you set a key | YouTube **Data API** (your key), `api/yt/search.mjs` |
| Spotify import | same Express server | `api/spotify/playlist.mjs` |
| Sign-in + cloud sync | Supabase | Supabase |
| Music (Audius) | direct from browser | direct from browser |

## One-time deploy (run these locally)

The Vercel CLI is already installed. From `c:\SynapzStudio`:

```bash
# 1. Log in (opens your browser — only you can do this)
vercel login

# 2. Link & create the project (accept the Vite defaults it detects).
#    When it asks the project name, use a lowercase name like: synapz-music
#    (the folder name "SynapzStudio" is rejected — names must be lowercase).
vercel link

# 3. Add the three environment variables (to Production + Preview + Development).
#    VITE_* are read at BUILD time by Vite, so redeploy after changing one.
vercel env add VITE_SUPABASE_URL
#   https://<your-ref>.supabase.co — from the setup in SUPABASE.md
vercel env add VITE_SUPABASE_ANON_KEY
#   the public "anon" key, never the service_role key
vercel env add VITE_YOUTUBE_API_KEY
#   paste your YouTube Data API v3 key

# 4. Deploy to production
vercel --prod
```

Vercel prints your URL, e.g. `https://synapz-music.vercel.app`.

Without the Supabase variables the site still plays music, but sign-in, cloud
sync, Friends and Listen Along are off. Optional: `SPOTIFY_CLIENT_ID` and
`SPOTIFY_CLIENT_SECRET` (importing more than a playlist's first 100 songs) and
`VITE_LASTFM_API_KEY` / `VITE_LASTFM_API_SECRET` — see
[`.env.example`](.env.example).

The CLI uploads your working folder and doesn't read `.gitignore`: whatever must
stay on your machine, like `.env`, has to be listed in
[`.vercelignore`](.vercelignore).

## Auto-deploy on save (continuous deploy)

Leave this running in a terminal while you work — it watches `src/`, `core/`,
`api/`, `lib/`, `public/` + the root config files and runs `vercel --prod` a few
seconds after you stop editing:

```bash
npm run deploy:watch
```

- Debounced (default 8s after your last save) so it deploys once per editing
  burst, not per keystroke. Tune with `DEPLOY_DEBOUNCE_MS` (ms).
- Saves made *during* a deploy are queued, so nothing is missed.
- Each change goes live at https://synapz-music.vercel.app in ~20–40s.
- Stop with Ctrl+C. Heads-up: every burst is a real deploy, and the Hobby plan
  allows 100 deploys/day — so run it while actively working, not 24/7.

## After the first deploy — two updates

Both use your final Vercel domain (swap in yours):

1. **Supabase** (so Google login returns to the live site)
   → Authentication → URL Configuration → **Site URL** and **Redirect URLs** →
   add `https://YOUR-APP.vercel.app` → Save. The full list is in
   [`SUPABASE.md`](SUPABASE.md), step 3.

2. **YouTube Data API key** (so search works on the live site)
   → Google Cloud Console → Credentials → your API key → **Application
   restrictions → Websites** → add `https://YOUR-APP.vercel.app/*` → Save.

(Allow ~1–2 min for Google to propagate, then hard-refresh the site.)

## Notes / trade-offs

- **Search quota:** production search uses the YouTube Data API (~100 searches/
  day on the free tier, shared by everyone). Repeated searches are cached, and
  `api/yt/search.mjs` limits how many new ones each visitor can make. Audius is
  keyless and unlimited; it always works.
- Re-deploy anytime with `vercel --prod` (or push to a connected Git repo).
