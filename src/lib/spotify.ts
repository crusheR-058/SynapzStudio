import type { Track } from './types'
import { searchYT, searchYouTubeLocal } from './youtube'
import { searchTracks } from './audius'
import { apiUrl } from './apiBase'
import { isDesktop } from './discord'
import { BOLLYWOOD_TRACKS } from './bollywood'
import { HOLLYWOOD_TRACKS } from './hollywood'
import { STATION_TRACKS } from './stations'
import { loadIndianCatalog } from './indianCatalog'
import { isSameSong, plain, songTitle } from './songmatch'

export interface SpotifyTrackRef {
  title: string
  artist: string
  durationMs: number
}

export interface SpotifyImport {
  kind: 'playlist' | 'album' | 'track'
  name: string
  image: string
  total: number
  /** Spotify listed only the first songs, and `total` may not know the rest. */
  truncated?: boolean
  tracks: SpotifyTrackRef[]
}

/** Detect a Spotify playlist/album/track link (URL or spotify: URI). */
export function parseSpotifyUrl(input: string): { type: string; id: string } | null {
  const s = (input || '').trim()
  let m = s.match(/open\.spotify\.com\/(?:intl-[a-z]+\/)?(playlist|album|track)\/([A-Za-z0-9]+)/i)
  if (m) return { type: m[1].toLowerCase(), id: m[2] }
  m = s.match(/spotify:(playlist|album|track):([A-Za-z0-9]+)/i)
  if (m) return { type: m[1].toLowerCase(), id: m[2] }
  return null
}

export const isSpotifyUrl = (s: string): boolean => !!parseSpotifyUrl(s)

// One search costs 101 of the 10,000 YouTube units a day that everyone on the
// site shares, so a single import may spend about a quarter of them.
const MAX_SEARCHES = 25
let searchesLeft = MAX_SEARCHES

/** Ask our server to read the playlist's track list (titles + artists). */
export async function fetchSpotifyImport(url: string): Promise<SpotifyImport> {
  searchesLeft = MAX_SEARCHES
  const res = await fetch(apiUrl(`/api/spotify/playlist?url=${encodeURIComponent(url)}`))
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(body.error || `Import failed (${res.status})`)
  }
  return res.json()
}

// A cover or a remix carries the right title and artist too, but isn't the song.
const VARIANT =
  /\b(?:cover|karaoke|instrumental|remix|mashup|slowed|reverb|lo-?fi|live|unplugged|acoustic|nightcore)\b/g
const variant = (title: string) => [...new Set(title.toLowerCase().match(VARIANT))].sort().join()

/** Is this result really the song on the playlist, not just what the search put first? */
export function looksLikeMatch(ref: SpotifyTrackRef, cand: Track): boolean {
  // duration within 25s when both known
  const durOk =
    !ref.durationMs || !cand.duration || Math.abs(cand.duration - ref.durationMs / 1000) <= 25
  return durOk && variant(ref.title) === variant(cand.title) && isSameSong(ref, cand)
}

let catalogue: { text: string; track: Track }[] = []

/** Built-in songs whose title contains this one. Costs no search. */
async function fromCatalogue(ref: SpotifyTrackRef): Promise<Track[]> {
  // The Indian catalogue is downloaded on demand; the others still help without it.
  const indian = await loadIndianCatalog().then((m) => m.INDIAN_TRACKS, () => [])
  const all: Track[] = [...BOLLYWOOD_TRACKS, ...HOLLYWOOD_TRACKS, ...STATION_TRACKS, ...indian]
  if (catalogue.length !== all.length)
    catalogue = all.map((track) => ({ text: plain(track.title), track }))
  const title = songTitle(ref.title)
  return catalogue.filter((c) => c.text.includes(title)).map((c) => c.track)
}

async function fromYouTube(ref: SpotifyTrackRef): Promise<Track[]> {
  const q = `${ref.title} ${ref.artist}`
  if (isDesktop()) {
    // The bundled helper searches without spending any quota.
    try {
      return await searchYouTubeLocal(q, { maxSec: 60 * 30 })
    } catch {
      /* the helper is broken or out of date */
    }
  }
  if (searchesLeft <= 0) return []
  searchesLeft--
  return searchYT(q)
}

/**
 * Resolve one Spotify track to a playable Track from our own sources: the
 * built-in catalogues, then YouTube (has basically everything incl. Bollywood),
 * then Audius. Null when none of them has this very song.
 */
export async function resolveTrack(ref: SpotifyTrackRef): Promise<Track | null> {
  if (!ref.title.trim()) return null
  const sources = [fromCatalogue, fromYouTube, () => searchTracks(`${ref.title} ${ref.artist}`)]
  for (const source of sources) {
    try {
      const hit = (await source(ref)).find((t) => looksLikeMatch(ref, t))
      if (hit) return hit
    } catch {
      /* try the next one */
    }
  }
  return null
}
