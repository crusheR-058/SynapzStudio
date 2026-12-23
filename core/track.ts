// The one gate every track passes through on its way in from outside: the cloud,
// a Listen Along room, a friend's activity, an imported backup, saved storage.
//
// Track data is written by other people as free-form JSON, and it is rendered
// and played as-is afterwards. An object where a title should be makes React
// throw, and an arbitrary stream URL makes the player load any address. So a
// track is rebuilt here from the few fields that are safe, or refused.

import type { Track } from './types'
import { streamUrl } from './audius'

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')
const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0)
const https = (v: unknown) => (typeof v === 'string' && /^https:\/\//i.test(v) ? v : '')

/** Live stations are Track objects too, but only ever from this one network. */
const RADIO_STREAM = /^https:\/\/ice\d*\.somafm\.com\/[\w-]+$/

/**
 * Rebuild an untrusted track, or null when it can't be played safely.
 *
 * `local` admits files on this machine, for data this device saved itself. Only
 * the desktop app's own file scheme survives a restart; a browser's blob: URL
 * is dead once the page that made it is gone, so those are refused either way.
 */
export function cleanTrack(raw: unknown, opts: { local?: boolean } = {}): Track | null {
  const t = raw as Partial<Track> | null
  if (!t || typeof t !== 'object' || typeof t.id !== 'string' || typeof t.title !== 'string') return null
  const base = {
    id: t.id,
    title: text(t.title, 200) || 'Untitled',
    artist: text(t.artist, 120),
    artistHandle: text(t.artistHandle, 80),
    duration: count(t.duration),
    ...(text(t.genre, 60) ? { genre: text(t.genre, 60) } : {}),
    ...(text(t.mood, 60) ? { mood: text(t.mood, 60) } : {}),
    ...(count(t.playCount) ? { playCount: count(t.playCount) } : {}),
    ...(count(t.favoriteCount) ? { favoriteCount: count(t.favoriteCount) } : {}),
  }

  if (t.source === 'youtube') {
    if (!/^[\w-]{6,20}$/.test(t.id)) return null
    return {
      ...base,
      source: 'youtube',
      artwork: `https://i.ytimg.com/vi/${t.id}/hqdefault.jpg`,
      artworkLarge: `https://i.ytimg.com/vi/${t.id}/maxresdefault.jpg`,
      streamUrl: '',
    }
  }

  if (t.source === 'audius') {
    const radio = t.id.startsWith('radio:')
    if (radio ? !RADIO_STREAM.test(String(t.streamUrl)) : !/^[\w-]{1,40}$/.test(t.id)) return null
    return {
      ...base,
      source: 'audius',
      artwork: https(t.artwork),
      artworkLarge: https(t.artworkLarge) || https(t.artwork),
      streamUrl: radio ? String(t.streamUrl) : streamUrl(t.id),
    }
  }

  if (t.source === 'local' && opts.local && String(t.streamUrl).startsWith('synapz-file:')) {
    return {
      ...base,
      source: 'local',
      artwork: text(t.artwork, 2000),
      artworkLarge: text(t.artworkLarge, 2000),
      streamUrl: String(t.streamUrl),
    }
  }
  return null
}

/** Clean a whole list, dropping what can't be played. Anything but an array is empty. */
export function cleanTracks(raw: unknown, opts?: { local?: boolean }): Track[] {
  if (!Array.isArray(raw)) return []
  return raw.map((t) => cleanTrack(t, opts)).filter((t): t is Track => !!t)
}
