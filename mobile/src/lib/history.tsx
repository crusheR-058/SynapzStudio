// Listening history: what Home's recap, its Discovery Mix and "Played recently" read from.
//
// Local-first like likes, so it works signed out and offline, with the cloud
// call behind it. A play is recorded once the track has actually been playing
// for a few seconds — recording on load would fill the list with songs skipped
// after half a second, which is exactly the noise that makes a history section
// useless.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import type { Track } from '@core/types'
import { cloudFetchPlayEvents, cloudRecordPlay, type PlayEvent } from '@core/cloud'
import { useAuth } from './auth'
import { usePlayer, usePosition } from './player'
import { readPlays, songsOf } from './plays'

const KEY = 'synapz.history.v1'
/** Whose plays those are. Not set for a listener who never signed in. */
const OWNER = 'synapz.history.owner'
// shortcut: the last 1000 plays. The recap of a month with more of them falls short;
// raise it if anyone plays that much, but Android can't read back more than 2 MB.
const MAX = 1000
/** How many songs "Played recently" goes back. */
const RECENT = 60
/** How long a track must play before it counts as listened to. */
const COMMIT_SEC = 8

interface HistoryApi {
  /** Every play, newest first. Null until they have been read. */
  plays: PlayEvent[] | null
  /** The songs played last, each once. */
  history: Track[]
}

const Ctx = createContext<HistoryApi>({ plays: null, history: [] })

export function useHistory(): HistoryApi {
  return useContext(Ctx)
}

export function HistoryProvider({ children }: { children: ReactNode }) {
  const [plays, setPlays] = useState<PlayEvent[] | null>(null)
  const { user, signedOut } = useAuth()
  const { track, isPlaying } = usePlayer()
  const positionSec = usePosition()

  const hydrated = !!plays
  const owner = useRef<string | null>(null)

  useEffect(() => {
    void AsyncStorage.multiGet([KEY, OWNER])
      .then(([saved, savedOwner]) => {
        owner.current = savedOwner[1]
        return readPlays(saved[1])
      })
      .catch(() => [])
      .then(setPlays)
  }, [])

  useEffect(() => {
    if (plays) void AsyncStorage.setItem(KEY, JSON.stringify(plays)).catch(() => {})
  }, [plays])

  // Prefer the cloud's view once signed in — it carries plays from desktop too.
  // What another account played on this phone is dropped first.
  const userId = user?.id ?? null
  useEffect(() => {
    if (!hydrated) return
    if (!userId) {
      if (!signedOut || !owner.current) return
      owner.current = null
      setPlays([])
      void AsyncStorage.removeItem(OWNER).catch(() => {})
      return
    }
    if (owner.current !== userId) {
      if (owner.current) setPlays([])
      owner.current = userId
      void AsyncStorage.setItem(OWNER, userId).catch(() => {})
    }
    let live = true
    const asked = Date.now()
    void cloudFetchPlayEvents(0, MAX)
      .then(({ events }) => {
        // A song played while they were on their way is not among them.
        if (live && events.length)
          setPlays((cur) => [...(cur ?? []).filter((p) => p.at >= asked), ...events])
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [hydrated, signedOut, userId])

  // One commit per visit to a track: replaying the same song later records
  // again, but a pause-and-resume does not.
  const committed = useRef(false)
  const trackId = track?.id
  useEffect(() => {
    committed.current = false
  }, [trackId])
  useEffect(() => {
    if (!track || committed.current) return
    if (!isPlaying || positionSec < COMMIT_SEC) return

    committed.current = true
    setPlays((cur) => [{ track, at: Date.now() }, ...(cur ?? [])].slice(0, MAX))
    void cloudRecordPlay(track).catch(() => {})
  }, [track, isPlaying, positionSec])

  const value = useMemo<HistoryApi>(
    () => ({ plays, history: songsOf(plays ?? [], RECENT) }),
    [plays],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
