// One track in a list — the mobile counterpart of the web app's track row.
//
// The mark for playing on with the phone locked appears ONLY on Audius tracks: it
// is a real difference between songs, rather than a logo for decoration. There is
// no YouTube mark at all — the same call the web app made when those icons came
// off the titles.

import { memo } from 'react'
import { Pressable, View } from 'react-native'
import { LockKeyhole, MoreVertical } from 'lucide-react-native'
import type { Track } from '@core/types'
import { songName } from '@core/songname'
import { themed, useColor } from '../lib/songLight'
import { Picture } from './Picture'
import { Txt } from './Txt'
import { radius, space, WIDE } from './theme'

/** Fixed, so that a list of thousands never has to measure its rows. */
export const ROW_HEIGHT = 60
export const THUMB = { width: 84, height: Math.round(84 / WIDE) }

export const TrackRow = memo(function TrackRow({
  track,
  active = false,
  onPress,
  onMore,
}: {
  track: Track
  active?: boolean
  onPress: () => void
  onMore?: () => void
}) {
  const styles = useStyles()
  const color = useColor()
  const { title, by } = songName(track)
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`Play ${title}, ${by}`}
    >
      <Picture artwork={track.artwork} {...THUMB} style={styles.picture} />

      <View style={styles.meta}>
        <Txt variant="bodyMed" tone={active ? 'accent' : 'text'} numberOfLines={1}>
          {title}
        </Txt>
        <View style={styles.sub}>
          {track.source === 'audius' && (
            <View accessible accessibilityLabel="Keeps playing when the phone is locked">
              <LockKeyhole size={12} color={color.dim} strokeWidth={2.4} />
            </View>
          )}
          <Txt variant="caption" tone="dim" numberOfLines={1} style={styles.by}>
            {by}
          </Txt>
        </View>
      </View>

      {onMore && (
        <Pressable
          onPress={onMore}
          hitSlop={10}
          style={styles.more}
          accessibilityRole="button"
          accessibilityLabel={`More options for ${title}`}
        >
          <MoreVertical size={18} color={color.dim} />
        </Pressable>
      )}
    </Pressable>
  )
})

const useStyles = themed((color) => ({
  row: {
    height: ROW_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
  },
  pressed: { backgroundColor: color.panel },
  picture: { borderRadius: 5 },
  meta: { flex: 1 },
  sub: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  by: { flex: 1 },
  more: { padding: space.xs, borderRadius: radius.pill },
}))
