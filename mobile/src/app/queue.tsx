// The queue. Reachable from the player, and the only place that shows what is
// actually coming next — which matters more here than on desktop, because
// "Play next" from the track menu is otherwise invisible.

import { FlatList, Pressable, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ChevronDown } from 'lucide-react-native'
import { goBack } from '../lib/nav'
import { usePlayer } from '../lib/player'
import { themed, useColor } from '../lib/songLight'
import { Screen } from '../ui/Room'
import { TrackRow } from '../ui/TrackRow'
import { Txt } from '../ui/Txt'
import { space, MINI_PLAYER_HEIGHT } from '../ui/theme'

export default function QueueScreen() {
  const styles = useStyles()
  const color = useColor()
  const insets = useSafeAreaInsets()
  const { queue, index, jumpTo, track } = usePlayer()

  const upcoming = index >= 0 ? queue.slice(index + 1) : queue

  return (
    <Screen style={{ paddingTop: insets.top + space.sm }}>
      <View style={styles.bar}>
        <Pressable onPress={goBack} hitSlop={14} accessibilityLabel="Close queue">
          <ChevronDown size={26} color={color.text} />
        </Pressable>
        <Txt variant="label">Queue</Txt>
        <View style={{ width: 26 }} />
      </View>

      <FlatList
        data={upcoming}
        keyExtractor={(t, i) => `${t.id}:${i}`}
        contentContainerStyle={{ paddingBottom: MINI_PLAYER_HEIGHT + insets.bottom + space.xxl }}
        ListHeaderComponent={
          track ? (
            <View>
              <Txt variant="section" style={styles.next}>
                Playing now
              </Txt>
              <TrackRow track={track} active onPress={goBack} />
              {upcoming.length > 0 && (
                <Txt variant="section" style={styles.next}>
                  Up next
                </Txt>
              )}
            </View>
          ) : null
        }
        renderItem={({ item, index: rowIndex }) => (
          <TrackRow
            track={item}
            // Offset back into the real queue: this list starts after the cursor.
            // Using the row's own index rather than indexOf, which would pick the
            // first copy when a track appears twice.
            onPress={() => jumpTo(index + 1 + rowIndex)}
          />
        )}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Txt variant="caption" tone="dim">
              Nothing queued. Use “Play next” from any song's ⋮ menu.
            </Txt>
          </View>
        }
      />
    </Screen>
  )
}

const useStyles = themed(() => ({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingBottom: space.md,
  },
  next: { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.xs },
  empty: { alignItems: 'center', paddingTop: 60, paddingHorizontal: space.xl },
}))
