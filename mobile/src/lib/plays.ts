import type { PlayEvent } from '@core/cloud'
import { cleanTrack } from '@core/track'
import type { Track } from '@core/types'

/** The plays saved on this phone. Up to version 1.7 these were songs only, without a time. */
export function readPlays(saved: string | null): PlayEvent[] {
  const list: unknown = JSON.parse(saved || '[]')
  if (!Array.isArray(list)) return []
  return list.flatMap((p) => {
    const track = cleanTrack(p?.track ?? p)
    return track ? [{ track, at: Number(p.at) || 0 }] : []
  })
}

/** The songs played last, each once. */
export const songsOf = (plays: PlayEvent[], most: number): Track[] =>
  [...new Map(plays.map(({ track }) => [track.id, track])).values()].slice(0, most)
