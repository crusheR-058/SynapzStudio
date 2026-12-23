// Liked songs: local first, synced to the account behind it. One store for the
// web, desktop and mobile apps.
//
// Three facts travel with the list, and the sync is only correct with all three:
//
//   owner    whose list this copy is. Without it, a copy left behind by one
//            account (a session that expired while the app was closed) looks
//            like guest data and is uploaded into the next account.
//   pending  what this device changed and the cloud hasn't confirmed. Only
//            these are ever uploaded. Uploading the whole copy instead would
//            bring back every song unliked on another device.
//   the cloud read's success. A failed read changes nothing here.

import { cloudAddLikes, cloudFetchLikes, cloudRemoveLikes } from './cloud'
import { cleanTracks } from './track'
import { watchUnsent, type Unsent } from './unsent'
import type { Track } from './types'

export interface LikesMeta {
  owner: string | null
  pending: Record<string, 'add' | 'remove'>
}

export interface LikesState extends LikesMeta {
  tracks: Track[]
}

export interface LikesStore extends Unsent {
  /** Newest first. A new array whenever it changes, for useSyncExternalStore. */
  get: () => Track[]
  subscribe: (cb: () => void) => () => void
  /** Load what `save` last stored. Call once, before setUser. */
  hydrate: (tracks: unknown, meta: unknown) => void
  toggle: (track: Track) => void
  /** Like several at once, keeping their order. Already-liked ones are skipped. */
  add: (tracks: Track[]) => number
  /**
   * Follow the signed-in account. Null only once it is certain nobody is signed
   * in: that clears what the last account left here. A session that couldn't be
   * renewed because there is no connection is not that.
   */
  setUser: (id: string | null) => void
  /** Try again now — on reconnect, or when the app comes to the front. */
  sync: () => Promise<void>
}

export function createLikes(save: (s: LikesState) => void): LikesStore {
  let state: LikesState = { owner: null, tracks: [], pending: {} }
  let user: string | null = null
  let chain: Promise<void> = Promise.resolve()
  const subs = new Set<() => void>()

  const commit = (next: Partial<LikesState>) => {
    state = { ...state, ...next }
    save(state)
    subs.forEach((f) => f())
  }
  const locals = () => state.tracks.filter((t) => t.source === 'local')

  // Send what this device changed. False when some of it still has to wait.
  const push = async (me: string): Promise<boolean> => {
    const sent = { ...state.pending }
    const ids = Object.keys(sent)
    if (!ids.length) return true
    const adds = state.tracks.filter((t) => sent[t.id] === 'add')
    if ((await cloudAddLikes(adds)) === 'retry') return false
    if ((await cloudRemoveLikes(ids.filter((id) => sent[id] === 'remove'))) === 'retry') return false
    if (user !== me) return false
    // Anything toggled the other way while this was in flight stays queued.
    const left = Object.entries(state.pending).filter(([id, op]) => sent[id] !== op)
    commit({ pending: Object.fromEntries(left) })
    return true
  }

  // One at a time, in order: overlapping runs could deliver a like after its unlike.
  const run = (pull: boolean) => {
    chain = chain.then(async () => {
      const me = user
      if (!me) return
      if (state.owner && state.owner !== me) commit({ owner: me, tracks: locals(), pending: {} })
      if (!state.owner) {
        // Likes made while signed out join the account that signs in.
        const mine = state.tracks.filter((t) => t.source !== 'local')
        commit({ owner: me, pending: Object.fromEntries(mine.map((t) => [t.id, 'add' as const])) })
      }
      if (!(await push(me)) || !pull) return
      const cloud = await cloudFetchLikes()
      if (!cloud || user !== me) return
      const have = new Set(cloud.map((t) => t.id))
      commit({
        tracks: [
          ...state.tracks.filter(
            (t) => t.source === 'local' || (state.pending[t.id] === 'add' && !have.has(t.id)),
          ),
          ...cloud.filter((t) => state.pending[t.id] !== 'remove'),
        ],
      })
      if (Object.keys(state.pending).length) await push(me)
    })
    return chain
  }

  const change = (tracks: Track[], ops: [Track, 'add' | 'remove'][]) => {
    const pending = { ...state.pending }
    if (state.owner) for (const [t, op] of ops) if (t.source !== 'local') pending[t.id] = op
    commit({ tracks, pending })
    if (user) void run(false)
  }

  return watchUnsent({
    get: () => state.tracks,
    subscribe: (cb) => {
      subs.add(cb)
      return () => void subs.delete(cb)
    },
    hydrate: (tracks, raw) => {
      const meta = (raw && typeof raw === 'object' ? raw : {}) as Partial<LikesMeta>
      state = {
        owner: typeof meta.owner === 'string' ? meta.owner : null,
        tracks: cleanTracks(tracks, { local: true }),
        pending: meta.pending && typeof meta.pending === 'object' ? meta.pending : {},
      }
      subs.forEach((f) => f())
    },
    toggle: (track) => {
      const liked = state.tracks.some((t) => t.id === track.id)
      change(
        liked ? state.tracks.filter((t) => t.id !== track.id) : [track, ...state.tracks],
        [[track, liked ? 'remove' : 'add']],
      )
    },
    add: (tracks) => {
      const have = new Set(state.tracks.map((t) => t.id))
      const fresh = tracks.filter((t) => !have.has(t.id) && have.add(t.id))
      if (fresh.length) change([...fresh, ...state.tracks], fresh.map((t) => [t, 'add']))
      return fresh.length
    },
    setUser: (id) => {
      const changed = id !== user
      user = id
      // Files on this machine were never the account's, so they stay.
      if (!id && state.owner) commit({ owner: null, tracks: locals(), pending: {} })
      if (id && changed) void run(true)
    },
    sync: () => run(true),
    unsynced: () => Object.keys(state.pending).length,
  })
}
