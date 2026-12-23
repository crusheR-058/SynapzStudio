// A song's picture, cut to fill a box of any shape.
//
// YouTube's own covers are adverts, so its songs show a plain frame of the video
// instead (see core/look.ts). A square album cover is shown whole, on a blurred copy
// of itself.

import { memo, useState } from 'react'
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { Image } from 'expo-image'
import { frameUrl, type Look } from '@core/look'
import { useColor, useShown } from '../lib/songLight'

export const Picture = memo(function Picture({
  artwork,
  large,
  frame = 2,
  crop,
  width,
  height,
  style,
}: {
  artwork: string
  /** The bigger cover. With it, the picture is a big one: sharper, and it fades in slowly. */
  large?: string
  /** Which frame of a video; 0 when they are all black. */
  frame?: number
  /**
   * shortcut: only the shown song's frames are read for black bars. In a list, an old
   * film keeps those at its sides; read each row's frame if that bothers anyone.
   */
  crop?: Look['crop']
  width: number
  height: number
  style?: StyleProp<ViewStyle>
}) {
  const color = useColor()
  const sizes = large ? (['maxres', 'sd', 'mq'] as const) : (['mq'] as const)
  const frames = frame ? sizes.map((size) => frameUrl(artwork, frame, size)) : []
  const sources = [...frames, large, artwork].filter(Boolean)
  const id = `${artwork} ${frame}`
  const [failed, setFailed] = useState({ id, times: 0 })
  const tried = failed.id === id ? failed.times : 0
  const source = sources[tried]

  // As wide as fills the box once the frame's black bars hang out over its edge.
  const w = Math.max(width * (crop?.['--zx'] ?? 1.06), (height * (crop?.['--zy'] ?? 1.01) * 16) / 9)
  const h = (w * 9) / 16
  const film = {
    position: 'absolute' as const,
    width: w,
    height: h,
    left: (width - w) / 2,
    top: (height - h) * (crop?.['--fy'] ?? 0.5),
  }
  const isFilm = source?.includes('ytimg.com')
  return (
    <View style={[{ width, height, overflow: 'hidden', backgroundColor: color.panel }, style]}>
      {source && !isFilm && (
        <Image source={source} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={24} />
      )}
      {source && (
        <Image
          source={source}
          style={isFilm ? film : StyleSheet.absoluteFill}
          contentFit={isFilm ? 'cover' : 'contain'}
          transition={large ? 900 : 160}
          onError={() => setFailed({ id, times: tried + 1 })}
        />
      )}
    </View>
  )
})

/** The shown song's picture, large. It fades from one frame to the next as the song goes on. */
export function Still({ width, height }: { width: number; height: number }) {
  const { track, scene, look } = useShown()
  // Wait for the look: its crop has to be there first, or the picture would jump.
  if (look === undefined) return <View style={{ width, height }} />
  return (
    <Picture
      key={track.id}
      artwork={track.artwork}
      large={track.artworkLarge || track.artwork}
      frame={look ? look.frames[scene - 1] : scene}
      crop={look?.crop}
      width={width}
      height={height}
    />
  )
}
