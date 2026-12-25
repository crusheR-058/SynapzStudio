// "Made for you" — auto-playlists built from what this person actually plays.
//
// Everything here is computed on the device from three inputs: the play events
// (cloud history or the local log), liked songs, and the two catalogues, which
// are there already. Building the shelf therefore costs no network and
// no YouTube quota. An artist mix that comes out thin names a search it could be
// topped up with (`fill`), and the Mix view runs that only when the mix is
// actually opened.
//
// Mixes are stable for a day: they are built from the plays up to last midnight
// and shuffled by the date, so "Daily Mix 1" is the same list every time you
// open it today and a new one tomorrow.

import type { Track } from './types'
import type { PlayEvent } from './cloud'
import { artistNames } from './songmatch'

export type Catalogue = Record<'bollywood' | 'hollywood', Track[]>

export interface Mix {
  id: string
  name: string
  blurb: string
  tracks: Track[]
  /** Up to four artworks for the tile's collage. */
  art: string[]
  /** A search that would add more of the same, if the mix is short. */
  fill?: string
}

const MIX_SIZE = 40
const DAY = 86_400_000

// Small, fast, deterministic hash (one step of mulberry32) — enough for a daily shuffle.
function hash(seed: string): number {
  let h = 1779033703 ^ seed.length
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353)
    h = (h << 13) | (h >>> 19)
  }
  const a = (h + 0x6d2b79f5) | 0
  let t = Math.imul(a ^ (a >>> 15), 1 | a)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return (t ^ (t >>> 14)) >>> 0
}

/**
 * Shuffle by a number each song gets from the seed and its own id. A song
 * joining or leaving the list then doesn't move the others.
 */
function shuffle(tracks: Track[], seed: string): Track[] {
  return tracks
    .map((t) => ({ t, n: hash(`${seed}:${t.id}`) }))
    .sort((a, b) => a.n - b.n)
    .map((x) => x.t)
}

function unique(tracks: Track[]): Track[] {
  const seen = new Set<string>()
  return tracks.filter((t) => t?.id && !seen.has(t.id) && seen.add(t.id))
}

// The picture of a lyric or audio upload is a page of text: those come last.
const isText = (t: Track) => /lyric|audio|visuali[sz]er/i.test(t.title)
const artOf = (tracks: Track[]) =>
  unique(tracks)
    .sort((a, b) => Number(isText(a)) - Number(isText(b)))
    .map((t) => t.artwork)
    .filter(Boolean)
    .slice(0, 4)

const catalogNames = new Map<string, string[]>()
const namesIn = (credit: string) => {
  let names = catalogNames.get(credit)
  if (!names) catalogNames.set(credit, (names = artistNames(credit)))
  return names
}

/**
 * Catalog tracks crediting this artist. Compared name by name, because credits
 * are messy: the catalog says "Arijit Singh, Shreya Ghoshal" where history says
 * "Arijit Singh". Never by part of a name: "Alessia Cara" contains "Sia".
 */
export function catalogBy({ bollywood, hollywood }: Catalogue, artist: string): Track[] {
  const names = artistNames(artist)
  const hit = (t: Track) => namesIn(t.artist).some((n) => names.includes(n))
  return [...bollywood.filter(hit), ...hollywood.filter(hit)]
}

// Local files only mean something on the machine they live on, and their
// "artist" is a guess from the filename — keep them out of generated mixes.
// Live stations never end, so nothing after one would ever play.
const mixable = (t: Track) => !!t?.id && t.source !== 'local' && !t.id.startsWith('radio:')

/** What a day's mixes are made from: its name, for the shuffling, and the plays before it. */
function upTo(now: Date, events: PlayEvent[]) {
  const [y, m, d] = [now.getFullYear(), now.getMonth(), now.getDate()]
  const midnight = new Date(y, m, d).getTime()
  return {
    day: `${y}-${m + 1}-${d}`,
    midnight,
    plays: events.filter((e) => mixable(e.track) && e.at < midnight),
  }
}

/**
 * Catalog songs you have never played, leaning towards the side of the catalog
 * you actually listen to. Also what a brand-new listener sees.
 */
export function discoveryMix(
  { bollywood, hollywood }: Catalogue,
  events: PlayEvent[],
  now = new Date(),
): Mix | null {
  const { day, plays } = upTo(now, events)
  const played = new Set(plays.map((e) => e.track.id))
  const hindiIds = new Set(bollywood.map((t) => t.id))
  const englishIds = new Set(hollywood.map((t) => t.id))
  const leanHindi =
    plays.filter((e) => hindiIds.has(e.track.id)).length >=
    plays.filter((e) => englishIds.has(e.track.id)).length
  const fresh = (list: Track[]) =>
    shuffle(list.filter((t) => !played.has(t.id)), `${day}:fresh`)
  const major = fresh(leanHindi ? bollywood : hollywood).slice(0, 28)
  const minor = fresh(leanHindi ? hollywood : bollywood).slice(0, 12)
  const tracks = shuffle(unique([...major, ...minor]), `${day}:discover`)
  if (tracks.length < 6) return null
  return {
    id: 'discover',
    name: 'Discovery Mix',
    blurb: plays.length ? 'Songs you haven’t played yet' : 'A fresh pick to get you started',
    tracks,
    art: artOf(tracks),
  }
}

export function buildMixes(
  catalogue: Catalogue,
  events: PlayEvent[],
  liked: Track[],
  now = new Date(),
): Mix[] {
  const { day, midnight, plays } = upTo(now, events)
  const mixes: Mix[] = []

  const count = new Map<string, number>()
  const lastAt = new Map<string, number>()
  const byId = new Map<string, Track>()
  const artistPlays = new Map<string, number>()
  const artistTracks = new Map<string, Track[]>()
  for (const e of plays) {
    const t = e.track
    count.set(t.id, (count.get(t.id) || 0) + 1)
    if ((lastAt.get(t.id) || 0) < e.at) lastAt.set(t.id, e.at)
    byId.set(t.id, t)
    const artist = (t.artist || '').trim()
    if (artist) {
      artistPlays.set(artist, (artistPlays.get(artist) || 0) + 1)
      const list = artistTracks.get(artist)
      if (list) list.push(t)
      else artistTracks.set(artist, [t])
    }
  }
  const played = new Set(byId.keys())

  // Daily mixes: the top artists, two to a mix.
  const topArtists = [...artistPlays.entries()]
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([a]) => a)
  for (let i = 0; i < topArtists.length; i += 2) {
    const pair = topArtists.slice(i, i + 2)
    const n = i / 2 + 1
    const own = unique(pair.flatMap((a) => artistTracks.get(a) || []))
    const more = unique(pair.flatMap((a) => catalogBy(catalogue, a))).filter(
      (t) => !own.some((o) => o.id === t.id),
    )
    const some = shuffle(more, `${day}:more:${n}`).slice(0, MIX_SIZE)
    const tracks = shuffle([...own, ...some], `${day}:daily:${n}`).slice(0, MIX_SIZE)
    if (tracks.length < 4) continue
    mixes.push({
      id: `daily-${n}`,
      name: `Daily Mix ${n}`,
      blurb: `${pair.join(', ')} and more`,
      tracks,
      art: artOf(tracks),
      fill: tracks.length < 15 ? `${pair[0]} songs` : undefined,
    })
  }

  // On Repeat: what has been played most over the last month.
  const recentCount = new Map<string, number>()
  for (const e of plays) {
    if (midnight - e.at <= 30 * DAY)
      recentCount.set(e.track.id, (recentCount.get(e.track.id) || 0) + 1)
  }
  const onRepeat = [...recentCount.entries()]
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 30)
    .map(([id]) => byId.get(id)!)
  if (onRepeat.length >= 4) {
    mixes.push({
      id: 'on-repeat',
      name: 'On Repeat',
      blurb: 'The songs you can’t stop playing',
      tracks: onRepeat,
      art: artOf(onRepeat),
    })
  }

  // Rediscover: songs you liked or kept returning to, then left alone.
  const stale = (t: Track) => midnight - (lastAt.get(t.id) || 0) > 21 * DAY
  // Likes are newest first, so those at the front that were first played today
  // were also liked today.
  const playedToday = new Set(events.filter((e) => e.at >= midnight).map((e) => e.track?.id))
  const older = liked.findIndex((t) => played.has(t.id) || !playedToday.has(t.id))
  const forgotten = unique([
    ...(older < 0 ? [] : liked.slice(older)).filter((t) => mixable(t) && stale(t)),
    ...[...byId.values()].filter((t) => (count.get(t.id) || 0) >= 2 && stale(t)),
  ])
  if (forgotten.length >= 6) {
    const tracks = shuffle(forgotten, `${day}:rediscover`).slice(0, MIX_SIZE)
    mixes.push({
      id: 'rediscover',
      name: 'Rediscover',
      blurb: 'Favourites you haven’t played in a while',
      tracks,
      art: artOf(tracks),
    })
  }

  const discover = discoveryMix(catalogue, events, now)
  if (discover) mixes.push(discover)

  return mixes
}
