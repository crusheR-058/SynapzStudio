// Now Playing. Slides over whatever tab you were on and dismisses back to it —
// the phone equivalent of the web app's expanded player.
//
// This screen is where the two-engine design stops being an implementation
// detail: a YouTube track shows its video, because the embed's terms require it
// stay visible and Play review looks for exactly that. So the picture at the top is
// the video itself, and a line under the name says when it stops.

import { useCallback, useEffect, useRef, useState } from 'react'
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native'
import { Image } from 'expo-image'
import { useIsFocused, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import {
  ChevronDown,
  Headphones,
  Heart,
  ListMusic,
  MoreHorizontal,
  Pause,
  Play,
  SkipBack,
  SkipForward,
} from 'lucide-react-native'
import type { Track } from '@core/types'
import { frameUrl } from '@core/look'
import { songName } from '@core/songname'
import { usePlayer, usePosition } from '../lib/player'
import { useVideoSlot } from '../lib/VideoHost'
import { goBack } from '../lib/nav'
import { useLikes } from '../lib/likes'
import { themed, useColor, useShown } from '../lib/songLight'
import { Lyrics } from '../ui/Lyrics'
import { Picture } from '../ui/Picture'
import { Screen } from '../ui/Room'
import { SeekBar } from '../ui/SeekBar'
import { TrackMenu } from '../ui/TrackMenu'
import { Txt } from '../ui/Txt'
import { radius, space, WIDE } from '../ui/theme'

const EDGE = 22

export default function PlayerScreen() {
  const styles = useStyles()
  const color = useColor()
  const { width, height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const { track, isPlaying, toggle, next, prev, needsVideo } = usePlayer()
  const { claim } = useVideoSlot()
  const { scene } = useShown()
  const stageRef = useRef<View>(null)
  const { isLiked, toggle: toggleLike } = useLikes()
  const [menuFor, setMenuFor] = useState<Track | null>(null)

  // Measured in WINDOW coordinates, because VideoHost lives at the root of the
  // tree and its absolute offsets are relative to the window, not to this screen.
  const place = useCallback(
    () =>
      stageRef.current?.measureInWindow((x, y, w, h) => claim({ x, y, width: w, height: h })),
    [claim],
  )

  // Hand the slot back when this screen closes or another one covers it, so the
  // video goes back to the mini player instead of staying expanded over them.
  const focused = useIsFocused()
  useEffect(() => {
    if (!focused) return
    place()
    return () => claim(null)
  }, [focused, place, claim])

  useEffect(() => {
    if (!track) router.dismissTo('/')
  }, [track, router])

  if (!track) return null

  const { title, by } = songName(track)
  const liked = isLiked(track.id)

  return (
    <Screen style={{ paddingTop: insets.top, paddingBottom: insets.bottom + space.lg }}>
      <Image
        source={frameUrl(track.artwork, scene, 'mq') || track.artwork}
        style={styles.glow}
        contentFit="cover"
        blurRadius={40}
        transition={900}
      />
      <View style={styles.topBar}>
        <Pressable
          onPress={goBack}
          hitSlop={14}
          accessibilityRole="button"
          accessibilityLabel="Close player"
        >
          <ChevronDown size={26} color={color.text} />
        </Pressable>
        <Pressable
          onPress={() => router.push('/queue')}
          hitSlop={14}
          accessibilityRole="button"
          accessibilityLabel="Show queue"
        >
          <ListMusic size={22} color={color.text} />
        </Pressable>
      </View>

      {needsVideo ? (
        // A placeholder the real player is positioned over.
        <View
          ref={stageRef}
          style={{ width, height: Math.round((width * 9) / 16), backgroundColor: '#000' }}
          onLayout={() => focused && place()}
        />
      ) : (
        <Picture
          key={track.id}
          artwork={track.artwork}
          large={track.artworkLarge || track.artwork}
          width={width}
          // Whole, unless that would leave the words no room.
          height={Math.min(width, height - insets.top - insets.bottom - 460)}
        />
      )}

      <Lyrics track={track} />

      <View style={styles.meta}>
        <View style={{ flex: 1 }}>
          <Txt variant="title" numberOfLines={2} style={title.length > 26 && styles.long}>
            {title}
          </Txt>
          <Txt tone="dim" numberOfLines={1}>
            {by}
          </Txt>
          {needsVideo && (
            <Txt variant="caption" tone="dim">
              From YouTube: stops when the phone locks
            </Txt>
          )}
        </View>
        <Pressable
          onPress={() => toggleLike(track)}
          hitSlop={10}
          style={styles.action}
          accessibilityRole="button"
          accessibilityLabel={liked ? 'Unlike' : 'Like'}
        >
          <Heart
            size={22}
            color={liked ? color.accent : color.text}
            fill={liked ? color.accent : 'transparent'}
          />
        </Pressable>
        <Pressable
          onPress={() => setMenuFor(track)}
          hitSlop={10}
          style={styles.action}
          accessibilityRole="button"
          accessibilityLabel="More options"
        >
          <MoreHorizontal size={22} color={color.text} />
        </Pressable>
      </View>

      <Scenes track={track} />

      <View style={styles.transport}>
        <Pressable
          onPress={() => router.push('/listen')}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Listen along with friends"
        >
          <Headphones size={24} color={color.text} />
        </Pressable>
        <Pressable
          onPress={prev}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Previous song"
        >
          <SkipBack size={28} color={color.text} fill={color.text} />
        </Pressable>
        <Pressable
          onPress={toggle}
          style={styles.play}
          accessibilityRole="button"
          accessibilityLabel={isPlaying ? 'Pause' : 'Play'}
        >
          {isPlaying ? (
            <Pause size={30} color={color.accentFg} fill={color.accentFg} />
          ) : (
            <Play size={30} color={color.accentFg} fill={color.accentFg} style={{ marginLeft: 3 }} />
          )}
        </Pressable>
        <Pressable
          onPress={next}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Next song"
        >
          <SkipForward size={28} color={color.text} fill={color.text} />
        </Pressable>
        {/* Balances the headphones, so that Play is in the middle. */}
        <View style={{ width: 24 }} />
      </View>

      <TrackMenu track={menuFor} onClose={() => setMenuFor(null)} />
    </Screen>
  )
}

/** The song's own frames along its timeline, each where it is from, to jump to. */
function Scenes({ track }: { track: Track }) {
  const styles = useStyles()
  const { scene, look } = useShown()
  const { seek } = usePlayer()
  const position = usePosition()
  const { width } = useWindowDimensions()
  const cue = Math.min(80, Math.floor((width - EDGE * 2) / 4) - 6)
  const film = track.duration > 0 && !!frameUrl(track.artwork, 1, 'mq')
  return (
    <View style={styles.scenes}>
      {film && (
        <View style={styles.cues}>
          {[1, 2, 3].map((n) => (
            <Pressable
              key={n}
              onPress={() => seek((track.duration * n) / 4)}
              style={[styles.cue, { left: `${n * 25}%`, marginLeft: -cue / 2 - 2 }]}
              accessibilityRole="button"
              accessibilityLabel={`Go to ${fmt((track.duration * n) / 4)}`}
            >
              <View style={[styles.frame, n === scene && styles.frameOn]}>
                <Picture
                  artwork={track.artwork}
                  frame={n}
                  crop={look?.crop}
                  width={cue}
                  height={Math.round(cue / WIDE)}
                  style={{ borderRadius: 5 }}
                />
              </View>
              <View style={[styles.pin, n === scene && styles.pinOn]} />
            </Pressable>
          ))}
        </View>
      )}
      <SeekBar positionSec={position} durationSec={track.duration} onSeek={seek} />
      <View style={styles.times}>
        <Txt variant="caption" tone="dim">
          {fmt(position)}
        </Txt>
        <Txt variant="caption" tone="dim">
          {fmt(track.duration)}
        </Txt>
      </View>
    </View>
  )
}

function fmt(sec: number): string {
  if (!sec || sec < 0) return '0:00'
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

const useStyles = themed((color) => ({
  glow: { ...StyleSheet.absoluteFill, opacity: 0.4 },
  topBar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: EDGE,
  },
  meta: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: EDGE },
  long: { fontSize: 25, lineHeight: 31 },
  action: { padding: space.sm },
  scenes: { paddingHorizontal: EDGE, paddingTop: space.md },
  cues: { height: 50, marginBottom: -11 },
  cue: { position: 'absolute', top: 0, alignItems: 'center' },
  frame: { borderRadius: 7, borderWidth: 2, borderColor: 'transparent', opacity: 0.6 },
  frameOn: { borderColor: color.accent, opacity: 1 },
  pin: { width: 2, height: 10, marginTop: 1, backgroundColor: color.panelHover },
  pinOn: { backgroundColor: color.accent },
  times: { flexDirection: 'row', justifyContent: 'space-between', marginTop: -4 },
  transport: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: EDGE + 4,
    paddingTop: space.sm,
  },
  play: {
    width: 68,
    height: 68,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.accent,
  },
}))
