// Playback state and queue — the shared half of the two-engine design.
//
// The engines themselves live behind PlaybackEngine so this file never knows
// which one is running. Audius tracks go to the expo-audio engine (real
// background audio, lockscreen transport); YouTube tracks go to the embed
// engine, which can only play in the foreground.
//
// Choosing the engine per track, rather than per screen, is what lets one queue
// mix both sources — and it is also the delicate part: the two engines must
// never be playing at once, so switchTo() always stops the outgoing one first.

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
import { Alert } from 'react-native'
import type { Track } from '@core/types'
import { insertNext } from './queue'
import type { Heard } from './youtube'

export interface PlaybackEngine {
  load(track: Track): Promise<void>
  play(): Promise<void>
  pause(): Promise<void>
  seek(sec: number): Promise<void>
  stop(): Promise<void>
  /** False for the YouTube embed — the app must say so rather than pretend. */
  readonly backgroundCapable: boolean
}

export interface PlayerState {
  track: Track | null
  queue: Track[]
  index: number
  isPlaying: boolean
  /** True while a YouTube track is loaded: it plays through the video in VideoHost. */
  needsVideo: boolean
  /** Why a YouTube track is still silent: an ad comes first, or it has to load. */
  waiting: Heard['waiting']
  /** A Listen Along host picks the songs: the queue doesn't move by itself. */
  following: boolean
}

interface PlayerApi extends PlayerState {
  playTrack: (track: Track, queue?: Track[]) => void
  toggle: () => void
  next: () => void
  prev: () => void
  seek: (sec: number) => void
  setPosition: (sec: number) => void
  setPlaying: (v: boolean) => void
  setWaiting: (why: Heard['waiting']) => void
  setFollowing: (on: boolean) => void
  /** From an engine: the track is over. Plays the next one, or stops after the last. */
  ended: () => void
  /**
   * From an engine: the track can't be played. Skips it, or says so at the end. With `false`
   * it says so at once, because the next one wouldn't play either.
   */
  failed: (skip?: boolean) => void
  /** Slot a track in directly after the current one without disturbing the rest. */
  playNext: (track: Track) => void
  /** Jump to a queue position — what the queue screen's rows do. */
  jumpTo: (index: number) => void
  /**
   * Engines register themselves as they mount. The embed engine only exists
   * while the player screen is open, so this is called with null on unmount.
   */
  registerEngine: (kind: 'audio' | 'embed', engine: PlaybackEngine | null) => void
}

/** Give up after this many songs in a row that won't play: it isn't the songs. */
const MAX_FAILURES = 3

const Ctx = createContext<PlayerApi | null>(null)

export function usePlayer(): PlayerApi {
  const v = useContext(Ctx)
  if (!v) throw new Error('usePlayer must be used inside <PlayerProvider>')
  return v
}

/**
 * Seconds into the song. On its own, because it moves twice a second and
 * whatever reads it is drawn again each time.
 */
const PositionCtx = createContext(0)
export const usePosition = () => useContext(PositionCtx)

/** A track plays through the embed when it is a YouTube id with no stream URL. */
export function isEmbedTrack(t: Track | null): boolean {
  return !!t && t.source === 'youtube' && !t.streamUrl
}

export function PlayerProvider({ children }: { children: ReactNode }) {
  // The current track is whatever sits at `index`. Never looked up by id: a
  // queue can hold the same song twice, and that always finds the first one.
  const [{ queue, index }, setList] = useState<{ queue: Track[]; index: number }>({
    queue: [],
    index: -1,
  })
  const track = queue[index] ?? null
  const [isPlaying, setPlayingState] = useState(false)
  const [positionSec, setPositionState] = useState(0)
  const [waiting, setWaiting] = useState<Heard['waiting']>(null)
  const [following, setFollowing] = useState(false)

  // Engines are registered by their host components (the RNTP service and the
  // embed screen). Held in a ref so swapping one never re-renders the tree.
  const engines = useRef<{ audio?: PlaybackEngine; embed?: PlaybackEngine }>({})
  const activeRef = useRef<PlaybackEngine | null>(null)

  // Mirrors of the latest state for callers that live outside React's render
  // cycle: engine events, timers, and engines registering mid-flight.
  const listRef = useRef({ queue, index })
  const playingRef = useRef(false)
  /** The current track failed to load, so play() alone won't bring it back. */
  const broken = useRef(false)
  const failures = useRef(0)

  const place = useCallback((queue: Track[], index: number) => {
    listRef.current = { queue, index }
    setList(listRef.current)
  }, [])

  const setPlaying = useCallback((on: boolean) => {
    playingRef.current = on
    setPlayingState(on)
  }, [])

  const setPosition = useCallback((sec: number) => {
    if (sec > 0) failures.current = 0
    setPositionState(sec)
  }, [])

  const engineFor = useCallback((t: Track): PlaybackEngine | undefined => {
    return isEmbedTrack(t) ? engines.current.embed : engines.current.audio
  }, [])

  const start = useCallback(
    (t: Track) => {
      const nextEngine = engineFor(t)
      const prevEngine = activeRef.current
      // Stop the outgoing engine BEFORE loading the incoming one. Skipping this
      // is how you end up with an Audius track and a YouTube video playing over
      // each other on a source change.
      if (prevEngine && prevEngine !== nextEngine) void prevEngine.stop()
      activeRef.current = nextEngine ?? null
      broken.current = false
      setPosition(0)
      setPlaying(true)
      // Engine not mounted yet (embed screen still opening). The track is set,
      // so the host will pick it up when it registers.
      if (!nextEngine) return
      void nextEngine.load(t).then(() => {
        if (playingRef.current) return nextEngine.play()
      })
    },
    [engineFor, setPosition, setPlaying],
  )

  /** Play the queue from a position. */
  const jumpTo = useCallback(
    (i: number) => {
      const { queue } = listRef.current
      if (!queue[i]) return
      place(queue, i)
      start(queue[i])
    },
    [place, start],
  )

  const playTrack = useCallback(
    (t: Track, q?: Track[]) => {
      let list = q && q.length ? q : [t]
      // The very row that was tapped, before any other copy of the same song.
      let i = list.indexOf(t)
      if (i < 0) i = list.findIndex((x) => x.id === t.id)
      if (i < 0) [list, i] = [[t], 0]
      place(list, i)
      start(t)
    },
    [place, start],
  )

  const step = useCallback(
    (delta: number) => {
      const { queue, index } = listRef.current
      if (queue.length) jumpTo((index + delta + queue.length) % queue.length)
    },
    [jumpTo],
  )

  const toggle = useCallback(() => {
    const { queue, index } = listRef.current
    if (!queue[index]) return
    if (!playingRef.current && broken.current) return start(queue[index])
    const e = activeRef.current
    if (e) void (playingRef.current ? e.pause() : e.play())
    setPlaying(!playingRef.current)
  }, [start, setPlaying])

  const seek = useCallback(
    (sec: number) => {
      setPosition(sec)
      void activeRef.current?.seek(sec)
    },
    [setPosition],
  )

  const ended = useCallback(() => {
    const { queue, index } = listRef.current
    if (!following && index + 1 < queue.length) jumpTo(index + 1)
    else setPlaying(false)
  }, [following, jumpTo, setPlaying])

  const failed = useCallback((skip = true) => {
    // While following, the host moves on by itself and the next song is theirs.
    if (following || broken.current) return
    broken.current = true
    // Paused before it finished loading: don't start the next one over that.
    if (!playingRef.current) return
    const { queue, index } = listRef.current
    if (skip && ++failures.current < MAX_FAILURES && index + 1 < queue.length)
      return jumpTo(index + 1)
    failures.current = 0
    setPlaying(false)
    Alert.alert("Couldn't play this song", 'Check your connection, or try another one.')
  }, [following, jumpTo, setPlaying])

  const registerEngine = useCallback(
    (kind: 'audio' | 'embed', engine: PlaybackEngine | null) => {
      if (engine) engines.current[kind] = engine
      else delete engines.current[kind]
      // An engine that mounts after its track was selected has to pick it up —
      // otherwise opening the player screen on a YouTube track leaves it loaded
      // but silent, because start() ran before the embed existed.
      const { queue, index } = listRef.current
      if (engine && queue[index] && engineFor(queue[index]) === engine) {
        if (activeRef.current !== engine) activeRef.current = engine
        void engine.load(queue[index]).then(() => {
          if (playingRef.current) return engine.play()
        })
      }
    },
    [engineFor],
  )

  const next = useCallback(() => step(1), [step])
  const prev = useCallback(() => step(-1), [step])

  const playNext = useCallback(
    (t: Track) => {
      const { queue, index } = listRef.current
      const cur = queue[index]
      // Nothing to come after: start it, or it would sit in a queue nobody sees.
      if (!cur) return playTrack(t)
      if (cur.id === t.id) return
      const list = insertNext(queue, index, t)
      place(list.queue, list.index)
    },
    [place, playTrack],
  )

  const value = useMemo<PlayerApi>(
    () => ({
      track,
      queue,
      index,
      isPlaying,
      needsVideo: isEmbedTrack(track),
      waiting,
      following,
      playTrack,
      toggle,
      next,
      prev,
      seek,
      setPosition,
      setPlaying,
      setWaiting,
      setFollowing,
      ended,
      failed,
      playNext,
      jumpTo,
      registerEngine,
    }),
    [
      track, queue, index, isPlaying, waiting, following,
      playTrack, toggle, next, prev, seek, setPosition, setPlaying, ended, failed,
      playNext, jumpTo, registerEngine,
    ],
  )

  return (
    <Ctx.Provider value={value}>
      <PositionCtx.Provider value={positionSec}>{children}</PositionCtx.Provider>
    </Ctx.Provider>
  )
}
