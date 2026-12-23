// The room the song is in: the colour behind everything. When the song's picture
// changes, it goes over gently into the next colour.

import { useState, type ReactNode } from 'react'
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import Animated, { Easing, FadeIn } from 'react-native-reanimated'
import { useColor } from '../lib/songLight'

const fill = StyleSheet.absoluteFill
const gently = FadeIn.duration(900).easing(Easing.linear)

export function Room({
  tone = 'ground',
  fade,
  style = fill,
}: {
  tone?: 'ground' | 'window'
  /** Rise out of what is behind it, for the foot of a picture. */
  fade?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const color = useColor()[tone]
  const [at, setAt] = useState({ now: color, was: color })
  if (at.now !== color) setAt({ now: color, was: at.now })

  const paint = (c: string) =>
    fade ? (
      <LinearGradient colors={[`${c}00`, `${c}b0`, c]} locations={[0, 0.6, 1]} style={fill} />
    ) : (
      <View style={[fill, { backgroundColor: c }]} />
    )
  return (
    <View style={style} pointerEvents="none">
      {paint(at.was)}
      <Animated.View key={at.now} entering={gently} style={fill}>
        {paint(at.now)}
      </Animated.View>
    </View>
  )
}

/** What every screen stands in. */
export function Screen({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ flex: 1 }, style]}>
      <Room />
      {children}
    </View>
  )
}
