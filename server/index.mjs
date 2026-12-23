import express from 'express'
import { execFile } from 'node:child_process'
import path from 'node:path'
import fs from 'node:fs'
import os from 'node:os'

// Load .env locally so SPOTIFY_CLIENT_ID/SECRET are available to this dev
// server. Node 20.6+/24 built-in — no dotenv dependency.
// (On Vercel, env vars come from the project settings, so this is a no-op there.)
try {
  process.loadEnvFile()
} catch {
  /* no .env file — fine */
}
import { importSpotify, SpotifyError } from '../lib/spotify.mjs'

/**
 * Backend for `npm run dev` — Spotify playlist import (shared with the Vercel
 * function via lib/spotify.mjs) plus the keyless YouTube search via yt-dlp
 * (which only runs locally — on Vercel the frontend uses the YouTube Data API
 * instead). The desktop app has the same routes in Rust (src-tauri/src/server.rs).
 */

const PORT = process.env.PORT || 8787
const YTDLP = path.resolve('bin', process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp')

// yt-dlp.exe unpacks itself and starts a second process that does the work.
// Killing only the first leaves that one running.
function killTree(child) {
  if (process.platform !== 'win32') return child.kill()
  execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, (err) => {
    if (err) child.kill()
  })
}

function ytdlp(args, timeout = 25000) {
  return new Promise((resolve, reject) => {
    // It unpacks into the temp folder and can't tidy up after being killed, so each
    // run gets a folder of its own that is always removed.
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synapz-yt-'))
    const child = execFile(
      YTDLP,
      // Short network limits, so it mostly gives up by itself before the timeout.
      ['--socket-timeout', '10', '--extractor-retries', '1', ...args],
      {
        maxBuffer: 1024 * 1024 * 24,
        windowsHide: true,
        env: { ...process.env, TMP: tmp, TEMP: tmp, TMPDIR: tmp },
      },
      (err, stdout, stderr) => {
        clearTimeout(timer)
        fs.rm(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }, () => {})
        if (err) reject(new Error(stderr?.toString() || err.message))
        else resolve(stdout.toString())
      },
    )
    const timer = setTimeout(() => {
      killTree(child)
      reject(new Error('yt-dlp timed out'))
    }, timeout)
  })
}

// Every lookup is a whole process, so only a few run at once and the line behind
// them is limited too.
const MAX_RUNNING = 4
const MAX_WAITING = 40
let running = 0
const waiting = []

async function run(args) {
  if (running < MAX_RUNNING) running++
  else if (waiting.length < MAX_WAITING) await new Promise((go) => waiting.push(go))
  else throw new Error('Too many searches at once')
  try {
    return await ytdlp(args)
  } finally {
    // Hand the slot straight to the next in line, or give it back.
    const next = waiting.shift()
    if (next) next()
    else running--
  }
}

const app = express()

// A web page can't read our replies, but its requests still start work here, and
// a domain name pointed at 127.0.0.1 would even count as same-origin. So the Host
// must be ours, and only our own pages may call the API.
app.use((req, res, next) => {
  const { host, origin } = req.headers
  const port = req.socket.localPort
  if (host !== `localhost:${port}` && host !== `127.0.0.1:${port}`) return res.sendStatus(403)
  if (/^\/(api|yt)\//i.test(req.path)) {
    const site = req.headers['sec-fetch-site'] || 'none'
    if (site !== 'same-origin' && site !== 'none') return res.sendStatus(403)
    if (origin && origin !== `http://${host}`) return res.sendStatus(403)
  }
  next()
})

// --- spotify playlist import (Client-Credentials; reads public playlists) ---
app.get('/api/spotify/playlist', async (req, res) => {
  const url = String(req.query.url || '')
  if (!url) return res.status(400).json({ error: 'Missing ?url' })
  try {
    res.json(await importSpotify(url))
  } catch (e) {
    const code = e instanceof SpotifyError ? e.code : 'UNKNOWN'
    if (code === 'NOT_CONFIGURED')
      return res
        .status(501)
        .json({ error: 'Spotify import isn’t set up — add SPOTIFY_CLIENT_ID & SPOTIFY_CLIENT_SECRET.' })
    if (code === 'BAD_URL') return res.status(400).json({ error: 'That isn’t a Spotify link.' })
    if (code === 'NOT_FOUND') return res.status(404).json({ error: 'Playlist not found — is it public?' })
    res.status(502).json({ error: 'Couldn’t read that playlist (make sure it’s public).' })
  }
})

// --- keyless youtube search (yt-dlp) — LOCAL DEV ONLY -------------------
app.get('/yt/search', async (req, res) => {
  const q = String(req.query.q || '').trim()
  if (!q) return res.json([])
  const n = Math.min(50, Math.max(1, parseInt(String(req.query.n || '20'), 10) || 20))
  try {
    const out = await run([
      '--flat-playlist',
      '-J',
      '--no-warnings',
      '--ignore-config',
      `ytsearch${n}:${q}`,
    ])
    const data = JSON.parse(out)
    const items = (data.entries || []).filter(Boolean).map((e) => ({
      id: e.id,
      title: e.title || 'Untitled',
      uploader: (e.uploader || e.channel || 'YouTube').replace(/\s*-\s*Topic$/, ''),
      duration: e.duration || 0,
      views: e.view_count || 0,
      thumb:
        e.thumbnails && e.thumbnails.length
          ? e.thumbnails[e.thumbnails.length - 1].url
          : `https://i.ytimg.com/vi/${e.id}/hqdefault.jpg`,
    }))
    res.json(items)
  } catch (err) {
    res.status(500).json({ error: String(err?.message || err) })
  }
})

// --- youtube "mix" for one song (yt-dlp) — the song-radio source ----------
// YouTube builds an endless related-songs playlist for any video, addressed as
// list=RD<videoId>. The Data API won't return these, so this exists only where
// yt-dlp does (dev and the desktop app); the hosted site has no such route and
// the client falls back to its other recommendation sources.
app.get('/yt/mix', async (req, res) => {
  const id = String(req.query.id || '')
  // The id goes into a URL handed to yt-dlp, so accept only a real video id.
  if (!/^[\w-]{6,20}$/.test(id)) return res.json([])
  try {
    const out = await run([
      '--flat-playlist',
      '-J',
      '--no-warnings',
      '--ignore-config',
      '--playlist-end',
      '40',
      `https://www.youtube.com/watch?v=${id}&list=RD${id}`,
    ])
    const data = JSON.parse(out)
    const items = (data.entries || []).filter((e) => e && e.id).map((e) => ({
      id: e.id,
      title: e.title || 'Untitled',
      uploader: (e.uploader || e.channel || 'YouTube').replace(/\s*-\s*Topic$/, ''),
      duration: e.duration || 0,
      views: e.view_count || 0,
      thumb: `https://i.ytimg.com/vi/${e.id}/hqdefault.jpg`,
    }))
    res.json(items)
  } catch (err) {
    res.status(500).json({ error: String(err?.message || err) })
  }
})

app.get('/api/health', (_req, res) => res.json({ ok: true, runtime: 'local' }))

// Loopback only: nothing else on the network may reach this server.
app.listen(PORT, '127.0.0.1', () => {
  console.log(`[synapz-api] listening on http://localhost:${PORT}`)
})
