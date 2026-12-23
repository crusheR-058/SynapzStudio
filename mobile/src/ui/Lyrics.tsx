// The song's words, large. The line being sung is lit and kept in view; tapping
// a line goes to it. The romanised line stands under each Hindi one, for whoever
// can't read it.

import { useEffect, useRef, useState } from 'react'
import { ScrollView, View } from 'react-native'
import type { Track } from '@core/types'
import { activeLineIndex, fetchLyrics, hasDevanagari, romanize, type Lyrics as Words } from '@core/lyrics'
import { usePlayer, usePosition } from '../lib/player'
import { themed } from '../lib/songLight'
import { Txt } from './Txt'
import { font, space } from './theme'

export function Lyrics({ track }: { track: Track }) {
  const styles = useStyles()
  const { seek } = usePlayer()
  const position = usePosition()
  const [found, setFound] = useState<{ id: string; words: Words | null }>()
  const box = useRef<ScrollView>(null)
  const tops = useRef<number[]>([])

  useEffect(() => {
    let live = true
    void fetchLyrics(track).then((words) => live && setFound({ id: track.id, words }))
    return () => {
      live = false
    }
  }, [track])

  const words = found?.id === track.id ? found.words : undefined
  const at = words?.synced ? activeLineIndex(words.synced, position) : -1
  useEffect(() => {
    // The line before it stays in view.
    box.current?.scrollTo({ y: Math.max(0, (tops.current[at] ?? 0) - 52), animated: true })
  }, [at])

  if (words === undefined) return <View style={styles.box} />
  if (!words || words.instrumental)
    return (
      <View style={[styles.box, styles.none]}>
        <Txt variant="caption" tone="dim">
          {words ? 'This song has no words' : 'No lyrics found for this song'}
        </Txt>
      </View>
    )

  const lines: { text: string; time?: number }[] =
    words.synced ?? words.plain!.split('\n').map((text) => ({ text }))
  return (
    <ScrollView
      // Another song starts at the top.
      key={track.id}
      ref={box}
      style={styles.box}
      contentContainerStyle={styles.words}
      showsVerticalScrollIndicator={false}
      fadingEdgeLength={90}
    >
      {lines.map(({ text, time }, i) => (
        <View key={i} onLayout={(e) => (tops.current[i] = e.nativeEvent.layout.y)}>
          <Txt
            style={[styles.line, time === undefined ? styles.plain : i !== at && styles.off]}
            onPress={time === undefined ? undefined : () => seek(time)}
          >
            {text || (time === undefined ? ' ' : '♪')}
          </Txt>
          {hasDevanagari(text) && (
            <Txt tone="dim" style={i !== at && time !== undefined && styles.off}>
              {romanize(text)}
            </Txt>
          )}
        </View>
      ))}
      <Txt variant="caption" tone="dim">
        Lyrics from lrclib.net{words.synced ? '' : ', without timing'}
      </Txt>
    </ScrollView>
  )
}

const useStyles = themed(() => ({
  box: { flex: 1 },
  none: { justifyContent: 'center', alignItems: 'center' },
  words: { paddingHorizontal: 22, paddingVertical: space.xl, gap: 14 },
  line: { fontFamily: font.semibold, fontSize: 26, lineHeight: 34 },
  plain: { fontSize: 20, lineHeight: 27 },
  off: { opacity: 0.45 },
}))
