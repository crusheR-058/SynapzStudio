// Text primitive. Every string in the app goes through this so the type scale
// in theme.ts is the only place sizes are decided — the same discipline the web
// app gets from its CSS classes.

import { Text, type TextProps, type StyleProp, type TextStyle } from 'react-native'
import { useColor } from '../lib/songLight'
import { typo } from './theme'

type Variant = keyof typeof typo
type Tone = 'text' | 'dim' | 'accent' | 'accentFg'

export function Txt({
  variant = 'body',
  tone = 'text',
  style,
  ...rest
}: TextProps & { variant?: Variant; tone?: Tone; style?: StyleProp<TextStyle> }) {
  const color = useColor()
  return (
    <Text {...rest} style={[typo[variant], { color: color[tone], includeFontPadding: false }, style]} />
  )
}
