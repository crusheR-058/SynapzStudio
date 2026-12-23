// The persistent player above the tab bar — mobile's answer to the web app's
// bottom player bar. Tapping it opens the full Now Playing screen.
//
// Mounted once in the root layout, over every screen, rather than swapped in as
// a custom tabBar: expo-router vendors its own bottom-tabs types, so wrapping
// BottomTabBar means importing from a build-internal path that a minor upgrade
// can move. On the tabs it sits above the bar; elsewhere, at the bottom edge.
//
// Its picture is the video itself when the song comes from YouTube: VideoHost lays
// the player over it.
//
// It carries a hairline progress line rather than a scrubber: at this height a
// draggable track is a mis-tap waiting to happen, and the full screen is one tap
// away for anyone who wants to seek.

import { Pressable, StyleSheet, View } from 'react-native'
import { useRouter, useSegments } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Play, Pause, SkipForward } from 'lucide-react-native'
import { songName } from '@core/songname'
import { usePlayer, usePosition } from '../lib/player'
import { themed, useColor } from '../lib/songLight'
import { Picture } from './Picture'
import { Room } from './Room'
import { Txt } from './Txt'
import { space, MINI_PLAYER_HEIGHT, TAB_BAR_HEIGHT } from './theme'

export const MINI_PICTURE_WIDTH = Math.round((MINI_PLAYER_HEIGHT * 16) / 9)

/** How far the mini player stands above the bottom of the screen. */
export function useMiniPlayerBottom(): number {
  const insets = useSafeAreaInsets()
  const screen: string = useSegments()[0]
  return insets.bottom + (screen === '(tabs)' ? TAB_BAR_HEIGHT : 0)
}

export function MiniPlayer() {
  const styles = useStyles()
  const color = useColor()
  const { track, isPlaying, toggle, next } = usePlayer()
  const positionSec = usePosition()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const bottom = useMiniPlayerBottom()
  const screen: string = useSegments()[0]

  // The player screen has all of this itself.
  if (!track || screen === 'player') return null

  const { title, by } = songName(track)
  const pct = track.duration > 0 ? Math.min(1, positionSec / track.duration) : 0
  const onTabs = bottom > insets.bottom

  return (
    <View style={[styles.wrap, onTabs ? { bottom } : { bottom: 0, paddingBottom: bottom }]}>
      <Room tone="window" />
      <Pressable
        style={styles.row}
        onPress={() => router.navigate('/player')}
        accessibilityRole="button"
        accessibilityLabel={`Now playing ${title}. Open player.`}
      >
        <Picture artwork={track.artwork} width={MINI_PICTURE_WIDTH} height={MINI_PLAYER_HEIGHT} />

        <View style={styles.meta}>
          <Txt variant="card" numberOfLines={1}>
            {title}
          </Txt>
          <Txt variant="caption" tone="dim" numberOfLines={1}>
            {by}
          </Txt>
        </View>

        <Pressable
          onPress={toggle}
          hitSlop={8}
          style={styles.play}
          accessibilityRole="button"
          accessibilityLabel={isPlaying ? 'Pause' : 'Play'}
        >
          {isPlaying ? (
            <Pause size={18} color={color.accentFg} fill={color.accentFg} />
          ) : (
            <Play size={18} color={color.accentFg} fill={color.accentFg} style={{ marginLeft: 2 }} />
          )}
        </Pressable>

        <Pressable
          onPress={next}
          hitSlop={8}
          style={styles.next}
          accessibilityRole="button"
          accessibilityLabel="Next song"
        >
          <SkipForward size={20} color={color.text} fill={color.text} />
        </Pressable>
      </Pressable>
      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${pct * 100}%` }]} />
      </View>
    </View>
  )
}

const useStyles = themed((color) => ({
  wrap: { position: 'absolute', left: 0, right: 0 },
  progressTrack: {
    ...StyleSheet.absoluteFill,
    bottom: undefined,
    left: MINI_PICTURE_WIDTH,
    height: 2,
    backgroundColor: color.panelStrong,
  },
  progressFill: { height: 2, backgroundColor: color.accent },
  row: { height: MINI_PLAYER_HEIGHT, flexDirection: 'row', alignItems: 'center' },
  meta: { flex: 1, paddingHorizontal: space.md },
  play: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.accent,
  },
  next: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: 6 },
}))
