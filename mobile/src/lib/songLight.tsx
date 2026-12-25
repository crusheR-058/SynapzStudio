// The song the app is dressed in, and the colours it gives everything.
//
// It is the one playing, else today's pick on Home. Its picture changes with the moment
// of the song, and the colours change with it.

import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { StyleSheet } from 'react-native'
import { sceneAt, type Look } from '@core/look'
import { colorsFor, type Colors } from '../ui/theme'
import { useLook } from './look'
import { usePlayer, usePosition } from './player'
import { useToday } from './today'

interface Shown {
  /** Which frame of it belongs to this moment: 1, 2 or 3. */
  scene: number
  /** undefined until it is known, null if its picture can't be read. */
  look: Look | null | undefined
}

const ShownCtx = createContext<Shown>({ scene: 3, look: undefined })
const ColorCtx = createContext<Colors>(colorsFor(20, 45))

export const useShown = () => useContext(ShownCtx)
export const useColor = () => useContext(ColorCtx)

export function SongLight({ children }: { children: ReactNode }) {
  const { track: playing } = usePlayer()
  const position = usePosition()
  const pick = useToday()?.pick

  const scene = playing ? sceneAt(position, playing.duration) : (pick?.scene ?? 3)
  const look = useLook((playing ?? pick?.track)?.artwork ?? '')
  // The last ones stay until the next song's are known, and when they can't be read.
  const [{ room, light }, setHues] = useState({ room: 20, light: 45 })
  const hues = look?.hues[scene - 1] ?? look?.hues[0]
  if (hues && (hues.room !== room || hues.light !== light)) setHues(hues)

  const shown = useMemo(() => ({ scene, look }), [scene, look])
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
