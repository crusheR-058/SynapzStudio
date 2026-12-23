// A local, timestamped log of plays — what the recap and the daily mixes are
// built from when there is no account (or no network) to ask.
//
// The totals below (the stats blob in player.tsx) only count: plays per track and
// seconds per day. That can rank a favourite song but cannot say WHEN anything
// was played, which is what "your listening by hour" and "your streak" need. So
// each play is appended here with its time, capped so the log can't grow past a
// few hundred KB of localStorage.

import type { Track } from './types'
import type { PlayEvent } from './cloud'
import { cleanTrack } from '../../core/track'

const KEY = 'synapz:playlog'
const MAX = 1500

/**
 * A track out of this log. A file picked in the browser has no address that
 * cleanTrack accepts, as it is gone after a reload, but it was listened to.
 */
function savedTrack(t: Track | undefined): Track | null {
  if (t?.source !== 'local') return cleanTrack(t)
  const track = cleanTrack({ ...t, streamUrl: 'synapz-file:' }, { local: true })
  return track && { ...track, streamUrl: String(t.streamUrl) }
}

/** `by` is the account that was signed in, since everyone on this device shares the log. */
export type LocalPlay = PlayEvent & { by: string | null }

function read(): LocalPlay[] {
  try {
    const raw = localStorage.getItem(KEY)
    const list = raw ? (JSON.parse(raw) as LocalPlay[]) : []
    if (!Array.isArray(list)) return []
    return list.flatMap((e) => {
      const track = savedTrack(e?.track)
      const by = typeof e.by === 'string' ? e.by : null
      return track ? [{ track, at: Number(e.at) || 0, by }] : []
    })
  } catch {
    return []
  }
}

export function recordPlay(track: Track, by: string | null = null): void {
  try {
    const list = read()
    list.unshift({ track, at: Date.now(), by })
    if (list.length > MAX) list.length = MAX
    localStorage.setItem(KEY, JSON.stringify(list))
  } catch {
    /* quota or private mode — the log is best-effort */
  }
}

/** Newest first. */
export function localPlayEvents(sinceMs = 0): LocalPlay[] {
  const list = read()
  return sinceMs > 0 ? list.filter((e) => e.at >= sinceMs) : list
}

/* ------------------------------------------------------------- totals --- */

export interface PlayTotals {
  listenedSec: number
  totalPlays: number
  uniqueTracks: number
  /** Seconds listened, by day. */
  daily: Record<string, number>
  // Per song, for the songs still remembered. Keys run from the song played
  // longest ago to the latest one.
  plays: Record<string, number>
  tracks: Record<string, Track>
}

const MAX_SONGS = 400
/** The most-played songs are never forgotten, however long ago they were played. */
const KEEP_TOP = 100

/** Rebuild saved totals. Those of older versions held no overall counts. */
export function readTotals(raw: unknown): PlayTotals {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Partial<PlayTotals>
  const counts = s.plays ?? {}
  const plays: Record<string, number> = {}
  const tracks: Record<string, Track> = {}
  for (const [id, t] of Object.entries(s.tracks ?? {})) {
    const track = cleanTrack(t, { local: true })
    if (!track) continue
    tracks[id] = track
    plays[id] = counts[id] || 0
  }
  return {
    listenedSec: s.listenedSec || 0,
    totalPlays: s.totalPlays ?? Object.values(counts).reduce((a, n) => a + n, 0),
    uniqueTracks: s.uniqueTracks ?? Object.keys(counts).length,
    daily: s.daily ?? {},
    plays,
    tracks,
  }
}

/** Count one play, forgetting the song played longest ago when there are too many. */
export function countPlay(s: PlayTotals, track: Track): void {
  s.totalPlays++
  // shortcut: a forgotten song that is played again counts as a new one. Keeping
  // every id would fix that, once the exact number matters.
  if (!s.plays[track.id]) s.uniqueTracks++
  s.plays[track.id] = (s.plays[track.id] || 0) + 1
  delete s.tracks[track.id] // so that it goes back in as the latest
  s.tracks[track.id] = track
  const ids = Object.keys(s.tracks)
  if (ids.length <= MAX_SONGS) return
  const top = ids.slice().sort((a, b) => s.plays[b] - s.plays[a]).slice(0, KEEP_TOP)
  const keep = new Set([...top, track.id])
  const oldest = ids.find((id) => !keep.has(id))
  if (!oldest) return
  delete s.tracks[oldest]
  delete s.plays[oldest]
}
