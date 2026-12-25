// The YouTube player, mounted ONCE at the root of the app and kept out of sight.
//
// It used to live inside the Now Playing screen, which made the app behave the
// way it did: 12,759 of the ~12,800 tracks are YouTube ids, so for almost every
// song, tapping it from a list registered no engine at all and played silence
// while the mini player claimed otherwise — and navigating away from the player
// screen unmounted the WebView and killed playback mid-song.
//
// Mounted here it survives navigation, so playback continues while you browse,
// and a tap anywhere in the app starts the music immediately. The frame moves
// and resizes rather than being remounted, because remounting reloads the video
// and restarts it from zero.
//
// People press a song to hear it, so its video is never shown: the screens show the
// song's picture, and the player is parked beside the screen, like on the website.
// Only an ad comes into view, over the picture in Now Playing. YouTube plays one
// before many songs, and whoever hears it has to be able to skip it.
//
// Parked, but never hidden or taken out of the tree: Android pauses the video of a
// page it counts as hidden, and the song with it. That is also why the audio stops
// when the phone is locked — no embed can do otherwise. And Google Play only takes
// an app that keeps this player in view: see STORE.md.

import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState, StyleSheet, View, useWindowDimensions } from 'react-native'
import { useSegments } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import YoutubePlayer, { type YoutubeIframeRef } from 'react-native-youtube-iframe'
import { PLAYER_BAR_HEIGHT } from '../ui/theme'
import { usePlayer, type PlaybackEngine } from './player'
import { hear, type Heard } from './youtube'

/** The sound is the same at any size, but a larger video takes more data. */
const PARKED = { left: -1000, top: 0, width: 132, height: 74 }
const SILENCE: Heard = { state: '', started: false, waiting: 'load' }
/** How long YouTube's player may take to load. A slow connection needs a good while. */
const PATIENCE_MS = 30_000

export function VideoHost() {
  const {
    track, isPlaying, needsVideo, waiting, setWaiting, following,
    ended, failed, setPlaying, setPosition, registerEngine,
  } = usePlayer()
  const screen: string = useSegments()[0]
  const { width } = useWindowDimensions()
  const { top } = useSafeAreaInsets()
  const ytRef = useRef<YoutubeIframeRef>(null)
  const videoId = needsVideo && track ? track.id : null
  const shownId = useRef<string | null>(null)

  const heard = useRef<Heard>(SILENCE)
  const [started, setStarted] = useState(false)
  /** Where to jump to once the song has begun: YouTube can't do it any sooner. */
  const target = useRef<number | null>(null)
  const pausing = useRef<ReturnType<typeof setTimeout>>(undefined)
  /** The page that YouTube's player is in. When one is dead, the next song gets a new one. */
  const [page, setPage] = useState(0)
  const health = useRef<'loading' | 'ready' | 'dead'>('loading')

  useEffect(() => {
    shownId.current = videoId
    heard.current = SILENCE
    target.current = null
    setStarted(false)
    setWaiting(videoId ? SILENCE.waiting : null)
    return () => clearTimeout(pausing.current)
  }, [videoId, page, setWaiting])

  const lost = useCallback(
    (skip?: boolean) => {
      health.current = 'dead'
      setWaiting(SILENCE.waiting)
      failed(skip)
    },
    [failed, setWaiting],
  )

  useEffect(() => {
    health.current = 'loading'
  }, [needsVideo, page])

  // While YouTube is out of reach, its page stays empty and doesn't say so.
  useEffect(() => {
    if (!needsVideo || !isPlaying) return
    const id = setTimeout(() => health.current === 'loading' && lost(false), PATIENCE_MS)
    return () => clearTimeout(id)
  }, [needsVideo, page, isPlaying, lost])

  // Registered once, for the life of the app. Transport runs through the `play`
  // prop rather than imperative calls, so play/pause are deliberately no-ops;
  // seek is the only thing that needs the ref.
  useEffect(() => {
    const jump = (sec: number) => {
      if (heard.current.started) ytRef.current?.seekTo(sec, true)
      else target.current = sec
    }
    const engine: PlaybackEngine = {
      backgroundCapable: false,
      async load(t) {
        if (health.current === 'dead') return setPage((n) => n + 1)
        // The frame ignores a video it already holds, so playing it again from
        // the top has to be a seek.
        if (t.id === shownId.current) jump(0)
      },
      async play() {},
      async pause() {},
      async seek(sec: number) {
        // The library pastes this into a script for the WebView, so nothing but
        // a real number may get through.
        if (Number.isFinite(sec)) jump(sec)
      },
      async stop() {},
    }
    registerEngine('embed', engine)
    return () => registerEngine('embed', null)
  }, [registerEngine])

  const onState = (state: string) => {
    if (health.current === 'dead') return
    heard.current = hear(heard.current, state)
    setStarted(heard.current.started)
    setWaiting(heard.current.waiting)
    clearTimeout(pausing.current)
    if (state === 'playing') {
      setPlaying(true)
      if (target.current !== null) ytRef.current?.seekTo(target.current, true)
      target.current = null
    }
    // Paused from outside, by a phone call for example. That pauses a room guest's
    // sound, not the room: see AudioHost.
    if (state === 'paused' && !following) {
      // A song also reports this as it makes way for the next one. But timers stand
      // still while the app isn't in front, and nothing makes way there.
      if (AppState.currentState === 'active')
        pausing.current = setTimeout(() => setPlaying(false), 300)
      else setPlaying(false)
    }
    if (state === 'ended') ended()
  }

  // Position comes from the embed while it owns playback.
  useEffect(() => {
    if (!videoId || !isPlaying || !started) return
    let live = true
    const id = setInterval(() => {
      void ytRef.current?.getCurrentTime().then((t) => {
        // An answer about the previous video would put this one at its position.
        if (live && typeof t === 'number') setPosition(t)
      })
    }, 500)
    return () => {
      live = false
      clearInterval(id)
    }
  }, [videoId, isPlaying, started, setPosition])

  if (!videoId) return null

  const at =
    waiting === 'ad' && screen === 'player'
      ? { left: 0, top: top + PLAYER_BAR_HEIGHT, width, height: Math.round((width * 9) / 16) }
      : PARKED

  return (
    <View aria-hidden={at === PARKED} style={[styles.frame, at]}>
      <YoutubePlayer
        key={page}
        ref={ytRef}
        width={at.width}
        height={at.height}
        videoId={videoId}
        play={isPlaying}
        // On Android, YouTube otherwise ignores `play` until the video has been tapped.
        forceAndroidAutoplay
        onReady={() => {
          if (health.current === 'loading') health.current = 'ready'
        }}
        onChangeState={onState}
        onError={() => lost()}
        initialPlayerParams={{ controls: false, modestbranding: true, rel: false }}
        webViewProps={{
          allowsInlineMediaPlayback: true,
          // Without this the embed waits for a tap inside the WebView, and
          // nobody can reach it there.
          mediaPlaybackRequiresUserAction: false,
          onError: () => lost(false),
          onRenderProcessGone: () => lost(),
        }}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  frame: {
    position: 'absolute',
    overflow: 'hidden',
    backgroundColor: '#000',
  },
})
