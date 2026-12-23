// The Audius audio engine: background playback with lockscreen controls.
//
// Built on expo-audio, after react-native-track-player turned out not to compile
// against React Native 0.86 at all — its MusicModule.kt passes a Bundle? where
// the newer Kotlin signatures require a Bundle, so :compileDebugKotlin fails
// outright. That was not a New Architecture warning to work around; the library
// simply cannot build on this SDK.
//
// Nothing is lost by dropping it. expo-audio 57 ships a real MediaSession
// (AudioControlsService / AudioMediaSessionCallback), which is the only reason
// track-player was here. And it removes a whole class of risk: expo-audio is
// versioned with the SDK, so it cannot fall out of step with it.

import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio'
import type { Track } from '@core/types'
import { playUrl } from '@core/audius'
import type { PlaybackEngine } from './player'

export interface AudioEvents {
  /** The track played to its end. */
  onEnded: () => void
  /** The track could not be loaded, or its stream broke. */
  onFailed: () => void
  /** Sound started or stopped, also from the lock screen, a headset or a call. */
  onPlaying: (on: boolean) => void
}

let player: AudioPlayer | null = null
let configured = false
let events: AudioEvents | null = null
let sub: { remove: () => void } | null = null
/** Counts loads and stops, so a load that was overtaken while waiting gives up. */
let turn = 0
/** The track played out. A native player stays at the end until it is rewound. */
let finished = false

/** The app runs its own queue and state; the engine reports what happens to it. */
export function setAudioEvents(next: AudioEvents | null): void {
  events = next
}

async function ensureMode(): Promise<void> {
  if (configured) return
  await setAudioModeAsync({
    playsInSilentMode: true,
    shouldPlayInBackground: true,
    shouldRouteThroughEarpiece: false,
    // Lock-screen controls only appear for a session that doesn't mix.
    interruptionMode: 'doNotMix',
  })
  configured = true
}

function release(): void {
  sub?.remove()
  sub = null
  finished = false
  if (!player) return
  try {
    player.clearLockScreenControls()
    // remove() alone only forgets the player, and it would go on sounding until
    // it happened to be garbage collected.
    player.pause()
    player.remove()
    player.release()
  } catch {
    /* already gone */
  }
  player = null
}

async function open(track: Track, mine: number): Promise<void> {
  await ensureMode()
  if (mine !== turn) return
  // A fresh player per track: reusing one across sources leaks the previous
  // stream's buffered state and occasionally resumes at the old position.
  release()

  const uri = playUrl(track)
  if (!uri) throw new Error(`Track ${track.id} has no stream URL`)
  // The session stays active: pausing the outgoing player would otherwise shut
  // it down under the next one, which iOS doesn't let a background app reopen.
  const p = createAudioPlayer({ uri }, { keepAudioSessionActive: true })
  player = p

  // This is NOT only about showing controls. On Android, sustained background
  // playback requires an active media session — without it the OS stops the
  // audio after roughly three minutes, which would look like a random cutout
  // rather than a missing feature.
  p.setActiveForLockScreen(
    true,
    {
      title: track.title,
      artist: track.artist,
      artworkUrl: track.artworkLarge || track.artwork,
    },
    { showSeekForward: true, showSeekBackward: true, isLiveStream: false },
  )

  let sounding = false
  sub = p.addListener('playbackStatusUpdate', (status) => {
    // Guard on identity: a status from the outgoing player can arrive after a
    // skip and would advance the queue a second time.
    if (player !== p) return
    if (status.error) return events?.onFailed()
    if (status.didJustFinish) {
      finished = true
      sounding = false
      return events?.onEnded()
    }
    // Waiting for data also reads as not playing on iOS, but nobody paused it.
    if (status.isBuffering || status.playing === sounding) return
    sounding = status.playing
    events?.onPlaying(sounding)
  })
}

export const audioEngine: PlaybackEngine = {
  backgroundCapable: true,

  async load(track: Track) {
    const mine = ++turn
    try {
      await open(track, mine)
    } catch {
      if (mine === turn) events?.onFailed()
    }
  },

  async play() {
    await ensureMode()
    if (finished) await player?.seekTo(0)
    finished = false
    player?.play()
  },

  async pause() {
    player?.pause()
  },

  async seek(sec: number) {
    finished = false
    await player?.seekTo(Math.max(0, sec))
  },

  async stop() {
    // Full release rather than pause: this runs when handing off to the YouTube
    // engine, and a paused-but-loaded player leaves a stale lockscreen entry
    // advertising a track that is no longer playing.
    turn++
    release()
  },
}

/** Current position in seconds, or null when nothing is loaded. */
export function audioPosition(): number | null {
  return player ? player.currentTime : null
}
