// Where the recap and the mixes get their play history.
//
// Signed out, it is the local play log, read fresh every time — it is a small
// localStorage read, and caching it would hide the song you just played. The
// log is shared by everyone who uses this device, so only the plays made by
// the current user (or by nobody signed in) are taken from it.
//
// Signed in, it is the cloud history (every device). That fetch is a few
// thousand rows, so it is shared between Home (the mixes shelf) and the Recap
// view through a short-lived module cache. Plays made since the cache was
// filled are layered on top from the local log, so the cache never makes the
// recap lag behind what was just listened to.

import { useEffect, useState } from 'react'
import { useAuth } from '../auth'
import { cloudFetchPlayEvents, type PlayEvent } from '../../lib/cloud'
import { localPlayEvents } from '../../lib/playlog'

const TTL_MS = 5 * 60_000

let cache: { userId: string; at: number; events: PlayEvent[] } | null = null
let inflight: { userId: string; promise: Promise<PlayEvent[]> } | null = null

const localPlaysOf = (userId: string | null, sinceMs = 0) =>
  localPlayEvents(sinceMs).filter((e) => e.by === userId)

const withRecent = (c: { userId: string; at: number; events: PlayEvent[] }) => [
  ...localPlaysOf(c.userId, c.at).filter((e) => e.track.source !== 'local'),
  ...c.events,
]

async function load(userId: string | null): Promise<PlayEvent[]> {
  if (!userId) return localPlaysOf(null)
  if (cache && cache.userId === userId && Date.now() - cache.at < TTL_MS) return withRecent(cache)
  if (inflight && inflight.userId === userId) return inflight.promise
  const promise = (async () => {
    const at = Date.now()
    const { events, complete } = await cloudFetchPlayEvents()
    // Nothing in the cloud (new account, or the fetch failed): fall back to the
    // local log, and don't cache the miss.
    if (!events.length) return localPlaysOf(userId)
    if (complete) cache = { userId, at, events }
    return events
  })()
  inflight = { userId, promise }
  try {
    return await promise
  } finally {
    if (inflight?.promise === promise) inflight = null
  }
}

const NONE: PlayEvent[] = []

/** While `loading`, `events` is empty: never someone else's, never a part of them. */
export function usePlayEvents(): { events: PlayEvent[]; loading: boolean } {
  const { user, loading: authLoading } = useAuth()
  const userId = user?.id ?? null
  const [loaded, setLoaded] = useState<{ userId: string | null; events: PlayEvent[] } | null>(null)

  useEffect(() => {
    if (authLoading) return
    let live = true
    load(userId).then((events) => live && setLoaded({ userId, events }))
    return () => {
      live = false
    }
  }, [userId, authLoading])

  const loading = authLoading || !loaded || loaded.userId !== userId
  return { events: loading ? NONE : loaded.events, loading }
}
