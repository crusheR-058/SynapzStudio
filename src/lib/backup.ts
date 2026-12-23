import type { Track } from './types'
import { cleanTracks } from '../../core/track'

interface Library {
  playlists: { id: string; name: string }[]
  likeAll: (tracks: Track[]) => number
  createPlaylist: (name: string, tracks: Track[]) => string
  addToPlaylist: (id: string, tracks: Track[]) => number
}

// Playlist names are stored trimmed and cut to this length.
const nameKey = (name: string) => name.trim().slice(0, 80)

/**
 * Merge a library backup into the library already here. Returns how many liked
 * songs and playlists gained something. `local` admits liked files that live on
 * this computer.
 */
export function importLibrary(data: any, lib: Library, local: boolean) {
  const songs = lib.likeAll(cleanTracks(data.liked, { local }))
  let playlists = 0
  const incoming: any[] = Array.isArray(data.playlists) ? data.playlists : []
  // Both oldest first, because a new playlist goes on top of the list. Each one
  // already here is matched once, so two that share a name stay two.
  const mine = [...lib.playlists].reverse()
  for (const p of [...incoming].reverse()) {
    if (typeof p?.name !== 'string' || !nameKey(p.name) || !Array.isArray(p.tracks)) continue
    const tracks = cleanTracks(p.tracks)
    const i = mine.findIndex((m) => nameKey(m.name) === nameKey(p.name))
    const changed =
      i < 0
        ? lib.createPlaylist(p.name, tracks)
        : lib.addToPlaylist(mine.splice(i, 1)[0].id, tracks)
    if (changed) playlists++
  }
  return { songs, playlists }
}
