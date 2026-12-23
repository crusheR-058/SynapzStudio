// Mounts the audio engine and keeps the UI's position in step with it.
// Renders nothing.
//
// Previously this chose between two backends at runtime, because
// react-native-track-player might not start. It cannot start — it does not
// compile against RN 0.86 — so it is gone, and with it the fallback machinery.
// One engine, no branch, no "which one did I get" question at runtime.

import { useEffect } from 'react'
import { usePlayer } from './player'
import { audioEngine, audioPosition, setAudioEvents } from './audioEngine'

export function AudioHost() {
  const {
    registerEngine, setPosition, setPlaying, needsVideo, isPlaying, following, ended, failed,
  } = usePlayer()

  useEffect(() => {
    registerEngine('audio', audioEngine)
    return () => registerEngine('audio', null)
  }, [registerEngine])

  // End-of-track advances the app's queue. Registered separately from the
  // engine so the callbacks always point at the current ones.
  useEffect(() => {
    setAudioEvents({
      onEnded: ended,
      onFailed: failed,
      // A room guest's phone call pauses the sound, not the room. Passed on, the
      // next tick would press play again in the middle of the call.
      onPlaying: (on) => {
        if (on || !following) setPlaying(on)
      },
    })
    return () => setAudioEvents(null)
  }, [ended, failed, following, setPlaying])

  useEffect(() => {
    // Only while this engine owns playback. During a YouTube track the player is
    // released and reports nothing, and the embed reports its own position.
    if (needsVideo || !isPlaying) return
    const id = setInterval(() => {
      const pos = audioPosition()
      if (pos != null) setPosition(pos)
    }, 500)
    return () => clearInterval(id)
  }, [needsVideo, isPlaying, setPosition])

  return null
}
