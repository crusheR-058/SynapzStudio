// A row of songs to swipe through, shown by their thumbnails — the web app's sections.

import { FlatList, Pressable, View } from 'react-native'
import type { Track } from '@core/types'
import { songName } from '@core/songname'
import { themed } from '../lib/songLight'
import { Picture } from './Picture'
import { Txt } from './Txt'
import { radius, space } from './theme'

const CARD = 226

export function Rail({
  title,
  subtitle,
  tracks,
  onPressTrack,
}: {
  title: string
  subtitle?: string
  tracks: Track[]
  onPressTrack: (t: Track, list: Track[]) => void
}) {
  const styles = useStyles()
  if (!tracks.length) return null

  return (
    <View style={styles.section}>
      <View style={styles.head}>
        <Txt variant="section">{title}</Txt>
        {subtitle && (
          <Txt variant="caption" tone="dim">
            {subtitle}
          </Txt>
        )}
      </View>

      <FlatList
        horizontal
        data={tracks}
        keyExtractor={(t) => t.id}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.rail}
        initialNumToRender={3}
        renderItem={({ item }) => <Card track={item} onPress={() => onPressTrack(item, tracks)} />}
      />
    </View>
  )
}

function Card({ track, onPress }: { track: Track; onPress: () => void }) {
  const styles = useStyles()
  const { title, by } = songName(track)
  return (
    <Pressable
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.7 }]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Play ${title}, ${by}`}
    >
      <Picture
        artwork={track.artwork}
        width={CARD}
        height={Math.round((CARD * 9) / 16)}
        style={styles.picture}
      />
      <Txt variant="card" numberOfLines={1}>
        {title}
      </Txt>
      <Txt variant="caption" tone="dim" numberOfLines={1}>
        {by}
      </Txt>
    </Pressable>
  )
}

const useStyles = themed(() => ({
  section: { gap: space.md },
  head: { paddingHorizontal: space.lg },
  rail: { paddingHorizontal: space.lg, gap: space.md },
  card: { width: CARD },
  picture: { borderRadius: radius.sm, marginBottom: space.sm },
}))
