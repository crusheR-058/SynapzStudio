import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react'
import type { Track } from '../lib/types'
import { createPlaylists, type UserPlaylist } from '../../core/playlists'
import { storage } from '../../core/storage'
import { followOtherTabs, resyncWhenBack } from '../lib/resync'
import { useAuth } from './auth'

export type { UserPlaylist }

/**
 * User-created playlists. Works for everyone:
 *  - signed out  → persisted to localStorage (per-browser)
 *  - signed in   → synced to Supabase (cross-device); playlists made while
 *    signed out join the account at sign-in.
 *
 * The store in core/playlists.ts does the work: edits show at once and are sent
 * behind the scenes, waiting for the connection when there is none.
 */
interface PlaylistsValue {
  playlists: UserPlaylist[]
  getPlaylist: (id: string) => UserPlaylist | undefined
  /** Returns the new playlist's id straight away. */
  createPlaylist: (name: string, tracks?: Track[]) => string
  deletePlaylist: (id: string) => void
  renamePlaylist: (id: string, name: string) => void
  /** Songs already in it are skipped. Returns how many were added. */
  addToPlaylist: (id: string, tracks: Track[]) => number
  removeFromPlaylist: (id: string, trackId: string) => void
  inPlaylist: (id: string, trackId: string) => boolean
  setShare: (id: string, patch: { isPublic?: boolean; isCollaborative?: boolean }) => void
  /** Send waiting edits and reload. False when edits are still waiting. */
  sync: () => Promise<boolean>
  /** Some edits haven't reached the account yet. */
  waiting: boolean
}

// The list keeps the key and shape older versions used. A cached old page may
// still open it, and would crash on anything but an array.
const LS_KEY = 'synapz:playlists'
const LS_META = 'synapz:playlistsMeta'

const store = createPlaylists(({ lists, owner, ops }) => {
  storage().set(LS_KEY, JSON.stringify(lists))
  storage().set(LS_META, JSON.stringify({ owner, ops }))
})

const read = (key: string): unknown => {
  try {
    return JSON.parse(storage().get(key) || 'null')
  } catch {
    return null
  }
}

const load = () => store.hydrate(read(LS_KEY), read(LS_META))
load()

const PlaylistsContext = createContext<PlaylistsValue | null>(null)

export function PlaylistsProvider({ children }: { children: ReactNode }) {
  const { user, signedOut } = useAuth()
  const playlists = useSyncExternalStore(store.subscribe, store.get)
  const waiting = useSyncExternalStore(store.subscribe, store.unsynced) > 0

  useEffect(() => resyncWhenBack(store), [])
  useEffect(() => followOtherTabs(LS_META, load), [])
  useEffect(() => {
    if (user) store.setUser(user.id)
    else if (signedOut) store.setUser(null)
  }, [user?.id, signedOut])

  const value = useMemo<PlaylistsValue>(
    () => ({
      playlists,
      getPlaylist: (id) => playlists.find((p) => p.id === id),
      createPlaylist: store.create,
      deletePlaylist: store.remove,
      renamePlaylist: store.rename,
      addToPlaylist: store.addTracks,
      removeFromPlaylist: store.removeTrack,
      inPlaylist: (id, trackId) =>
        playlists.find((p) => p.id === id)?.tracks.some((t) => t.id === trackId) ?? false,
      setShare: store.share,
      sync: store.sync,
      waiting,
    }),
    [playlists, waiting],
  )
  return <PlaylistsContext.Provider value={value}>{children}</PlaylistsContext.Provider>
}

export function usePlaylists(): PlaylistsValue {
  const ctx = useContext(PlaylistsContext)
  if (!ctx) throw new Error('usePlaylists must be used within PlaylistsProvider')
  return ctx
}
