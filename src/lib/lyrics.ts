import type { Track } from './types'
import { isSameSong, sameArtist, withoutNoise, type Credit } from './songmatch'

export interface SyncedLine {
  time: number // seconds
  text: string
}

export interface Lyrics {
  synced: SyncedLine[] | null
  plain: string | null
  instrumental: boolean
  source: 'lrclib'
}

interface LrclibRow {
  syncedLyrics: string | null
  plainLyrics: string | null
  instrumental: boolean
  artistName: string
  trackName: string
  duration?: number
}

const API = 'https://lrclib.net/api'
const cache = new Map<string, Lyrics | null>()

// YouTube/Audius titles carry a lot of noise ("(Official Video)", "[4K]",
// "| T-Series", "Lyrical", "feat. …"). Strip it so lrclib can match, and return
// the pieces between dashes: ["Queen", "Bohemian Rhapsody"].
function titleParts(raw: string): string[] {
  const clean = raw.replace(/\([^)]*\)|\[[^\]]*\]|\{[^}]*\}/g, ' ').replace(/["'’]/g, '')
  // Only the first piece that says something: after it come " | Artist", " | Movie", etc.
  for (const piece of clean.split(/[|•·]/)) {
    const parts = piece
      .split(/[–—]|\s-+\s|:\s/)
      .map((p) => withoutNoise(p.replace(/\s(feat|ft)\b.*$/i, '').replace(/\s+/g, ' ')))
      .filter(Boolean)
    if (parts.length) return parts
  }
  // A song can be called "Video", or have its whole title in brackets.
  return [raw.trim()]
}

/** The {title, artist} pairs a track's song may be filed under, likeliest first. */
export function lyricsCredits(track: Track): Credit[] {
  const artist = cleanArtist(track.artist)
  const [left, right] = titleParts(track.title)
  if (!right || sameArtist(right, artist)) return [{ title: left, artist }]
  const named = { title: right, artist: left }
  // On anyone else's channel it is either "Artist - Song" or "Song - Film".
  return sameArtist(left, artist) ? [named] : [named, { title: left, artist }]
}

function cleanArtist(raw: string): string {
  return raw
    .replace(/\s*-\s*topic$/i, '')
    .replace(/\bVEVO\b/gi, '')
    .replace(/[|•·].*$/, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function parseLrc(lrc: string): SyncedLine[] {
  const out: SyncedLine[] = []
  for (const rawLine of lrc.split('\n')) {
    const stamps = [...rawLine.matchAll(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g)]
    if (!stamps.length) continue
    const text = rawLine.replace(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g, '').trim()
    for (const m of stamps) {
      const min = parseInt(m[1], 10)
      const sec = parseInt(m[2], 10)
      const frac = m[3] ? parseInt(m[3].padEnd(3, '0').slice(0, 3), 10) / 1000 : 0
      out.push({ time: min * 60 + sec + frac, text })
    }
  }
  out.sort((a, b) => a.time - b.time)
  return out
}

function toLyrics(row: LrclibRow | null): Lyrics | null {
  if (!row) return null
  if (row.instrumental) return { synced: null, plain: null, instrumental: true, source: 'lrclib' }
  const synced = row.syncedLyrics ? parseLrc(row.syncedLyrics) : null
  const plain = row.plainLyrics?.trim() || null
  if ((!synced || !synced.length) && !plain) return null
  return {
    synced: synced && synced.length ? synced : null,
    plain,
    instrumental: false,
    source: 'lrclib',
  }
}

/** Null when lrclib has no such song. Throws when it could not be asked. */
async function getJson<T>(url: string, timeoutMs = 12000): Promise<T | null> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(url, { signal: ctrl.signal })
    if (res.status === 404) return null
    if (!res.ok) throw new Error(`lrclib ${res.status}`)
    return (await res.json()) as T
  } finally {
    clearTimeout(timer)
  }
}

/** The best search result that is this very song, whatever else came back. */
export function pickRow(rows: LrclibRow[], track: Track): LrclibRow | null {
  const same = rows.filter((r) => isSameSong({ title: r.trackName, artist: r.artistName }, track))
  const inTime = same.filter(
    (r) => !r.duration || !track.duration || Math.abs(r.duration - track.duration) <= 10,
  )
  const plain = same.find((r) => r.plainLyrics)
  return (
    inTime.find((r) => r.syncedLyrics) ||
    // Another recording has the same words, but its timing would run off.
    (plain && { ...plain, syncedLyrics: null }) ||
    inTime.find((r) => r.instrumental) ||
    null
  )
}

const asking = new Map<string, Promise<Lyrics | null>>()

/** Fetch the best available lyrics for a track (synced preferred). Cached. */
export function fetchLyrics(track: Track): Promise<Lyrics | null> {
  // The panel and the full-screen player ask at the same moment.
  let job = asking.get(track.id)
  if (!job) {
    job = askForLyrics(track).finally(() => asking.delete(track.id))
    asking.set(track.id, job)
  }
  return job
}

async function askForLyrics(track: Track): Promise<Lyrics | null> {
  if (cache.has(track.id)) return cache.get(track.id)!

  let failed = false
  const ask = <T>(path: string) =>
    getJson<T>(`${API}/${path}`).catch(() => {
      failed = true
      return null
    })

  // 1) Exact get (best, duration-aware match).
  const exact = await Promise.all(
    lyricsCredits(track).map((c) => {
      const params = new URLSearchParams({ artist_name: c.artist, track_name: c.title })
      if (track.duration) params.set('duration', String(Math.round(track.duration)))
      return ask<LrclibRow>(`get?${params.toString()}`)
    }),
  )
  let row = exact.find(Boolean) ?? null

  // 2) Search fallbacks, in parallel. The channel is often a label rather than
  // the artist, so the title is also searched without it.
  if (!row) {
    const title = titleParts(track.title).join(' ')
    const results = await Promise.all(
      [`${title} ${cleanArtist(track.artist)}`, title].map((q) =>
        ask<LrclibRow[]>(`search?q=${encodeURIComponent(q)}`),
      ),
    )
    row = pickRow(results.flatMap((rows) => rows ?? []), track)
  }

  const result = toLyrics(row)
  // "No lyrics" is worth remembering only when lrclib said so.
  if (result || !failed) cache.set(track.id, result)
  return result
}

/* ----------------------------------------------------- romanization (Hindi) */

const DV_VOWEL: Record<string, string> = {
  अ: 'a', आ: 'aa', इ: 'i', ई: 'ii', उ: 'u', ऊ: 'uu', ऋ: 'ri',
  ए: 'e', ऐ: 'ai', ओ: 'o', औ: 'au', ऑ: 'o', ऍ: 'e',
}
const DV_CONS: Record<string, string> = {
  क: 'k', ख: 'kh', ग: 'g', घ: 'gh', ङ: 'n', च: 'ch', छ: 'chh', ज: 'j', झ: 'jh', ञ: 'n',
  ट: 't', ठ: 'th', ड: 'd', ढ: 'dh', ण: 'n', त: 't', थ: 'th', द: 'd', ध: 'dh', न: 'n',
  प: 'p', फ: 'ph', ब: 'b', भ: 'bh', म: 'm', य: 'y', र: 'r', ल: 'l', व: 'v', श: 'sh',
  ष: 'sh', स: 's', ह: 'h', ळ: 'l',
}
const DV_MATRA: Record<string, string> = {
  'ा': 'aa', 'ि': 'i', 'ी': 'ii', 'ु': 'u', 'ू': 'uu', 'ृ': 'ri',
  'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ॉ': 'o',
}
const DV_SIGN: Record<string, string> = { 'ं': 'n', 'ः': 'h', 'ँ': 'n' }
const DV_NUKTA: Record<string, string> = { ज: 'z', ड: 'r', ढ: 'rh', फ: 'f', क: 'q', ख: 'kh', ग: 'gh' }
const DV_DIGIT: Record<string, string> = {
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4', '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
}
const VIRAMA = '्'
const NUKTA = '़'

export function hasDevanagari(s: string): boolean {
  return /[ऀ-ॿ]/.test(s)
}

/**
 * Best-effort Devanagari → Latin transliteration so non-Hindi readers can sing
 * along. Not linguistically perfect (schwa-deletion is heuristic), but readable.
 * Leaves non-Devanagari text untouched. Never throws.
 */
export function romanize(input: string): string {
  return input.replace(/[ऀ-ॿ]+/g, romanizeRun)
}

function romanizeRun(run: string): string {
  // NFD splits the one-character ड़, ज़, फ़… into the letter and its nukta.
  const chars = [...run.normalize('NFD')]
  let out = ''
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]
    if (DV_CONS[ch]) {
      let base = DV_CONS[ch]
      // consonant + nukta (foreign sounds: z, f, q…)
      if (chars[i + 1] === NUKTA) {
        base = DV_NUKTA[ch] || base
        i++
      }
      const nxt = chars[i + 1]
      if (nxt && DV_MATRA[nxt]) {
        out += base + DV_MATRA[nxt]
        i++
      } else if (nxt === VIRAMA) {
        out += base
        i++
      } else {
        out += base + 'a'
      }
    } else if (DV_VOWEL[ch]) {
      out += DV_VOWEL[ch]
    } else if (DV_SIGN[ch]) {
      out += DV_SIGN[ch]
    } else if (DV_DIGIT[ch]) {
      out += DV_DIGIT[ch]
    } else if (ch === VIRAMA || ch === NUKTA || ch === 'ऽ') {
      /* skip standalone marks */
    } else {
      out += ch
    }
  }
  // light schwa-deletion: drop a trailing inherent 'a' at word ends
  return out.replace(/([bcdfghjklmnpqrstvwxz])a\b/g, '$1')
}

/** Index of the active synced line for a given playback time. -1 if none yet. */
export function activeLineIndex(lines: SyncedLine[], time: number): number {
  let lo = 0
  let hi = lines.length - 1
  let ans = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (lines[mid].time <= time + 0.25) {
      ans = mid
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  return ans
}
