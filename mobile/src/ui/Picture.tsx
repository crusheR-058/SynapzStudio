// A song's picture, cut to fill a box of any shape.
//
// That is the song's own thumbnail, unless a frame of the video is asked for (see
// core/look.ts). A square album cover is shown whole, on a blurred copy of itself.

import { memo, useState } from 'react'
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { Image } from 'expo-image'
import { frameUrl, type Look } from '@core/look'
import type { SongFrame } from '@core/picks'
import { useLook } from '../lib/look'
import { useColor } from '../lib/songLight'

export const Picture = memo(function Picture({
  artwork,
  large,
  frame,
  crop,
  width,
  height,
  style,
}: {
  artwork: string
  /** The bigger cover. With it, the picture is a big one: sharper, and it fades in slowly. */
  large?: string
  /** Show this frame of the video rather than its thumbnail; 0 when they are all black. */
  frame?: number
  /**
   * Hangs the frame's black bars out over the edge.
   * shortcut: an artist's picture goes without it, so a frame of an old film keeps those
   * at its sides; read these frames too if that bothers anyone.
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
  const w = Math.max(width * (crop?.['--zx'] ?? 1.01), (height * (crop?.['--zy'] ?? 1.01) * 16) / 9)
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

/** One frame of a song's video, large. */
export function Still({
  of: { track, scene },
  width,
  height,
}: {
  of: SongFrame
  width: number
  height: number
}) {
  const look = useLook(track.artwork)
  // Wait for the look: its crop has to be there first, or the picture would jump.
  if (look === undefined) return null
  return (
    <Picture
      artwork={track.artwork}
      large={track.artworkLarge || track.artwork}
      frame={look ? look.frames[scene - 1] : scene}
      crop={look?.crop}
      width={width}
      height={height}
    />
  )
}
