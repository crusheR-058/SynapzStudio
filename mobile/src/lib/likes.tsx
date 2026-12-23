// Liked songs — local first, cloud when signed in.
//
// Local-first matters here: liking works before you ever sign in, and keeps
// working with no connection. The store in core/likes.ts does the work: a like
// shows at once and is sent behind the scenes, waiting for the connection when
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
import type { Track } from '@core/types'
import { createLikes } from '@core/likes'
import { useAuth } from './auth'
import { resyncWhenBack } from './resync'

const KEY = 'synapz.likes.v1'
const META = 'synapz.likes.meta'

interface LikesApi {
  likes: Track[]
  isLiked: (id: string) => boolean
  toggle: (track: Track) => void
}

const Ctx = createContext<LikesApi | null>(null)

export function useLikes(): LikesApi {
  const v = useContext(Ctx)
  if (!v) throw new Error('useLikes must be used inside <LikesProvider>')
  return v
}

// Android can't read back a list past about 2 MB. What is stored then stays as it
// is, rather than being replaced by a list that never loaded.
let unreadable = false

const store = createLikes(({ tracks, owner, pending }) => {
  if (unreadable) return
  void AsyncStorage.multiSet([
    [KEY, JSON.stringify(tracks)],
    [META, JSON.stringify({ owner, pending })],
  ]).catch(() => {})
})

// Everything waits for this. A change made before the saved list is in would be
// written over it.
const ready = AsyncStorage.multiGet([KEY, META])
  .catch((err) => {
    unreadable = true
    throw err
  })
  .then(([list, meta]) =>
    store.hydrate(JSON.parse(list[1] || 'null'), JSON.parse(meta[1] || 'null')),
  )
  .catch(() => {})

const toggle = (track: Track) => void ready.then(() => store.toggle(track))

export function LikesProvider({ children }: { children: ReactNode }) {
  const { user, signedOut } = useAuth()
  const likes = useSyncExternalStore(store.subscribe, store.get)
  const ids = useMemo(() => new Set(likes.map((t) => t.id)), [likes])

  useEffect(() => resyncWhenBack(store), [])

  const userId = user?.id ?? null
  useEffect(() => {
    if (userId || signedOut) void ready.then(() => store.setUser(userId))
  }, [userId, signedOut])

  const value = useMemo<LikesApi>(
    () => ({ likes, isLiked: (id: string) => ids.has(id), toggle }),
    [likes, ids],
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
