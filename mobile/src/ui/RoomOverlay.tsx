// What the people in a Listen Along room send, over whatever screen is open: emojis float
// up, and a message shows for a moment. A tap on the message opens the room.

import { useEffect } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { useRouter, useSegments } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Animated, {
  Easing,
  ReduceMotion,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import { REACTION_MS, useListenAlong, type LiveReaction } from '../lib/listenAlong'
import { themed } from '../lib/songLight'
import { Txt } from './Txt'
import { radius, space } from './theme'

export function RoomOverlay() {
  const styles = useStyles()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const screen: string = useSegments()[0]
  const { reactions, news } = useListenAlong()
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {reactions.map((r) => (
        <Floating key={r.key} reaction={r} />
      ))}
      {/* The room itself shows it in the chat. */}
      {news && screen !== 'listen' && (
        <Pressable
          style={[styles.news, { top: insets.top + space.sm }]}
          onPress={() => router.navigate('/listen')}
          accessibilityRole="button"
          accessibilityLiveRegion="polite"
        >
          <Txt variant="label" tone="accent" numberOfLines={1}>
            {news.name}
          </Txt>
          <Txt numberOfLines={3}>{news.text}</Txt>
        </Pressable>
      )}
    </View>
  )
}

function Floating({ reaction: { key, emoji, name } }: { reaction: LiveReaction }) {
  const styles = useStyles()
  // With animations switched off on the phone it stands still for as long.
  const still = useReducedMotion()
  const rise = useSharedValue(0)
  useEffect(() => {
    rise.set(
      withTiming(1, {
        duration: REACTION_MS,
        easing: Easing.out(Easing.quad),
        reduceMotion: ReduceMotion.Never,
      }),
    )
  }, [rise])
  const rising = useAnimatedStyle(() => ({
    opacity: interpolate(rise.get(), [0, 0.12, 1], [0, 1, 0]),
    transform: [
      { translateY: -240 * rise.get() },
      { scale: interpolate(rise.get(), [0, 0.12, 1], [0.6, 1.1, 1]) },
    ],
  }))
  return (
    <Animated.View
      // Spread across the width by key so a burst doesn't stack in one column.
      style={[styles.floating, { left: `${4 + ((key * 29) % 72)}%` }, !still && rising]}
      pointerEvents="none"
    >
      <Txt style={styles.emoji}>{emoji}</Txt>
      <Txt variant="caption" style={styles.name} numberOfLines={1}>
        {name}
      </Txt>
    </Animated.View>
  )
}

const useStyles = themed((color) => ({
  // From the middle, where neither the song's picture nor the keyboard is.
  floating: { position: 'absolute', bottom: '45%', maxWidth: '24%', alignItems: 'center' },
  emoji: { fontSize: 34, lineHeight: 44 },
  name: {
    paddingHorizontal: space.sm,
    borderRadius: radius.sm,
    overflow: 'hidden',
    backgroundColor: `${color.shade}b0`,
  },
  news: {
    position: 'absolute',
    left: space.lg,
    right: space.lg,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    borderRadius: radius.xl,
    backgroundColor: color.window,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.hairline,
    elevation: 8,
  },
}))
