// Listening history: what "Recently played" on Home reads from.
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
import { cleanTracks } from '@core/track'
import { cloudFetchHistory, cloudRecordPlay } from '@core/cloud'
import { useAuth } from './auth'
import { usePlayer, usePosition } from './player'

const KEY = 'synapz.history.v1'
/** Whose plays those are. Not set for a listener who never signed in. */
const OWNER = 'synapz.history.owner'
const MAX = 60
/** How long a track must play before it counts as listened to. */
const COMMIT_SEC = 8

interface HistoryApi {
  history: Track[]
}

const Ctx = createContext<HistoryApi>({ history: [] })

export function useHistory(): HistoryApi {
  return useContext(Ctx)
}

export function HistoryProvider({ children }: { children: ReactNode }) {
  const [history, setHistory] = useState<Track[]>([])
  const { user, signedOut } = useAuth()
  const { track, isPlaying } = usePlayer()
  const positionSec = usePosition()

  const [hydrated, setHydrated] = useState(false)
  const owner = useRef<string | null>(null)

  useEffect(() => {
    void AsyncStorage.multiGet([KEY, OWNER])
      .then(([saved, savedOwner]) => {
        owner.current = savedOwner[1]
        if (saved[1]) setHistory(cleanTracks(JSON.parse(saved[1])))
      })
      .catch(() => {})
      .finally(() => setHydrated(true))
  }, [])

  useEffect(() => {
    if (!hydrated) return
    void AsyncStorage.setItem(KEY, JSON.stringify(history)).catch(() => {})
  }, [hydrated, history])

  // Prefer the cloud's view once signed in — it carries plays from desktop too.
  // What another account played on this phone is dropped first.
  const userId = user?.id ?? null
  useEffect(() => {
    if (!hydrated) return
    if (!userId) {
      if (!signedOut || !owner.current) return
      owner.current = null
      setHistory([])
      void AsyncStorage.removeItem(OWNER).catch(() => {})
      return
    }
    if (owner.current !== userId) {
      if (owner.current) setHistory([])
      owner.current = userId
      void AsyncStorage.setItem(OWNER, userId).catch(() => {})
    }
    let live = true
    void cloudFetchHistory(MAX)
      .then((rows) => {
        if (live && rows?.length) setHistory(rows)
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
    setHistory((cur) => [track, ...cur.filter((t) => t.id !== track.id)].slice(0, MAX))
    void cloudRecordPlay(track).catch(() => {})
  }, [track, isPlaying, positionSec])

  const value = useMemo<HistoryApi>(() => ({ history }), [history])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
