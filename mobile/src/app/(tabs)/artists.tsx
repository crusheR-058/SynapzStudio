// Artists — the web app's flagship view, widened: 185 Indian artists across 11
// scenes plus 55 from the Hollywood catalogue, grouped by scene, each opening a
// full track list.

import { useCallback, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  View,
  useWindowDimensions,
} from 'react-native'
import { useFocusEffect, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { loadArtists, loadScenes, loadTracks, type IndianArtist } from '../../lib/catalog'
import { themed, useColor } from '../../lib/songLight'
import { Picture } from '../../ui/Picture'
import { Screen } from '../../ui/Room'
import { Txt } from '../../ui/Txt'
import { radius, space, MINI_PLAYER_HEIGHT, TAB_BAR_HEIGHT } from '../../ui/theme'

export default function ArtistsScreen() {
  const styles = useStyles()
  const color = useColor()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const card = Math.floor((useWindowDimensions().width - space.lg * 2 - space.md) / 2)
  const [artists, setArtists] = useState<IndianArtist[]>([])
  const [scenes, setScenes] = useState<string[]>([])
  const [scene, setScene] = useState<string | null>(null)
  const [covers, setCovers] = useState<Map<string, string>>(new Map())
  const [error, setError] = useState(false)

  const load = useCallback(async () => {
    setError(false)
    try {
      const [a, s, indian, hollywood] = await Promise.all([
        loadArtists(),
        loadScenes(),
        loadTracks('indian'),
        loadTracks('hollywood').catch(() => []),
      ])
      const tracks = [...indian, ...hollywood]
      setArtists(a)
      setScenes(s)
      setScene(s[0] ?? null)
      // One pass to pick a cover per artist. The web app learned this the hard
      // way: a .find() per card over 7,336 tracks re-ran on every keystroke.
      const first = new Map<string, string>()
      for (const t of tracks) {
        const key = t.artist.trim().toLowerCase()
        if (!first.has(key) && t.artwork) first.set(key, t.artwork)
      }
      setCovers(first)
    } catch {
      setError(true)
    }
  }, [])

  // Tabs stay mounted, so coming back to this one is the moment to try again.
  const empty = !artists.length
  useFocusEffect(
    useCallback(() => {
      if (empty) void load()
    }, [empty, load]),
  )

  const shown = useMemo(() => {
    const list = scene ? artists.filter((a) => a.scene === scene) : artists
    // An empty last cell: a card alone in its row would grow to fill it.
    return list.length % 2 ? [...list, null] : list
  }, [artists, scene])

  if (error) {
    return (
      <Screen style={styles.center}>
        <Txt variant="section">Couldn't load the catalogue</Txt>
        <Txt variant="caption" tone="dim">
          Check your connection and try again.
        </Txt>
        <Pressable style={styles.retry} onPress={load} accessibilityRole="button">
          <Txt variant="label" tone="accentFg">
            Try again
          </Txt>
        </Pressable>
      </Screen>
    )
  }

  if (empty) {
    return (
      <Screen style={styles.center}>
        <ActivityIndicator color={color.accent} />
        <Txt variant="caption" tone="dim">
          Loading the artists…
        </Txt>
      </Screen>
    )
  }

  return (
    <Screen style={{ paddingTop: insets.top + space.md }}>
      <View style={styles.head}>
        <Txt variant="display">Artists</Txt>
        <Txt variant="caption" tone="dim">
          {artists.length} artists · {scenes.length} scenes
        </Txt>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scenes}
        style={styles.scenesRow}
      >
        {scenes.map((s) => {
          const on = s === scene
          return (
            <Pressable
              key={s}
              onPress={() => setScene(s)}
              style={[styles.scene, on && styles.sceneOn]}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
            >
              <Txt variant="label" tone={on ? 'accentFg' : 'text'}>
                {s}
              </Txt>
            </Pressable>
          )
        })}
      </ScrollView>

      <FlatList
        data={shown}
        keyExtractor={(a) => a?.name ?? ''}
        numColumns={2}
        columnWrapperStyle={styles.col}
        contentContainerStyle={{
          paddingHorizontal: space.lg,
          paddingBottom: MINI_PLAYER_HEIGHT + TAB_BAR_HEIGHT + space.xl,
          gap: space.lg,
        }}
        renderItem={({ item }) =>
          item ? (
            <Pressable
              style={({ pressed }) => [styles.card, pressed && { opacity: 0.7 }]}
              onPress={() => router.push(`/artist/${encodeURIComponent(item.name)}`)}
              accessibilityRole="button"
              accessibilityLabel={`${item.name}, ${item.count} songs`}
            >
              <Picture
                artwork={covers.get(item.name.trim().toLowerCase()) ?? ''}
                frame={2}
                width={card}
                height={Math.round(card * 0.62)}
                style={styles.picture}
              />
              <Txt variant="card" numberOfLines={1}>
                {item.name}
              </Txt>
              <Txt variant="caption" tone="dim">
                {item.count} songs
              </Txt>
            </Pressable>
          ) : (
            <View style={styles.card} />
          )
        }
      />
    </Screen>
  )
}

const useStyles = themed((color) => ({
  center: { alignItems: 'center', justifyContent: 'center', gap: space.sm },
  retry: {
    marginTop: space.sm,
    paddingVertical: 13,
    paddingHorizontal: 26,
    borderRadius: radius.pill,
    backgroundColor: color.accent,
  },
  head: { paddingHorizontal: space.lg, paddingBottom: space.md, gap: 2 },
  scenesRow: { flexGrow: 0, flexShrink: 0, marginBottom: space.lg },
  scenes: { paddingHorizontal: space.lg, gap: space.sm },
  scene: {
    height: 37,
    justifyContent: 'center',
    paddingHorizontal: 15,
    borderRadius: radius.pill,
    backgroundColor: color.panelStrong,
  },
  sceneOn: { backgroundColor: color.accent },
  col: { gap: space.md },
  card: { flex: 1 },
  picture: { borderRadius: radius.sm, marginBottom: space.sm },
}))
