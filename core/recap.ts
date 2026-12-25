// Listening recap ("Wrapped") — turns a list of play events into the numbers
// the Recap view shows.
//
// Pure functions over PlayEvent[]; where the events come from (cloud history
// for a signed-in user, the local play log otherwise) is the view's business.

import type { Track } from './types'
import type { PlayEvent } from './cloud'

export type RecapPeriod = 'month' | 'year' | 'all'

export const PERIODS: { key: RecapPeriod; label: string }[] = [
  { key: 'month', label: 'This month' },
  { key: 'year', label: 'This year' },
  { key: 'all', label: 'All time' },
]

export function periodStart(p: RecapPeriod, now = new Date()): number {
  if (p === 'month') return new Date(now.getFullYear(), now.getMonth(), 1).getTime()
  if (p === 'year') return new Date(now.getFullYear(), 0, 1).getTime()
  return 0
}

export function periodTitle(p: RecapPeriod, now = new Date()): string {
  if (p === 'month') return now.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
  if (p === 'year') return String(now.getFullYear())
  return 'All time'
}

export interface Recap {
  plays: number
  /**
   * Estimated, not measured: play_history records that a track STARTED, not how
   * long it ran, so this is the sum of track lengths. A skipped song counts in
   * full, which is why the UI labels it "about".
   */
  minutes: number
  uniqueTracks: number
  uniqueArtists: number
  topTracks: { track: Track; count: number }[]
  topArtists: { artist: string; count: number; artwork: string }[]
  /** Plays per hour of day, 24 buckets, local time. */
  byHour: number[]
  peakHour: number
  /** Distinct calendar days with at least one play. */
  activeDays: number
  /** Longest run of consecutive listening days that reaches into the period. */
  longestStreak: number
  /** Run of consecutive days ending today (or yesterday). */
  currentStreak: number
  persona: { title: string; blurb: string }
}

export const dayNum = (ms: number) => {
  const d = new Date(ms)
  // The local calendar date, counted as if in UTC: local midnights aren't
  // always 24 hours apart, UTC ones are.
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000
}

// Long-form uploads (podcasts, 1h mixes) would swamp the minutes estimate.
const MAX_COUNTED_SEC = 15 * 60
// A local file's length isn't known when its play is logged (there is no tag
// reader), so it is counted as a typical song instead of as zero.
const UNKNOWN_SEC = 210

function personaFor(byHour: number[], plays: number, uniqueTracks: number) {
  if (!plays) return { title: 'Just getting started', blurb: 'Play a few songs and this fills in.' }
  const slice = (from: number, to: number) => {
    let n = 0
    for (let h = from; h < to; h++) n += byHour[h]
    return n / plays
  }
  const night = slice(22, 24) + slice(0, 5)
  const morning = slice(5, 11)
  const repeatRate = 1 - uniqueTracks / plays
  if (night > 0.4)
    return { title: 'Night Owl', blurb: 'Most of your listening happens after the lights go out.' }
  if (morning > 0.4)
    return { title: 'Early Bird', blurb: 'You start the day with the volume already up.' }
  if (repeatRate > 0.6)
    return { title: 'On Repeat', blurb: 'When you find a song you love, you really commit.' }
  if (repeatRate < 0.15 && plays > 20)
    return { title: 'Explorer', blurb: 'Almost everything you played was something new.' }
  return { title: 'All-Rounder', blurb: 'A bit of everything, at every hour of the day.' }
}

/**
 * Totals for the plays since `since`. Pass every play all the same: a streak
 * doesn't start over with the month.
 */
export function buildRecap(events: PlayEvent[], since = 0, now = Date.now()): Recap {
  const trackAgg = new Map<string, { track: Track; count: number }>()
  const artistAgg = new Map<string, { artist: string; count: number; artwork: string }>()
  const byHour = new Array<number>(24).fill(0)
  const days = new Set<number>()
  let seconds = 0

  for (const e of events) {
    const t = e.track
    if (!t?.id) continue
    if (e.at) days.add(dayNum(e.at))
    if (e.at < since) continue
    const cur = trackAgg.get(t.id)
    if (cur) cur.count++
    else trackAgg.set(t.id, { track: t, count: 1 })

    const artist = (t.artist || '').trim()
    if (artist) {
      const a = artistAgg.get(artist)
      if (a) a.count++
      else artistAgg.set(artist, { artist, count: 1, artwork: t.artwork || '' })
    }
    seconds += Math.min(t.duration || UNKNOWN_SEC, MAX_COUNTED_SEC)
    if (e.at) byHour[new Date(e.at).getHours()]++
  }

  const sortedDays = [...days].sort((a, b) => a - b)
  const firstDay = dayNum(since)
  let longest = 0
  let run = 0
  let prev = NaN
  for (const d of sortedDays) {
    run = d === prev + 1 ? run + 1 : 1
    if (run > longest && d >= firstDay) longest = run
    prev = d
  }
  // The current streak survives until a full day is missed, so a streak that
  // ran through yesterday still counts before today's first play.
  const today = dayNum(now)
  let current = 0
  let cursor = days.has(today) ? today : today - 1
  while (days.has(cursor)) {
    current++
    cursor--
  }

  const plays = [...trackAgg.values()].reduce((n, x) => n + x.count, 0)
  let peakHour = 0
  for (let h = 1; h < 24; h++) if (byHour[h] > byHour[peakHour]) peakHour = h

  return {
    plays,
    minutes: Math.round(seconds / 60),
    uniqueTracks: trackAgg.size,
    uniqueArtists: artistAgg.size,
    topTracks: [...trackAgg.values()].sort((a, b) => b.count - a.count).slice(0, 10),
    topArtists: [...artistAgg.values()].sort((a, b) => b.count - a.count).slice(0, 10),
    byHour,
    peakHour,
    activeDays: sortedDays.filter((d) => d >= firstDay).length,
    longestStreak: longest,
    currentStreak: current,
    persona: personaFor(byHour, plays, trackAgg.size),
  }
}

/** The month in one line, for the tile on Home. */
export function monthLine({ uniqueTracks: n, minutes }: Recap): string {
  if (!n) return 'Your month in music'
  const time = minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`
  return `${n} song${n === 1 ? '' : 's'}, about ${time} this month`
}

export function fmtHour(h: number): string {
  const d = new Date()
  d.setHours(h, 0, 0, 0)
  return d.toLocaleTimeString(undefined, { hour: 'numeric' })
}
