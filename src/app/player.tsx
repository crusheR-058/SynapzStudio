import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import type { Repeat, Track } from '../lib/types'
import { useAuth } from './auth'
import { cloudRecordPlay } from '../lib/cloud'
import { createLikes } from '../../core/likes'
import { storage } from '../../core/storage'
import { playUrl } from '../../core/audius'
import { cleanTracks } from '../../core/track'
import { followOtherTabs, resyncWhenBack } from '../lib/resync'
import { canStartRadio, recommendFor } from '../lib/recommend'
import { songName } from '../lib/songname'
import { sourceUrl } from '../lib/desktop'
import { pushPresence, clearPresence } from '../lib/discord'
import { onMediaControl, pushNowPlaying } from '../lib/taskbar'
import { countPlay, readTotals, recordPlay } from '../lib/playlog'

declare global {
  interface Window {
    YT: any
    onYouTubeIframeAPIReady?: () => void
    webkitAudioContext?: typeof AudioContext
  }
}

// A track uses the YouTube IFrame player only when it's a YouTube track WITHOUT
// a direct stream URL (i.e. the Data-API path). yt-dlp YouTube tracks carry a
// /yt/stream URL and play through the normal <audio> element instead.
function isIframeTrack(t: Track | null): boolean {
  return !!t && t.source === 'youtube' && !t.streamUrl
}
// Crossfade only works for tracks that play through an <audio> element — i.e.
// NOT the YouTube IFrame. This is the gate for that feature.
function isAudioElTrack(t: Track | null): boolean {
  return !!t && !isIframeTrack(t) && !!t.streamUrl
}
const isLive = (t: Track | null) => !!t?.id.startsWith('radio:')

/** Stop after this many tracks in a row fail: the trouble isn't the tracks. */
const MAX_FAILS = 5

/** A song, with where in the queue the player stands while it plays. */
interface Spot {
  track: Track
  index: number
  /** Added by hand with "Add to queue", so `index` is that of the song before it. */
  queued: boolean
}

export interface PlayerStats {
  listenedSec: number
  totalPlays: number
  uniqueTracks: number
  topSongs: { track: Track; count: number }[]
  topArtists: { artist: string; count: number }[]
  week: { label: string; sec: number }[]
}

function dayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`
}

/**
 * Where the current queue came from.
 *
 * A COLLECTION (a playlist, Liked Songs, a mix, an artist page) plays in its
 * own order. A RADIO starts from one song picked somewhere that isn't a
 * collection — search, Home, a genre lane — and fills the queue with related
 * songs instead of with whatever else happened to be listed around it.
 */
export interface PlaySource {
  kind: 'collection' | 'radio'
  /** The collection's name, or the song a radio is based on. */
  label: string
}

export interface SleepState {
  endsAt: number | null // wall-clock ms for a timed sleep
  endOfTrack: boolean // stop when the current track ends
}

interface PlayerState {
  currentTrack: Track | null
  queue: Track[]
  index: number
  userQueue: Track[]
  isPlaying: boolean
  isBuffering: boolean
  progress: number // seconds
  duration: number // seconds
  volume: number // 0-100
  muted: boolean
  shuffle: boolean
  repeat: Repeat
  liked: Track[]
  recent: Track[]
  recentAt: Record<string, number>
  error: string | null
  // premium-style playback extras
  rate: number // playback speed
  crossfade: number // seconds, 0 = off
  sleep: SleepState
  canTuneAudio: boolean // current track supports crossfade (audio element)
  autoplay: boolean // keep playing similar songs when the queue ends
  /** Goes up each time a play starts, a replay of the same song included. */
  playId: number
  /** The current track is a live station: no length, not seekable. */
  live: boolean
  /** A Listen Along host decides what plays (see followRoom). */
  following: boolean
  playSource: PlaySource | null
}

interface PlayerActions {
  playTrack: (track: Track, context?: Track[], label?: string) => void
  /** Play one song and follow it with related songs. */
  playRadio: (track: Track) => void
  togglePlay: () => void
  /** Play or pause, whichever it is now. Safe to repeat. */
  setPlaying: (on: boolean) => void
  next: () => void
  prev: () => void
  seek: (seconds: number) => void
  setVolume: (v: number) => void
  toggleMute: () => void
  toggleShuffle: () => void
  cycleRepeat: () => void
  toggleLike: (track: Track) => void
  /** Like several at once, first = newest. Returns how many were new. */
  likeAll: (tracks: Track[]) => number
  isLiked: (id: string) => boolean
  playContext: (tracks: Track[], startId?: string, label?: string) => void
  appendToContext: (tracks: Track[]) => void
  getStats: () => PlayerStats
  // queue management
  addToQueue: (track: Track) => void
  removeFromQueue: (i: number) => void
  moveInQueue: (from: number, to: number) => void
  clearQueue: () => void
  playUpNext: (kind: 'user' | 'context', i: number) => void
  // playback extras
  setRate: (r: number) => void
  setCrossfade: (s: number) => void
  setSleepMinutes: (min: number) => void
  setSleepEndOfTrack: () => void
  clearSleep: () => void
  setAutoplay: (on: boolean) => void
  /**
   * Follow a Listen Along host at this speed: nothing here advances on its own,
   * and the listener's own speed is kept for later. Null stops following.
   */
  followRoom: (rate: number | null) => void
}

type PlayerContextValue = PlayerState & PlayerActions

const PlayerContext = createContext<PlayerContextValue | null>(null)

const LS = {
  recent: 'synapz:recent',
  recentAt: 'synapz:recentAt',
  volume: 'synapz:volume',
  stats: 'synapz:stats',
  rate: 'synapz:rate',
  crossfade: 'synapz:crossfade',
  autoplay: 'synapz:autoplay',
}

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? ((JSON.parse(raw) as T) ?? fallback) : fallback
  } catch {
    return fallback
  }
}

function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* ignore quota / private-mode errors */
  }
}

// Liked songs. The list keeps the key and shape older versions used: a cached
// old page may still open it, and would crash on anything but an array.
const LS_LIKED = 'synapz:liked'
const LS_LIKED_META = 'synapz:likedMeta'

const likes = createLikes(({ tracks, owner, pending }) => {
  storage().set(LS_LIKED, JSON.stringify(tracks))
  storage().set(LS_LIKED_META, JSON.stringify({ owner, pending }))
})

const readLikes = (key: string): unknown => {
  try {
    return JSON.parse(storage().get(key) || 'null')
  } catch {
    return null
  }
}

const loadLikes = () => likes.hydrate(readLikes(LS_LIKED), readLikes(LS_LIKED_META))
loadLikes()

export function PlayerProvider({ children }: { children: ReactNode }) {
  const { user, signedOut } = useAuth()

  // Two <audio> "decks" so we can crossfade one track into the next. With
  // crossfade off, only deck 0 is ever used — identical to a single element.
  const [decks] = useState<HTMLAudioElement[]>(() => {
    const mk = () => {
      const a = new Audio()
      a.preload = 'auto'
      return a
    }
    return [mk(), mk()]
  })
  const activeRef = useRef(0)
  const active = useCallback(() => decks[activeRef.current], [decks])
  const idle = useCallback(() => decks[activeRef.current ^ 1], [decks])

  const [currentTrack, setCurrentTrack] = useState<Track | null>(null)
  const [queue, setQueue] = useState<Track[]>([])
  const [index, setIndex] = useState(0)
  const [userQueue, setUserQueue] = useState<Track[]>([])
  const [isPlaying, setIsPlaying] = useState(false)
  const [isBuffering, setIsBuffering] = useState(false)
  const [progress, setProgress] = useState(0)
  const [duration, setDuration] = useState(0)
  const [volume, setVolumeState] = useState<number>(() => load(LS.volume, 80))
  const [muted, setMuted] = useState(false)
  const [shuffle, setShuffle] = useState(false)
  const [repeat, setRepeat] = useState<Repeat>('off')
  const liked = useSyncExternalStore(likes.subscribe, likes.get)
  const [recent, setRecent] = useState<Track[]>(() =>
    cleanTracks(load(LS.recent, []), { local: true }),
  )
  const [recentAt, setRecentAt] = useState<Record<string, number>>(() => load(LS.recentAt, {}))
  const [error, setError] = useState<string | null>(null)

  const [rate, setRateState] = useState<number>(() => load(LS.rate, 1))
  const [crossfade, setCrossfadeState] = useState<number>(() => load(LS.crossfade, 0))
  const [sleep, setSleep] = useState<SleepState>({ endsAt: null, endOfTrack: false })
  const [autoplay, setAutoplayState] = useState<boolean>(() => load(LS.autoplay, true))
  const [playSource, setPlaySource] = useState<PlaySource | null>(null)
  const [playId, setPlayId] = useState(0)
  const [followRate, setFollowRate] = useState<number | null>(null)
  const speed = followRate ?? rate

  const [stats] = useState(() => readTotals(load(LS.stats, null)))

  // Refs mirror state for use inside stable event handlers. Those of the queue,
  // the index and the current track are set together with the state instead: the
  // engine can move twice before React renders once.
  const queueRef = useRef(queue)
  const indexRef = useRef(index)
  const userQueueRef = useRef(userQueue)
  const shuffleRef = useRef(shuffle)
  const repeatRef = useRef(repeat)
  const queuedRef = useRef(false) // the current track came from the user's own queue
  const pastRef = useRef<Spot[]>([]) // what Previous goes back through
  const progressRef = useRef(0)
  const currentTrackRef = useRef<Track | null>(null)
  const isPlayingRef = useRef(false)
  const volRef = useRef(muted ? 0 : volume) // 0-100, effective (0 when muted)
  const volLevelRef = useRef(volume) // 0-100, stored level (ignores mute)
  const volBeforeRef = useRef(volume || 80) // the level before the last change
  const volChangedRef = useRef(0) // when that change last moved
  const speedRef = useRef(speed)
  const followRef = useRef<number | null>(null)
  const crossfadeRef = useRef(crossfade)
  const sleepRef = useRef(sleep)
  const autoplayRef = useRef(autoplay)
  const recentRef = useRef(recent)
  // --- song radio bookkeeping (see extendRadio) ---
  const radioActiveRef = useRef(false) // the queue is a radio and should refill
  const radioTokenRef = useRef(0) // bumped whenever the user starts something new
  const radioLoadingTokenRef = useRef<number | null>(null) // token of the fetch in flight
  const radioExtendedForRef = useRef<string | null>(null) // seed already asked about
  const radioAdvanceRef = useRef(false) // the queue ran out while waiting on a fetch
  const shufHistRef = useRef<number[]>([]) // recently shuffled-to indices (smart shuffle)
  // --- the engine ---
  // What the players (two <audio> decks and the YouTube IFrame) are meant to be
  // doing. They can't be asked: one that is still loading reports neither
  // playing nor paused, and what they do report arrives late.
  const wantRef = useRef(false) // playing, or trying to
  const startedRef = useRef(false) // this play has been heard, and is recorded
  const overRef = useRef<'ended' | 'failed' | null>(null) // why nothing sounds any more
  const failsRef = useRef(0) // tracks that failed since one last played
  const engineRef = useRef({
    started: () => {},
    ended: () => {},
    failed: (_why: string) => {},
    blocked: () => {},
    halt: () => {},
    advance: (): boolean => false,
  })
  useEffect(() => void (shuffleRef.current = shuffle), [shuffle])
  useEffect(() => void (repeatRef.current = repeat), [repeat])
  useEffect(() => void (progressRef.current = progress), [progress])
  useEffect(() => void (isPlayingRef.current = isPlaying), [isPlaying])
  useEffect(() => void (crossfadeRef.current = crossfade), [crossfade])
  useEffect(() => void (sleepRef.current = sleep), [sleep])
  useEffect(() => void (autoplayRef.current = autoplay), [autoplay])
  useEffect(() => void (recentRef.current = recent), [recent])

  // --- YouTube IFrame engine ---------------------------------------------
  const mountRef = useRef<HTMLDivElement>(null)
  const ytRef = useRef<any>(null)
  const ytReadyRef = useRef(false)
  const ytPollRef = useRef<number | undefined>(undefined)
  const pendingYtRef = useRef<string | null>(null)

  const stopYtPoll = useCallback(() => {
    if (ytPollRef.current !== undefined) {
      clearInterval(ytPollRef.current)
      ytPollRef.current = undefined
    }
  }, [])
  const startYtPoll = useCallback(() => {
    stopYtPoll()
    ytPollRef.current = window.setInterval(() => {
      const p = ytRef.current
      if (!p || !p.getCurrentTime) return
      setProgress(p.getCurrentTime() || 0)
      const d = p.getDuration ? p.getDuration() : 0
      if (d) setDuration(d)
    }, 500)
  }, [stopYtPoll])

  const loadYtApi = useCallback(() => {
    if (window.YT?.Player || document.getElementById('yt-iframe-api')) return
    const s = document.createElement('script')
    s.id = 'yt-iframe-api'
    s.src = 'https://www.youtube.com/iframe_api'
    // If the API can't load (ad-blocker, offline, CSP) a YouTube track would
    // otherwise spin forever — surface it and skip so autoplay isn't wedged.
    s.onerror = () => {
      s.remove() // the next YouTube track asks for it again
      if (isIframeTrack(currentTrackRef.current)) {
        engineRef.current.failed('YouTube player couldn’t load')
      }
    }
    document.body.appendChild(s)
  }, [])

  // Hand the waiting video to the YouTube player, or fetch the player first and
  // do it once that is ready.
  const openYt = useCallback(() => {
    if (!pendingYtRef.current || !wantRef.current) return
    if (!ytReadyRef.current) return loadYtApi()
    ytRef.current.loadVideoById(pendingYtRef.current)
    pendingYtRef.current = null
  }, [loadYtApi])

  useEffect(() => {
    let cancelled = false
    const create = () => {
      if (cancelled || !mountRef.current || ytRef.current || !window.YT?.Player) return
      const inner = document.createElement('div')
      mountRef.current.appendChild(inner)
      ytRef.current = new window.YT.Player(inner, {
        width: '100%',
        height: '100%',
        playerVars: { playsinline: 1, modestbranding: 1, rel: 0 },
        events: {
          onReady: () => {
            ytReadyRef.current = true
            try {
              ytRef.current.setVolume(volRef.current)
            } catch {
              /* noop */
            }
            openYt()
          },
          onStateChange: (e: any) => {
            // Stopping a video for an <audio> track still reports states here.
            if (!isIframeTrack(currentTrackRef.current)) return
            const S = window.YT.PlayerState
            if (e.data === S.PLAYING) {
              engineRef.current.started()
              try {
                ytRef.current.setPlaybackRate(speedRef.current)
              } catch {
                /* noop */
              }
              startYtPoll()
            } else if (e.data === S.BUFFERING) {
              if (wantRef.current) setIsBuffering(true)
            } else if (!startedRef.current) {
              // The previous video stopping to make way for this one.
            } else if (e.data === S.PAUSED) {
              engineRef.current.halt()
            } else if (e.data === S.ENDED) {
              stopYtPoll()
              engineRef.current.ended()
            }
          },
          onAutoplayBlocked: () => {
            if (isIframeTrack(currentTrackRef.current)) engineRef.current.blocked()
          },
          onError: () => {
            // e.g. video not embeddable / removed — skip to the next track.
            if (isIframeTrack(currentTrackRef.current)) {
              engineRef.current.failed('This track can’t be embedded')
            }
          },
        },
      })
    }

    if (window.YT?.Player) {
      create()
    } else {
      const prevCb = window.onYouTubeIframeAPIReady
      window.onYouTubeIframeAPIReady = () => {
        prevCb?.()
        create()
      }
      loadYtApi()
    }
    return () => {
      cancelled = true
      stopYtPoll()
    }
  }, [loadYtApi, openYt, startYtPoll, stopYtPoll])

  // -----------------------------------------------------------------------
  // Crossfade machinery: ramp the active deck out while the idle deck ramps in.
  const fadeRef = useRef<number | undefined>(undefined) // interval of the running fade
  const noFadeRef = useRef(false) // the next track wouldn't start: end this one plainly

  const endFade = useCallback(() => {
    clearInterval(fadeRef.current)
    fadeRef.current = undefined
  }, [])

  const cancelCrossfade = useCallback(() => {
    endFade()
    try {
      idle().pause()
    } catch {
      /* noop */
    }
    // Restore the active deck to full (base) volume.
    active().volume = volRef.current / 100
  }, [active, endFade, idle])

  // Every way playback can stop ends here, so nothing goes on showing a spinner
  // or a pause button for a track that isn't playing.
  const halt = useCallback(() => {
    wantRef.current = false
    radioAdvanceRef.current = false
    setIsPlaying(false)
    setIsBuffering(false)
  }, [])

  const blocked = useCallback(() => {
    halt()
    setError('Tap play once to allow audio, then it will work.')
  }, [halt])

  const startDeck = useCallback(
    (a: HTMLAudioElement) => {
      a.play().catch((err: any) => {
        // A failed load is reported by the element's error event, and AbortError
        // only means that the next track was loaded over this one.
        if (err?.name === 'NotAllowedError' && a.paused && a === active()) blocked()
      })
    },
    [active, blocked],
  )

  const loadAndPlay = useCallback(
    (track: Track) => {
      cancelCrossfade()
      stopYtPoll()
      wantRef.current = true
      startedRef.current = false
      overRef.current = null
      noFadeRef.current = false
      radioAdvanceRef.current = false
      setError(null)
      setCurrentTrack(track)
      currentTrackRef.current = track
      setProgress(0)
      setDuration(track.duration || 0)
      setIsBuffering(true)

      if (isIframeTrack(track)) {
        active().pause()
        pendingYtRef.current = track.id
        openYt()
      } else {
        pendingYtRef.current = null
        if (ytRef.current && ytReadyRef.current) {
          try {
            ytRef.current.stopVideo()
          } catch {
            /* noop */
          }
        }
        const a = active()
        a.volume = volRef.current / 100
        a.src = sourceUrl(playUrl(track))
        a.currentTime = 0 // or a seek the last track never got to would apply here
        startDeck(a)
      }
    },
    [active, cancelCrossfade, openYt, startDeck, stopYtPoll],
  )

  const userIdRef = useRef<string | null>(null)
  userIdRef.current = user?.id ?? null
  const pushRecent = useCallback((track: Track) => {
    recordPlay(track, userIdRef.current) // local timestamped log — feeds the recap and the mixes
    // A local file's stream URL is a path on this machine; it stays off the cloud.
    if (track.source !== 'local') cloudRecordPlay(track) // best-effort; no-op when signed out
    setRecent((prev) => {
      const deduped = [track, ...prev.filter((t) => t.id !== track.id)].slice(0, 30)
      save(LS.recent, deduped)
      return deduped
    })
    setRecentAt((prev) => {
      const updated = { ...prev, [track.id]: Date.now() }
      // Cap to the ~30 most recent so this map can't grow without bound.
      const entries = Object.entries(updated)
      if (entries.length > 40) {
        entries.sort((a, b) => b[1] - a[1])
        const trimmed: Record<string, number> = {}
        for (const [id, ts] of entries.slice(0, 40)) trimmed[id] = ts
        save(LS.recentAt, trimmed)
        return trimmed
      }
      save(LS.recentAt, updated)
      return updated
    })
    // Listening stats: count this play + keep the track for the dashboard.
    countPlay(stats, track)
    save(LS.stats, stats)
  }, [stats])

  // Called whenever sound actually starts, so also after a pause or a stall. The
  // first time in a play is what records it: a track that never starts is not one.
  const started = useCallback(() => {
    wantRef.current = true
    failsRef.current = 0
    if (overRef.current) {
      // Played again while the next track was being looked for.
      overRef.current = null
      radioAdvanceRef.current = false
    }
    setIsPlaying(true)
    setIsBuffering(false)
    if (startedRef.current || !currentTrackRef.current) return
    startedRef.current = true
    setPlayId((n) => n + 1)
    pushRecent(currentTrackRef.current)
  }, [pushRecent])

  // Accumulate real listening time (wall-clock) while something is playing.
  useEffect(() => {
    if (!isPlaying || isBuffering) return
    const iv = setInterval(() => {
      const s = stats
      s.listenedSec += 1
      const k = dayKey()
      s.daily[k] = (s.daily[k] || 0) + 1
      if (s.listenedSec % 15 === 0) {
        // Keep only the last ~40 days of daily totals (the dashboard shows 7);
        // otherwise s.daily accumulates one key per day forever.
        const days = Object.keys(s.daily)
        if (days.length > 40) {
          for (const d of days.sort().slice(0, days.length - 40)) delete s.daily[d]
        }
        save(LS.stats, s)
      }
    }, 1000)
    return () => {
      save(LS.stats, stats)
      clearInterval(iv)
    }
  }, [isPlaying, isBuffering, stats])

  // Auto-dismiss the error toast — otherwise a terminal failure (e.g. the last
  // track fails to load) leaves it stuck on screen forever, since it's only ever
  // cleared by the next successful load.
  useEffect(() => {
    if (!error) return
    const id = setTimeout(() => setError(null), 4500)
    return () => clearTimeout(id)
  }, [error])

  const getStats = useCallback((): PlayerStats => {
    const s = stats
    const entries = Object.entries(s.plays) as [string, number][]
    const topSongs = entries
      .filter(([id]) => s.tracks[id])
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([id, count]) => ({ track: s.tracks[id], count }))
    const artistAgg: Record<string, number> = {}
    for (const [id, count] of entries) {
      const t = s.tracks[id]
      if (t) artistAgg[t.artist] = (artistAgg[t.artist] || 0) + count
    }
    const topArtists = Object.entries(artistAgg)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([artist, count]) => ({ artist, count }))
    const week: { label: string; sec: number }[] = []
    for (let i = 6; i >= 0; i--) {
      const d = new Date()
      d.setDate(d.getDate() - i)
      week.push({
        label: d.toLocaleDateString(undefined, { weekday: 'short' }),
        sec: s.daily[dayKey(d)] || 0,
      })
    }
    const { listenedSec, totalPlays, uniqueTracks } = s
    return { listenedSec, totalPlays, uniqueTracks, topSongs, topArtists, week }
  }, [stats])

  const commitQueue = useCallback((list: Track[]) => {
    queueRef.current = list
    setQueue(list)
  }, [])
  const commitUserQueue = useCallback((list: Track[]) => {
    userQueueRef.current = list
    setUserQueue(list)
  }, [])
  const standAt = useCallback((i: number, queued = false) => {
    queuedRef.current = queued
    indexRef.current = i
    setIndex(i)
  }, [])

  // Move on to another place in the queue, leaving the current song for Previous
  // to come back to. Call before the current track changes.
  const moveTo = useCallback(
    (i: number, queued = false) => {
      const track = currentTrackRef.current
      if (track && overRef.current !== 'failed') {
        pastRef.current.push({ track, index: indexRef.current, queued: queuedRef.current })
        if (pastRef.current.length > 60) pastRef.current.shift()
      }
      standAt(i, queued)
    },
    [standAt],
  )

  const playAt = useCallback(
    (i: number) => {
      const q = queueRef.current
      if (i < 0 || i >= q.length) return
      moveTo(i)
      loadAndPlay(q[i])
    },
    [loadAndPlay, moveTo],
  )
  // A song from the user's own queue, dropping it and any before it from there.
  const playQueued = useCallback(
    (i: number) => {
      const track = userQueueRef.current[i]
      if (!track) return
      commitUserQueue(userQueueRef.current.slice(i + 1))
      moveTo(indexRef.current, true)
      loadAndPlay(track)
    },
    [commitUserQueue, loadAndPlay, moveTo],
  )

  // Starting anything new abandons the radio that was running: a fetch still
  // in flight must not append its songs to a queue the user has moved on from.
  // Previous stays within the new queue too.
  const resetRadio = useCallback(() => {
    radioTokenRef.current++
    radioActiveRef.current = false
    radioExtendedForRef.current = null
    radioAdvanceRef.current = false
    pastRef.current = []
  }, [])

  const playTrack = useCallback(
    (track: Track, context?: Track[], label?: string) => {
      resetRadio()
      setPlaySource({ kind: 'collection', label: label || '' })
      const list = context && context.length ? context : [track]
      const idx = Math.max(
        0,
        list.findIndex((t) => t.id === track.id),
      )
      commitQueue(list)
      standAt(idx)
      loadAndPlay(list[idx] ?? track)
    },
    [commitQueue, loadAndPlay, resetRadio, standAt],
  )

  const playContext = useCallback(
    (tracks: Track[], startId?: string, label?: string) => {
      if (!tracks.length) return
      const start = startId ? tracks.find((t) => t.id === startId) ?? tracks[0] : tracks[0]
      playTrack(start, tracks, label)
    },
    [playTrack],
  )

  // Append tracks to the END of the current context queue (used by playlist
  // import to stream in matches as they resolve, without interrupting playback).
  const appendToContext = useCallback((tracks: Track[]) => {
    const have = new Set(queueRef.current.map((t) => t.id))
    const fresh = tracks.filter((t) => t.id && !have.has(t.id))
    if (fresh.length) commitQueue([...queueRef.current, ...fresh])
  }, [commitQueue])

  // Compute the next track WITHOUT advancing — used by crossfade to preload.
  const peekNext = useCallback((): Spot | null => {
    if (repeatRef.current === 'one') return null
    if (userQueueRef.current.length) {
      return { track: userQueueRef.current[0], index: indexRef.current, queued: true }
    }
    const q = queueRef.current
    if (!q.length) return null
    if (shuffleRef.current && q.length > 1) return null // random pick happens at advance
    let i = indexRef.current + 1
    if (i >= q.length) {
      if (repeatRef.current === 'all') i = 0
      else return null
    }
    return { track: q[i], index: i, queued: false }
  }, [])

  // Playback no longer waits for the radio. If the last song is over, that is
  // the end; if it was still playing, it goes on.
  const stopWaiting = useCallback(() => {
    if (overRef.current) return halt()
    radioAdvanceRef.current = false
    setIsBuffering(false)
  }, [halt])

  // Song radio: add songs related to the CURRENT track to the end of the queue.
  //
  // Two callers. A radio refills itself in the background a few songs before it
  // runs out (`advance` false). And when any queue reaches its end with autoplay
  // on, playback is waiting on the result (`advance` true), so the first new
  // song is started as soon as it arrives.
  //
  // The token guards against the user starting something else mid-fetch: the
  // result of a fetch that began under an older token is dropped.
  const extendRadio = useCallback(
    async (advance: boolean) => {
      const seed = currentTrackRef.current
      if (!seed || !canStartRadio(seed)) return
      const token = radioTokenRef.current
      if (advance) {
        radioAdvanceRef.current = true
        setIsBuffering(true)
        if (overRef.current) setIsPlaying(false)
      }
      if (radioLoadingTokenRef.current === token) return // already fetching for this queue
      // A background refill asks once per seed; an empty answer isn't re-asked
      // every time the index changes.
      if (!advance && radioExtendedForRef.current === seed.id) return
      radioExtendedForRef.current = seed.id
      radioLoadingTokenRef.current = token
      const heard = [...queueRef.current, ...recentRef.current.slice(0, 30)]
      const recs = await recommendFor(seed, heard).catch(() => [] as Track[])
      if (radioLoadingTokenRef.current === token) radioLoadingTokenRef.current = null
      if (radioTokenRef.current !== token) return
      const have = new Set(queueRef.current.map((t) => t.id))
      const fresh = recs.filter((t) => t.id && !have.has(t.id))
      if (fresh.length) {
        commitQueue([...queueRef.current, ...fresh])
        if (!radioActiveRef.current) {
          // A collection ran out and has turned into a radio.
          radioActiveRef.current = true
          setPlaySource({ kind: 'radio', label: songName(seed).title })
        }
      }
      if (!radioAdvanceRef.current) return
      // Songs queued or imported during the wait come before the new ones.
      if (userQueueRef.current.length || queueRef.current.length > indexRef.current + 1) {
        engineRef.current.advance()
      } else stopWaiting()
    },
    [commitQueue, stopWaiting],
  )

  const playRadio = useCallback(
    (track: Track) => {
      resetRadio()
      // A song that can't seed a radio (a local file, a live stream) just plays.
      const radio = canStartRadio(track)
      radioActiveRef.current = radio
      setPlaySource({ kind: radio ? 'radio' : 'collection', label: radio ? songName(track).title : '' })
      commitQueue([track])
      standAt(0)
      loadAndPlay(track)
      // With autoplay off this is a single song: it plays and stops.
      if (radio && autoplayRef.current) void extendRadio(false)
    },
    [commitQueue, extendRadio, loadAndPlay, resetRadio, standAt],
  )

  // Keep a radio topped up: fetch the next batch while a few songs remain, so
  // it never has to stop and wait.
  useEffect(() => {
    if (!radioActiveRef.current || !autoplayRef.current) return
    if (queue.length - index <= 3) void extendRadio(false)
  }, [index, queue.length, extendRadio])

  // Go on to whatever comes next. False when nothing does.
  const advance = useCallback((): boolean => {
    if (userQueueRef.current.length) {
      playQueued(0)
      return true
    }
    const q = queueRef.current
    if (!q.length) return false
    if (shuffleRef.current && q.length > 1) {
      // Smart shuffle: avoid songs played recently this session until the pool
      // is exhausted, so you don't hear the same few tracks on repeat.
      const hist = shufHistRef.current
      const avoid = new Set(hist.slice(-Math.min(hist.length, Math.floor(q.length / 2))))
      avoid.add(indexRef.current)
      const pool: number[] = []
      for (let k = 0; k < q.length; k++) if (!avoid.has(k)) pool.push(k)
      let r: number
      if (pool.length) {
        r = pool[Math.floor(Math.random() * pool.length)]
      } else {
        r = indexRef.current
        while (r === indexRef.current) r = Math.floor(Math.random() * q.length)
      }
      hist.push(r)
      if (hist.length > 60) hist.shift()
      playAt(r)
      return true
    }
    let i = indexRef.current + 1
    if (i >= q.length) {
      if (repeatRef.current === 'all') i = 0
      else {
        // End of the queue — keep playing related songs if autoplay is on.
        const radio = autoplayRef.current && followRef.current === null
        if (!radio || !canStartRadio(currentTrackRef.current)) return false
        void extendRadio(true)
        return true
      }
    }
    playAt(i)
    return true
  }, [playAt, playQueued, extendRadio])

  const next = useCallback(() => {
    cancelCrossfade()
    advance()
  }, [advance, cancelCrossfade])

  const pause = useCallback(() => {
    halt()
    decks.forEach((d) => d.pause())
    if (isIframeTrack(currentTrackRef.current)) {
      try {
        ytRef.current?.pauseVideo()
      } catch {
        /* noop */
      }
    }
  }, [decks, halt])

  const resume = useCallback(() => {
    const t = currentTrackRef.current
    if (!t) {
      if (userQueueRef.current.length) next()
      else if (queueRef.current.length) playAt(0)
      return
    }
    // Neither player recovers from a failed load by being told to play.
    if (overRef.current === 'failed') return loadAndPlay(t)
    wantRef.current = true
    if (isIframeTrack(t)) {
      if (pendingYtRef.current) {
        setIsBuffering(true)
        openYt()
        return
      }
      try {
        ytRef.current?.playVideo()
      } catch {
        /* noop */
      }
      return
    }
    const a = active()
    if (fadeRef.current !== undefined) {
      // pause/resume both decks together mid-fade
      idle().play().catch(() => {})
      if (a.ended) return
    }
    startDeck(a)
  }, [active, idle, loadAndPlay, next, openYt, playAt, startDeck])

  const seekTo = useCallback(
    (seconds: number) => {
      const t = currentTrackRef.current
      if (!t || isLive(t) || overRef.current === 'failed' || !Number.isFinite(seconds)) return
      cancelCrossfade()
      // Going back into a song that ended, while the next is looked for, plays it.
      const again = radioAdvanceRef.current && overRef.current === 'ended'
      if (radioAdvanceRef.current) stopWaiting()
      if (isIframeTrack(t)) {
        try {
          ytRef.current?.seekTo(seconds, true)
        } catch {
          /* noop */
        }
      } else {
        active().currentTime = seconds
      }
      if (again) resume()
      setProgress(seconds)
      // Resync the Discord progress bar (desktop only; no-op elsewhere).
      pushPresence(currentTrackRef.current, {
        isPlaying: isPlayingRef.current,
        positionSec: seconds,
      })
    },
    [active, cancelCrossfade, resume, stopWaiting],
  )
  const seek = seekTo

  const prev = useCallback(() => {
    if (progressRef.current > 3 && !isLive(currentTrackRef.current)) {
      seekTo(0)
      return
    }
    const back = pastRef.current.pop()
    if (back) {
      standAt(back.index, back.queued)
      loadAndPlay(back.track)
      return
    }
    const q = queueRef.current
    if (!q.length) return
    let i = queuedRef.current ? indexRef.current : indexRef.current - 1
    if (i < 0) i = repeatRef.current === 'all' ? q.length - 1 : 0
    standAt(i)
    loadAndPlay(q[i])
  }, [loadAndPlay, seekTo, standAt])

  // Begin a crossfade into the next track (audio-element tracks only).
  const beginCrossfade = useCallback(
    (sel: Spot) => {
      const a = active()
      const b = idle()
      b.src = sourceUrl(playUrl(sel.track))
      b.volume = 0

      // Sized to what is left of this track, so the two ends meet.
      const length = ((a.duration - a.currentTime) / a.playbackRate) * 1000
      let elapsed = 0 // ms of fade progressed (accumulated only while playing)
      let last = Date.now()
      // The outgoing track has nothing more to play. Its clock can stop a moment
      // before the fade is through, and then the fade must not wait for it.
      const over = () => a.ended || !!a.error

      const id = window.setInterval(() => {
        const now = Date.now()
        const dt = now - last
        last = now
        // Freeze the fade while paused so pausing mid-fade doesn't silently
        // auto-advance to the next track.
        if (!wantRef.current) return
        if (b.error) return giveUp()
        elapsed += dt
        const vol = volRef.current / 100 // honor live volume/mute changes
        const frac = over() ? 1 : Math.min(1, elapsed / length)
        a.volume = vol * (1 - frac)
        b.volume = vol * frac
        if (frac >= 1) {
          endFade()
          a.pause()
          activeRef.current ^= 1 // idle deck is now the active one
          moveTo(sel.index, sel.queued)
          if (sel.queued) commitUserQueue(userQueueRef.current.slice(1))
          setCurrentTrack(sel.track)
          currentTrackRef.current = sel.track
          setProgress(b.currentTime)
          // A local file's length is only known to its deck.
          setDuration(Number.isFinite(b.duration) ? b.duration : sel.track.duration || 0)
          startedRef.current = false
          startDeck(b) // in case it stopped by itself; does nothing while it plays
          if (b.readyState > 2) engineRef.current.started()
          else setIsBuffering(true)
        }
      }, 50)
      fadeRef.current = id

      // The next deck couldn't start (dead/geo-blocked stream). Abort the fade
      // and keep the current track playing at full volume instead of ramping
      // it into silence — it is then followed normally when it ends.
      const giveUp = () => {
        noFadeRef.current = true
        cancelCrossfade()
        if (over()) engineRef.current.ended()
      }
      b.play().catch(() => fadeRef.current === id && wantRef.current && giveUp())
    },
    [active, cancelCrossfade, commitUserQueue, endFade, idle, moveTo, startDeck],
  )

  const togglePlay = useCallback(() => {
    if (wantRef.current) pause()
    else resume()
  }, [pause, resume])

  const setPlaying = useCallback(
    (on: boolean) => {
      if (on === wantRef.current) return
      if (!on) pause()
      // Following a host, this is called on every beat. A track that can't play
      // here waits for the host's next one instead of failing once a second.
      else if (followRef.current === null || overRef.current !== 'failed') resume()
    },
    [pause, resume],
  )

  // What follows a track that ended or failed. False when nothing does.
  const moveOn = useCallback((): boolean => {
    if (sleepRef.current.endOfTrack) {
      setSleep({ endsAt: null, endOfTrack: false })
      return false
    }
    // In a room the host picks the next one.
    return followRef.current === null && advance()
  }, [advance])

  // repeat-one / advance / sleep-end-of-track, shared by both engines.
  const ended = useCallback(() => {
    if (fadeRef.current !== undefined) return // crossfade is already handling the transition
    overRef.current = 'ended'
    startedRef.current = false // the same song again is another play
    const again =
      repeatRef.current === 'one' && followRef.current === null && !sleepRef.current.endOfTrack
    if (again) {
      seekTo(0)
      resume()
    } else if (!moveOn()) halt()
  }, [halt, moveOn, resume, seekTo])

  // The current track can't be played. Skip it, unless that keeps happening.
  const failed = useCallback(
    (why: string) => {
      overRef.current = 'failed'
      if (!wantRef.current) return // paused before it failed; playing tries again
      failsRef.current++
      const skipped = failsRef.current < MAX_FAILS && moveOn()
      if (!skipped) {
        failsRef.current = 0
        halt()
      }
      // After moving on, which clears the message of the track before.
      setError(skipped ? `${why} — skipping.` : `${why}.`)
    },
    [halt, moveOn],
  )

  useEffect(() => {
    engineRef.current = { started, ended, failed, blocked, halt, advance }
  }, [started, ended, failed, blocked, halt, advance])

  // Sleep timer: pause when a timed sleep elapses.
  useEffect(() => {
    if (!sleep.endsAt) return
    const iv = setInterval(() => {
      if (sleepRef.current.endsAt && Date.now() >= sleepRef.current.endsAt) {
        setPlaying(false)
        setSleep({ endsAt: null, endOfTrack: false })
      }
    }, 1000)
    return () => clearInterval(iv)
  }, [setPlaying, sleep.endsAt])

  const followRoom = useCallback(
    (r: number | null) => {
      if (r !== null && followRef.current === null) {
        cancelCrossfade()
        if (radioAdvanceRef.current) stopWaiting()
      }
      followRef.current = r
      setFollowRate(r)
    },
    [cancelCrossfade, stopWaiting],
  )

  // --- queue management ---------------------------------------------------
  const addToQueue = useCallback(
    (track: Track) => commitUserQueue([...userQueueRef.current, track]),
    [commitUserQueue],
  )
  const removeFromQueue = useCallback(
    (i: number) => commitUserQueue(userQueueRef.current.filter((_, idx) => idx !== i)),
    [commitUserQueue],
  )
  const moveInQueue = useCallback(
    (from: number, to: number) => {
      const updated = userQueueRef.current.slice()
      if (from < 0 || from >= updated.length || to < 0 || to >= updated.length) return
      const [it] = updated.splice(from, 1)
      updated.splice(to, 0, it)
      commitUserQueue(updated)
    },
    [commitUserQueue],
  )
  const clearQueue = useCallback(() => commitUserQueue([]), [commitUserQueue])
  const playUpNext = useCallback(
    (kind: 'user' | 'context', i: number) => (kind === 'user' ? playQueued(i) : playAt(i)),
    [playAt, playQueued],
  )

  // --- playback extras setters -------------------------------------------
  const setRate = useCallback((r: number) => {
    const clamped = Math.max(0.5, Math.min(2, r))
    setRateState(clamped)
    save(LS.rate, clamped)
  }, [])
  useEffect(() => {
    speedRef.current = speed
    decks.forEach((d) => {
      d.defaultPlaybackRate = speed // what loading the next track resets it to
      d.playbackRate = speed
    })
    try {
      ytRef.current?.setPlaybackRate(speed)
    } catch {
      /* noop */
    }
  }, [decks, speed])
  const setCrossfade = useCallback((s: number) => {
    const clamped = Math.max(0, Math.min(12, Math.round(s)))
    setCrossfadeState(clamped)
    crossfadeRef.current = clamped
    save(LS.crossfade, clamped)
  }, [])
  const setSleepMinutes = useCallback((min: number) => {
    setSleep({ endsAt: Date.now() + min * 60_000, endOfTrack: false })
  }, [])
  const setSleepEndOfTrack = useCallback(() => {
    cancelCrossfade() // this track is the last one, even if the next was fading in
    setSleep({ endsAt: null, endOfTrack: true })
  }, [cancelCrossfade])
  const clearSleep = useCallback(() => setSleep({ endsAt: null, endOfTrack: false }), [])

  const setAutoplay = useCallback((on: boolean) => {
    setAutoplayState(on)
    autoplayRef.current = on
    save(LS.autoplay, on)
  }, [])

  const setVolume = useCallback((v: number) => {
    const clamped = Math.max(0, Math.min(100, v))
    // A drag is many small steps. What unmuting should bring back is the level
    // before the first of them, not the last one above zero.
    const now = Date.now()
    if (now - volChangedRef.current > 500 && volLevelRef.current) {
      volBeforeRef.current = volLevelRef.current
    }
    volChangedRef.current = now
    setVolumeState(clamped)
    volLevelRef.current = clamped
    setMuted(clamped === 0)
    save(LS.volume, clamped)
  }, [])

  const toggleMute = useCallback(() => {
    if (volLevelRef.current) setMuted((m) => !m)
    else setVolume(volBeforeRef.current)
  }, [setVolume])
  const toggleShuffle = useCallback(() => setShuffle((s) => !s), [])
  const cycleRepeat = useCallback(
    () => setRepeat((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off')),
    [],
  )

  const isLiked = useCallback((id: string) => liked.some((t) => t.id === id), [liked])
  useEffect(() => resyncWhenBack(likes), [])
  useEffect(() => followOtherTabs(LS_LIKED_META, loadLikes), [])
  useEffect(() => {
    if (user) likes.setUser(user.id)
    else if (signedOut) likes.setUser(null)
  }, [user?.id, signedOut])

  // Apply volume / mute to the active deck + IFrame (skip while crossfading,
  // where the fade interval owns the deck volumes).
  useEffect(() => {
    const v = muted ? 0 : volume
    volRef.current = v
    if (fadeRef.current === undefined) active().volume = v / 100
    if (ytRef.current && ytReadyRef.current) {
      try {
        ytRef.current.setVolume(v)
      } catch {
        /* noop */
      }
    }
  }, [active, volume, muted])

  // Wire up <audio> events for BOTH decks; ignore events from the idle deck, and
  // the last ones of a deck that has made way for a YouTube track.
  useEffect(() => {
    const cleanups = decks.map((a) => {
      const isActive = () =>
        a === decks[activeRef.current] && !isIframeTrack(currentTrackRef.current)
      const onTime = () => {
        if (!isActive()) return
        setProgress(a.currentTime)
        // crossfade trigger: start fading near the end of an audio-el track
        if (
          fadeRef.current === undefined &&
          !noFadeRef.current &&
          wantRef.current &&
          followRef.current === null &&
          !sleepRef.current.endOfTrack &&
          crossfadeRef.current > 0 &&
          isAudioElTrack(currentTrackRef.current) &&
          a.duration &&
          a.duration - a.currentTime <= crossfadeRef.current
        ) {
          const sel = peekNext()
          if (sel && isAudioElTrack(sel.track)) beginCrossfade(sel)
        }
      }
      // A live station's length is infinite; the app shows it as having none.
      const onMeta = () => isActive() && setDuration(Number.isFinite(a.duration) ? a.duration : 0)
      // The browser itself can pause a deck. One that ended reports a pause too.
      const onPause = () => isActive() && a.paused && !a.ended && pause()
      const onWaiting = () => isActive() && wantRef.current && setIsBuffering(true)
      const onPlaying = () => isActive() && !a.paused && engineRef.current.started()
      const onEnded = () => isActive() && engineRef.current.ended()
      const onError = () => {
        if (!isActive() || !a.error || fadeRef.current !== undefined) return
        engineRef.current.failed('This track failed to load')
      }
      a.addEventListener('timeupdate', onTime)
      a.addEventListener('loadedmetadata', onMeta)
      a.addEventListener('durationchange', onMeta)
      a.addEventListener('pause', onPause)
      a.addEventListener('waiting', onWaiting)
      a.addEventListener('playing', onPlaying)
      a.addEventListener('ended', onEnded)
      a.addEventListener('error', onError)
      return () => {
        a.removeEventListener('timeupdate', onTime)
        a.removeEventListener('loadedmetadata', onMeta)
        a.removeEventListener('durationchange', onMeta)
        a.removeEventListener('pause', onPause)
        a.removeEventListener('waiting', onWaiting)
        a.removeEventListener('playing', onPlaying)
        a.removeEventListener('ended', onEnded)
        a.removeEventListener('error', onError)
      }
    })
    return () => cleanups.forEach((c) => c())
  }, [decks, beginCrossfade, pause, peekNext])

  // Media Session API — OS-level media keys & lockscreen controls.
  useEffect(() => {
    if (!('mediaSession' in navigator)) return
    const ms = navigator.mediaSession
    if (currentTrack) {
      ms.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist,
        artwork: currentTrack.artwork
          ? [{ src: currentTrack.artwork, sizes: '480x480', type: 'image/jpeg' }]
          : [],
      })
    }
    ms.setActionHandler('play', () => setPlaying(true))
    ms.setActionHandler('pause', () => setPlaying(false))
    ms.setActionHandler('nexttrack', () => next())
    ms.setActionHandler('previoustrack', () => prev())
  }, [currentTrack, setPlaying, next, prev])

  // Windows taskbar mini-player (desktop app only). Keeps the play/pause glyph
  // and the hover tooltip in step with the bar, and lets the thumbnail's own
  // transport buttons drive playback. The Media Session handlers above cover the
  // hardware media keys; this covers the taskbar preview, which Windows routes
  // through its own channel rather than through media keys.
  useEffect(() => {
    pushNowPlaying(currentTrack, { isPlaying })
  }, [currentTrack, isPlaying])

  useEffect(
    () =>
      onMediaControl((action) => {
        if (action === 'playpause') togglePlay()
        else if (action === 'next') next()
        else if (action === 'prev') prev()
        else if (action === 'volup') setVolume(volLevelRef.current + 5)
        else if (action === 'voldown') setVolume(volLevelRef.current - 5)
      }),
    [togglePlay, next, prev, setVolume],
  )

  // Discord Rich Presence (desktop app only — no-op on the web build). Fires on
  // track change + play/pause; Discord animates the progress bar itself from the
  // timestamps we send, so no per-second updates are needed. seekTo() re-pushes
  // to resync the bar after a scrub.
  useEffect(() => {
    if (currentTrack) pushPresence(currentTrack, { isPlaying, positionSec: progressRef.current })
    else clearPresence()
  }, [currentTrack, isPlaying])

  // Keyboard shortcuts (ignored while typing in a field).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      const input = el instanceof HTMLInputElement ? el.type : ''
      const typing =
        (input && input !== 'range' && input !== 'checkbox') ||
        el.tagName === 'TEXTAREA' ||
        el.isContentEditable
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return
      // A focused slider keeps its arrow keys, and a checkbox its Space.
      if (input === 'range' && e.code.startsWith('Arrow')) return
      if (input === 'checkbox' && e.code === 'Space') return
      switch (e.code) {
        case 'Space':
          e.preventDefault()
          togglePlay()
          break
        case 'ArrowRight':
          e.preventDefault()
          seekTo(progressRef.current + (e.shiftKey ? 10 : 5))
          break
        case 'ArrowLeft':
          e.preventDefault()
          seekTo(Math.max(0, progressRef.current - (e.shiftKey ? 10 : 5)))
          break
        case 'ArrowUp':
          e.preventDefault()
          // Use the stored level, not the effective volume (which is 0 when
          // muted) — otherwise ArrowUp while muted would reset volume to 5.
          setVolume(volLevelRef.current + 5)
          break
        case 'ArrowDown':
          e.preventDefault()
          setVolume(volLevelRef.current - 5)
          break
        case 'KeyN':
          next()
          break
        case 'KeyP':
          prev()
          break
        case 'KeyM':
          toggleMute()
          break
        case 'KeyS':
          toggleShuffle()
          break
        case 'KeyR':
          cycleRepeat()
          break
        case 'KeyL': {
          const t = currentTrackRef.current
          if (t) likes.toggle(t)
          break
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [togglePlay, seekTo, setVolume, next, prev, toggleMute, toggleShuffle, cycleRepeat])

  const value: PlayerContextValue = {
    currentTrack,
    queue,
    index,
    userQueue,
    isPlaying,
    isBuffering,
    progress,
    duration,
    volume,
    muted,
    shuffle,
    repeat,
    liked,
    recent,
    recentAt,
    error,
    rate,
    crossfade,
    sleep,
    canTuneAudio: isAudioElTrack(currentTrack),
    autoplay,
    playId,
    live: isLive(currentTrack),
    following: followRate !== null,
    playSource,
    playTrack,
    playRadio,
    playContext,
    appendToContext,
    togglePlay,
    setPlaying,
    next,
    prev,
    seek,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
    toggleLike: likes.toggle,
    likeAll: likes.add,
    isLiked,
    getStats,
    addToQueue,
    removeFromQueue,
    moveInQueue,
    clearQueue,
    playUpNext,
    setRate,
    setCrossfade,
    setSleepMinutes,
    setSleepEndOfTrack,
    clearSleep,
    setAutoplay,
    followRoom,
  }

  return (
    <PlayerContext.Provider value={value}>
      {children}
      {/*
        YouTube tracks (Bollywood/Hindi) must play through a YouTube IFrame, but
        we want them to feel native — no popup. The player is kept mounted at a
        real size but parked off-screen, so it streams audio from Google's CDN
        while the app's own player bar drives play/pause/seek/next. Audio-only,
        no visible video.
      */}
      <div ref={mountRef} className="yt-audio-host" aria-hidden="true" />
    </PlayerContext.Provider>
  )
}

export function usePlayer(): PlayerContextValue {
  const ctx = useContext(PlayerContext)
  if (!ctx) throw new Error('usePlayer must be used within PlayerProvider')
  return ctx
}
