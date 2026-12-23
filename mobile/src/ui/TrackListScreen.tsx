// Shared shape for every "a list of tracks with a header" screen — liked songs,
// a playlist, an artist, a slice of the catalogue. They differ only in where the
// tracks come from and what the header says, so they share one component rather
// than four near-copies drifting apart.

import { useState, type ReactNode } from 'react'
import { ActivityIndicator, FlatList, Pressable, View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ChevronLeft, Play, Shuffle } from 'lucide-react-native'
import type { Track } from '@core/types'
import { useLook } from '../lib/look'
import { goBack } from '../lib/nav'
import { usePlayer } from '../lib/player'
import { themed, useColor } from '../lib/songLight'
import { Picture } from './Picture'
import { Room, Screen } from './Room'
import { ROW_HEIGHT, TrackRow } from './TrackRow'
import { TrackMenu } from './TrackMenu'
import { Txt } from './Txt'
import { radius, space, MINI_PLAYER_HEIGHT } from './theme'

const PICTURE = 290
const HEAD = 372

export function TrackListScreen({
  title,
  subtitle,
  tracks,
  headerRight,
  emptyText = 'Nothing here yet.',
  removeFrom,
}: {
  title: string
  subtitle?: string
  /** null means still loading — an empty array means genuinely empty. */
  tracks: Track[] | null
  headerRight?: ReactNode
  emptyText?: string
  /** The playlist this is, so that a song's menu can take it out. */
  removeFrom?: { id: string; name: string }
}) {
  const styles = useStyles()
  const color = useColor()
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const { playTrack, track: current } = usePlayer()
  const [menuFor, setMenuFor] = useState<Track | null>(null)
  const cover = tracks?.find((t) => t.artwork)
  const look = useLook(cover?.artwork ?? '')

  return (
    <Screen>
      <FlatList
        data={tracks ?? []}
        keyExtractor={(t, i) => `${t.id}:${i}`}
        getItemLayout={(_, i) => ({ length: ROW_HEIGHT, offset: HEAD + ROW_HEIGHT * i, index: i })}
        contentContainerStyle={{ paddingBottom: MINI_PLAYER_HEIGHT + insets.bottom + space.xxl }}
        initialNumToRender={10}
        windowSize={9}
        removeClippedSubviews
        ListHeaderComponent={
          <View style={styles.head}>
            {cover && look !== undefined && (
              <View style={styles.picture}>
                <Picture
                  artwork={cover.artwork}
                  large={cover.artworkLarge || cover.artwork}
                  frame={look?.frames[1]}
                  crop={look?.crop}
                  width={width}
                  height={PICTURE}
                />
                <Room fade style={styles.fade} />
              </View>
            )}
            <Txt variant="display" numberOfLines={2}>
              {title}
            </Txt>
            <Txt tone="dim">
              {tracks === null ? 'Loading…' : (subtitle ?? countLabel(tracks.length))}
            </Txt>
            <View style={styles.actions}>
              {!!tracks?.length && (
                <>
                  <Pressable
                    style={styles.play}
                    onPress={() => playTrack(tracks[0], tracks)}
                    accessibilityRole="button"
                    accessibilityLabel={`Play ${title}`}
                  >
                    <Play size={18} color={color.accentFg} fill={color.accentFg} />
                    <Txt variant="label" tone="accentFg">
                      Play
                    </Txt>
                  </Pressable>
                  <Pressable
                    style={styles.button}
                    onPress={() => {
                      const s = shuffle(tracks)
                      playTrack(s[0], s)
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Shuffle ${title}`}
                  >
                    <Shuffle size={18} color={color.text} />
                    <Txt variant="label">Shuffle</Txt>
                  </Pressable>
                </>
              )}
              {headerRight}
            </View>
          </View>
        }
        renderItem={({ item }) => (
          <TrackRow
            track={item}
            active={current?.id === item.id}
            onPress={() => playTrack(item, tracks ?? [item])}
            onMore={() => setMenuFor(item)}
          />
        )}
        ListEmptyComponent={
          <View style={styles.empty}>
            {tracks === null ? (
              <ActivityIndicator color={color.accent} />
            ) : (
              <Txt tone="dim" style={styles.center}>
                {emptyText}
              </Txt>
            )}
          </View>
        }
      />

      <Pressable
        onPress={goBack}
        style={[styles.back, { top: insets.top + space.sm }]}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Go back"
      >
        <ChevronLeft size={24} color={color.text} />
      </Pressable>

      <TrackMenu track={menuFor} onClose={() => setMenuFor(null)} removeFrom={removeFrom} />
    </Screen>
  )
}

function countLabel(n: number): string {
  return `${n.toLocaleString()} ${n === 1 ? 'song' : 'songs'}`
}

/** Fisher-Yates on a copy — never reorder the caller's array in place. */
function shuffle<T>(list: T[]): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

const useStyles = themed((color) => ({
  head: {
    height: HEAD,
    justifyContent: 'flex-end',
    paddingHorizontal: space.lg,
    paddingBottom: space.md,
  },
  picture: { position: 'absolute', top: 0, left: 0 },
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 200 },
  center: { textAlign: 'center' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 44, marginTop: space.md },
  play: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: 22,
    borderRadius: radius.pill,
    backgroundColor: color.accent,
  },
  button: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: 18,
    borderRadius: radius.pill,
    backgroundColor: color.panelStrong,
  },
  back: {
    position: 'absolute',
    left: space.md,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: `${color.ground}99`,
  },
  empty: { alignItems: 'center', paddingTop: space.xl, paddingHorizontal: space.xl },
}))
