// The song the app is dressed in, and the colours it gives everything.
//
// It is the one playing, else the last one played, else the one Home opens on. Its
// picture changes with the moment of the song, and the colours change with it.

import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { StyleSheet } from 'react-native'
import type { Track } from '@core/types'
import { sceneAt, type Look } from '@core/look'
import { colorsFor, type Colors } from '../ui/theme'
import { useHistory } from './history'
import { useLook } from './look'
import { usePlayer, usePosition } from './player'

const OPENING: Track = {
  id: 'VAdGW7QDJiU',
  source: 'youtube',
  // Whole, because the lyrics are found by the names in it.
  title:
    'JAWAN: Chaleya (Hindi) | Shah Rukh Khan | Nayanthara | Atlee | Anirudh | Arijit S, Shilpa R | Kumaar',
  artist: 'T-Series',
  artistHandle: '',
  artwork: 'https://i.ytimg.com/vi/VAdGW7QDJiU/hqdefault.jpg',
  artworkLarge: 'https://i.ytimg.com/vi/VAdGW7QDJiU/maxresdefault.jpg',
  duration: 188,
  streamUrl: '',
}

interface Shown {
  track: Track
  /** Which frame of it belongs to this moment: 1, 2 or 3. */
  scene: number
  /** undefined until it is known, null if its picture can't be read. */
  look: Look | null | undefined
}

const ShownCtx = createContext<Shown>({ track: OPENING, scene: 3, look: undefined })
const ColorCtx = createContext<Colors>(colorsFor(20, 45))

export const useShown = () => useContext(ShownCtx)
export const useColor = () => useContext(ColorCtx)

export function SongLight({ children }: { children: ReactNode }) {
  const { track: playing } = usePlayer()
  const position = usePosition()
  const { history } = useHistory()

  const track = playing ?? history[0] ?? OPENING
  const scene = playing ? sceneAt(position, playing.duration) : 3
  const look = useLook(track.artwork)
  // The last ones stay until the next song's are known, and when they can't be read.
  const [{ room, light }, setHues] = useState({ room: 20, light: 45 })
  const hues = look?.hues[scene - 1] ?? look?.hues[0]
  if (hues && (hues.room !== room || hues.light !== light)) setHues(hues)

  const shown = useMemo(() => ({ track, scene, look }), [track, scene, look])
  const color = useMemo(() => colorsFor(room, light), [room, light])
  return (
    <ColorCtx.Provider value={color}>
      <ShownCtx.Provider value={shown}>{children}</ShownCtx.Provider>
    </ColorCtx.Provider>
  )
}

/** Styles that follow the song's colours. Used like StyleSheet.create, but read with a hook. */
export function themed<T extends StyleSheet.NamedStyles<T>>(
  make: (color: Colors) => T & StyleSheet.NamedStyles<any>,
): () => T {
  // Shared by every row of a list, so the sheet is made once for each set of colours.
  const made = new WeakMap<Colors, T>()
  return function useStyles() {
    const color = useColor()
    let styles = made.get(color)
    if (!styles) made.set(color, (styles = StyleSheet.create(make(color)) as T))
    return styles
  }
}
