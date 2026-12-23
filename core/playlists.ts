// The user's own playlists: local first, synced to the account behind it. One
// store for the web, desktop and mobile apps.
//
// Every edit is applied here at once and also written down as an operation. The
// operations are sent in order, and one that can't get through waits instead of
// being forgotten. A fresh copy from the cloud then has the still-waiting
// operations applied on top, so it can never undo something the user just did.

import {
  cloudAddToPlaylist,
  cloudCreatePlaylist,
  cloudDeletePlaylist,
  cloudFetchPlaylists,
  cloudRemoveFromPlaylist,
  cloudRenamePlaylist,
  cloudSetPlaylistShare,
  type WriteResult,
} from './cloud'
import { isUuid, uuid } from './id'
import { cleanTracks } from './track'
import { watchUnsent, type Unsent } from './unsent'
import type { Track } from './types'

export interface UserPlaylist {
  id: string
  name: string
  description: string | null
  updatedAt: number
  tracks: Track[]
  isPublic: boolean
  isCollaborative: boolean
}

export type PlaylistOp =
  | { t: 'create'; id: string; name: string }
  | { t: 'delete'; id: string }
  | { t: 'rename'; id: string; name: string }
  | { t: 'add'; id: string; tracks: Track[] }
  | { t: 'remove'; id: string; trackId: string }
  | { t: 'share'; id: string; isPublic?: boolean; isCollaborative?: boolean }

export interface PlaylistsMeta {
  /** Whose playlists these are; null for a signed-out listener's own. */
  owner: string | null
  ops: PlaylistOp[]
}

export interface PlaylistsState extends PlaylistsMeta {
  lists: UserPlaylist[]
}

export interface PlaylistsStore extends Unsent {
  get: () => UserPlaylist[]
  subscribe: (cb: () => void) => () => void
  /** Load what `save` last stored. Call once, before setUser. */
  hydrate: (lists: unknown, meta: unknown) => void
  /** Returns the new playlist's id straight away. */
  create: (name: string, tracks?: Track[]) => string
  remove: (id: string) => void
  rename: (id: string, name: string) => void
  /** Songs already in the playlist are skipped. Returns how many were new. */
  addTracks: (id: string, tracks: Track[]) => number
  removeTrack: (id: string, trackId: string) => void
  share: (id: string, patch: { isPublic?: boolean; isCollaborative?: boolean }) => void
  /**
   * Follow the signed-in account. Null only once it is certain nobody is signed
   * in: that clears what the last account left here. A session that couldn't be
   * renewed because there is no connection is not that.
   */
  setUser: (id: string | null) => void
  /** Try again now — on reconnect, or pull-to-refresh. False if still unsynced. */
  sync: () => Promise<boolean>
}

/** The effect of one operation on a list of playlists. */
export function applyOp(lists: UserPlaylist[], op: PlaylistOp): UserPlaylist[] {
  const edit = (fn: (p: UserPlaylist) => Partial<UserPlaylist>) =>
    lists.map((p) => (p.id === op.id ? { ...p, updatedAt: Date.now(), ...fn(p) } : p))
  switch (op.t) {
    case 'create':
      if (lists.some((p) => p.id === op.id)) return lists
      return [
        {
          id: op.id,
          name: op.name,
          description: null,
          updatedAt: Date.now(),
          tracks: [],
          isPublic: false,
          isCollaborative: false,
        },
        ...lists,
      ]
    case 'delete':
      return lists.filter((p) => p.id !== op.id)
    case 'rename':
      return edit(() => ({ name: op.name }))
    case 'add':
      return edit((p) => ({ tracks: [...p.tracks, ...newTo(p, op.tracks)] }))
    case 'remove':
      return edit((p) => ({ tracks: p.tracks.filter((t) => t.id !== op.trackId) }))
    case 'share':
      return edit((p) => ({
        isPublic: op.isPublic ?? p.isPublic,
        isCollaborative: op.isCollaborative ?? p.isCollaborative,
      }))
  }
}

function newTo(p: UserPlaylist, tracks: Track[]): Track[] {
  const have = new Set(p.tracks.map((t) => t.id))
  return tracks.filter((t) => !have.has(t.id) && have.add(t.id))
}

function send(op: PlaylistOp): Promise<WriteResult> {
  switch (op.t) {
    case 'create':
      return cloudCreatePlaylist(op.id, op.name)
    case 'delete':
      return cloudDeletePlaylist(op.id)
    case 'rename':
      return cloudRenamePlaylist(op.id, op.name)
    case 'add':
      return cloudAddToPlaylist(op.id, op.tracks)
    case 'remove':
      return cloudRemoveFromPlaylist(op.id, op.trackId)
    case 'share':
      return cloudSetPlaylistShare(op.id, {
        ...(op.isPublic === undefined ? {} : { is_public: op.isPublic }),
        ...(op.isCollaborative === undefined ? {} : { is_collaborative: op.isCollaborative }),
      })
  }
}

const cleanName = (name: string) => name.trim().slice(0, 80)

export function createPlaylists(save: (s: PlaylistsState) => void): PlaylistsStore {
  let state: PlaylistsState = { owner: null, lists: [], ops: [] }
  let user: string | null = null
  // Playlists saved before this store existed don't say whose they are. A cloud id
  // means they came from an account, so they are never uploaded into another.
  let fromAccount = new Set<string>()
  let chain: Promise<unknown> = Promise.resolve()
  const subs = new Set<() => void>()

  const commit = (next: Partial<PlaylistsState>) => {
    state = { ...state, ...next }
    save(state)
    subs.forEach((f) => f())
  }

  const adopt = (me: string) => {
    if (state.owner === me) return
    if (state.owner) return commit({ owner: me, lists: [], ops: [] })
    // Playlists made while signed out join the account that signs in. All of them
    // stay on screen until the account's own arrive and take their place.
    const lists = state.lists.map((p) => (isUuid(p.id) ? p : { ...p, id: uuid() }))
    const mine = lists.filter((p) => !fromAccount.has(p.id))
    fromAccount = new Set()
    commit({
      owner: me,
      lists,
      // Oldest first, so the newest ends up on top as it was.
      ops: mine.reverse().flatMap((p): PlaylistOp[] => [
        { t: 'create', id: p.id, name: p.name },
        ...(p.tracks.length ? [{ t: 'add' as const, id: p.id, tracks: p.tracks }] : []),
      ]),
    })
  }

  // True once every operation has been dealt with.
  const push = async (me: string): Promise<{ done: boolean; refused: boolean }> => {
    let refused = false
    while (state.ops.length && user === me) {
      const op = state.ops[0]
      const r = await send(op)
      if (r === 'retry' || user !== me) return { done: false, refused }
      if (r === 'rejected') refused = true
      commit({ ops: state.ops.filter((o) => o !== op) })
    }
    return { done: user === me, refused }
  }

  // One at a time, in order.
  const run = (pull: boolean): Promise<boolean> => {
    const next = chain.then(async () => {
      const me = user
      if (!me) return false
      adopt(me)
      const { done, refused } = await push(me)
      if (!done) return false
      // The cloud said no to something, so what is on screen is wrong: re-read.
      if (!pull && !refused) return true
      const cloud = await cloudFetchPlaylists()
      if (!cloud || user !== me) return false
      const fresh = cloud.map(
        (p): UserPlaylist => ({
          id: p.id,
          name: p.name,
          description: p.description,
          updatedAt: Date.parse(p.updated_at) || Date.now(),
          tracks: p.tracks,
          isPublic: !!p.is_public,
          isCollaborative: !!p.is_collaborative,
        }),
      )
      commit({ lists: state.ops.reduce(applyOp, fresh) })
      return (await push(me)).done
    })
    chain = next.catch(() => {})
    return next
  }

  const act = (...ops: PlaylistOp[]) => {
    commit({
      lists: ops.reduce(applyOp, state.lists),
      ops: state.owner ? [...state.ops, ...ops] : state.ops,
    })
    if (user) void run(false)
  }

  return watchUnsent({
    get: () => state.lists,
    subscribe: (cb) => {
      subs.add(cb)
      return () => void subs.delete(cb)
    },
    hydrate: (raw, rawMeta) => {
      const meta = (rawMeta && typeof rawMeta === 'object' ? rawMeta : null) as PlaylistsMeta | null
      state = {
        owner: typeof meta?.owner === 'string' ? meta.owner : null,
        ops: Array.isArray(meta?.ops) ? meta.ops : [],
        lists: (Array.isArray(raw) ? raw : [])
          .filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string')
          .map((p) => ({
            id: p.id,
            name: p.name,
            description: typeof p.description === 'string' ? p.description : null,
            updatedAt: Number(p.updatedAt) || 0,
            tracks: cleanTracks(p.tracks),
            isPublic: !!p.isPublic,
            isCollaborative: !!p.isCollaborative,
          })),
      }
      fromAccount = new Set(meta ? [] : state.lists.map((p) => p.id).filter(isUuid))
      subs.forEach((f) => f())
    },
    create: (name, tracks = []) => {
      const id = uuid()
      const songs = tracks.filter((t) => t.source !== 'local')
      act(
        { t: 'create', id, name: cleanName(name) || 'New playlist' },
        ...(songs.length ? [{ t: 'add' as const, id, tracks: songs }] : []),
      )
      return id
    },
    remove: (id) => act({ t: 'delete', id }),
    rename: (id, name) => {
      if (cleanName(name)) act({ t: 'rename', id, name: cleanName(name) })
    },
    addTracks: (id, tracks) => {
      const p = state.lists.find((x) => x.id === id)
      const fresh = p ? newTo(p, tracks.filter((t) => t.source !== 'local')) : []
      if (fresh.length) act({ t: 'add', id, tracks: fresh })
      return fresh.length
    },
    removeTrack: (id, trackId) => act({ t: 'remove', id, trackId }),
    share: (id, patch) => act({ t: 'share', id, ...patch }),
    setUser: (id) => {
      const changed = id !== user
      user = id
      if (!id && state.owner) commit({ owner: null, lists: [], ops: [] })
      if (id && changed) void run(true)
    },
    sync: () => run(true),
    unsynced: () => state.ops.length,
  })
}
