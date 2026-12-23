// The user's own playlists. The store in core/playlists.ts does the work: edits
// show at once and are sent behind the scenes, waiting for the connection when
// there is none. This file only gives it a place to live, in AsyncStorage.

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { createPlaylists, type PlaylistsStore, type UserPlaylist } from '@core/playlists'
import { useAuth } from './auth'
import { resyncWhenBack } from './resync'

const KEY = 'synapz.playlists.v1'
const META = 'synapz.playlists.meta'

interface PlaylistsApi {
  playlists: UserPlaylist[]
  create: PlaylistsStore['create']
  remove: PlaylistsStore['remove']
  /** Songs already in it are skipped. Returns how many were added. */
  addTracks: PlaylistsStore['addTracks']
  removeTrack: PlaylistsStore['removeTrack']
  /** Send waiting edits and reload. False when the cloud couldn't be reached. */
  sync: () => Promise<boolean>
}

const Ctx = createContext<PlaylistsApi | null>(null)

export function usePlaylists(): PlaylistsApi {
  const v = useContext(Ctx)
  if (!v) throw new Error('usePlaylists must be used inside <PlaylistsProvider>')
  return v
}

// Android can't read back a list past about 2 MB. What is stored then stays as it
// is, rather than being replaced by a list that never loaded.
let unreadable = false

const store = createPlaylists(({ lists, owner, ops }) => {
  if (unreadable) return
  void AsyncStorage.multiSet([
    [KEY, JSON.stringify(lists)],
    [META, JSON.stringify({ owner, ops })],
  ]).catch(() => {})
})

// The account is only followed once this is done: following it writes, and that
// must not land on top of a saved copy that hasn't been read yet.
const ready = AsyncStorage.multiGet([KEY, META])
  .catch((err) => {
    unreadable = true
    throw err
  })
  .then(([lists, meta]) =>
    store.hydrate(JSON.parse(lists[1] || 'null'), JSON.parse(meta[1] || 'null')),
  )
  .catch(() => {})

export function PlaylistsProvider({ children }: { children: ReactNode }) {
  const { user, signedOut } = useAuth()
  const playlists = useSyncExternalStore(store.subscribe, store.get)

  useEffect(() => resyncWhenBack(store), [])

  const userId = user?.id ?? null
  useEffect(() => {
    if (userId || signedOut) void ready.then(() => store.setUser(userId))
  }, [userId, signedOut])

  const value = useMemo<PlaylistsApi>(
    () => ({
      playlists,
      create: store.create,
      remove: store.remove,
      addTracks: store.addTracks,
      removeTrack: store.removeTrack,
      sync: store.sync,
    }),
    [playlists],
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
