// Home — it opens on the picture of the song you are in, with the catalogue
// slices the web app puts in its sidebar (Bollywood, Hollywood, Podcasts) as
// chips over it, and real music underneath.

import { useCallback, useEffect, useState } from 'react'
import {
  AppState,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  View,
  useWindowDimensions,
} from 'react-native'
import Constants from 'expo-constants'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useRouter } from 'expo-router'
import { Heart, Pause, Play, Plus } from 'lucide-react-native'
import type { Track } from '@core/types'
import { fetchTrending, fetchUnderground } from '@core/audius'
import { hasDevanagari } from '@core/lyrics'
import { songName } from '@core/songname'
import { usePlayer } from '../../lib/player'
import { loadTracks, prewarm } from '../../lib/catalog'
import { useHistory } from '../../lib/history'
import { useLikes } from '../../lib/likes'
import { themed, useColor, useShown } from '../../lib/songLight'
import { APK, newerThan } from '../../lib/update'
import { Still } from '../../ui/Picture'
import { Rail } from '../../ui/Rail'
import { Room, Screen } from '../../ui/Room'
import { TrackMenu } from '../../ui/TrackMenu'
import { Txt } from '../../ui/Txt'
import { radius, space, MINI_PLAYER_HEIGHT, TAB_BAR_HEIGHT } from '../../ui/theme'

const SLICES = [
  { key: 'bollywood', label: 'Bollywood' },
  { key: 'hollywood', label: 'Hollywood' },
  { key: 'podcasts', label: 'Podcasts' },
  { key: 'stations', label: 'Stations' },
] as const

const STILL = 430

/** How often to ask for a new version: as often as the desktop app does. */
const ASK_EVERY = 6 * 60 * 60 * 1000

export default function HomeScreen() {
  const styles = useStyles()
  const color = useColor()
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const { playTrack } = usePlayer()
  const router = useRouter()
  const { history } = useHistory()
  const [bollywood, setBollywood] = useState<Track[]>([])
  const [trending, setTrending] = useState<Track[]>([])
  const [underground, setUnderground] = useState<Track[]>([])
  const [refreshing, setRefreshing] = useState(false)
  const [failed, setFailed] = useState(false)

  const load = useCallback(async () => {
    setFailed(false)
    const row = async (tracks: Promise<Track[]>, show: (t: Track[]) => void) => show(await tracks)
    const done = await Promise.allSettled([
      row(loadTracks('bollywood').then(newHits), setBollywood),
      row(fetchTrending(), setTrending),
      row(fetchUnderground(), setUnderground),
    ])
    setFailed(done.every((d) => d.status === 'rejected'))
  }, [])

  useEffect(() => {
    void load()
    // Fetch the big catalogues in the background so Search and Artists are
    // instant by the time anyone reaches them.
    prewarm()
  }, [load])

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={{ paddingBottom: MINI_PLAYER_HEIGHT + TAB_BAR_HEIGHT + space.xl }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            colors={[color.accentFg]}
            tintColor={color.accent}
            progressBackgroundColor={color.accent}
            progressViewOffset={insets.top}
            onRefresh={async () => {
              setRefreshing(true)
              await load()
              setRefreshing(false)
            }}
          />
        }
      >
        <View style={styles.hero}>
          <View style={styles.still}>
            <Still width={width} height={STILL} />
            <Room fade style={styles.fade} />
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginTop: insets.top + space.sm, flexGrow: 0 }}
            contentContainerStyle={styles.chips}
          >
            {SLICES.map(({ key, label }) => (
              <Pressable
                key={key}
                style={({ pressed }) => [styles.chip, pressed && { opacity: 0.7 }]}
                onPress={() => router.push(`/browse/${key}`)}
                accessibilityRole="button"
              >
                <Txt variant="label">{label}</Txt>
              </Pressable>
            ))}
          </ScrollView>
          <Hero queue={history.length ? history : bollywood} />
        </View>

        <View style={styles.rows}>
          <NewVersion />
          {failed && (
            <View style={styles.notice}>
              <Txt variant="label">You seem to be offline</Txt>
              <Txt variant="caption" tone="dim">
                Pull down to try again.
              </Txt>
            </View>
          )}
          <Rail title="Played recently" tracks={history} onPressTrack={playTrack} />
          <Rail title="New in Bollywood" tracks={bollywood} onPressTrack={playTrack} />
          <Rail
            title="Trending now"
            subtitle="Keeps playing when the phone is locked"
            tracks={trending}
            onPressTrack={playTrack}
          />
          <Rail
            title="Underground"
            subtitle="Fresh from independent artists"
            tracks={underground}
            onPressTrack={playTrack}
          />
        </View>
      </ScrollView>
    </Screen>
  )
}

/** Android installs nothing by itself, so a new version waits here for a tap. */
function NewVersion() {
  const styles = useStyles()
  const [version, setVersion] = useState<string | null>(null)

  useEffect(() => {
    let asked = 0
    const ask = () => {
      if (Date.now() - asked < ASK_EVERY) return
      asked = Date.now()
      newerThan(Constants.expoConfig?.version).then(setVersion, () => {
        asked = 0 // Offline: ask again the next time.
      })
    }
    ask()
    // A phone can keep the app in the background for days.
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') ask()
    })
    return () => sub.remove()
  }, [])

  if (!version) return null
  return (
    <View style={[styles.notice, styles.update]}>
      <View style={{ flex: 1 }}>
        <Txt variant="label">Version {version} is out</Txt>
        <Txt variant="caption" tone="dim">
          Open the file when it has downloaded. Your music stays.
        </Txt>
      </View>
      <Pressable
        style={({ pressed }) => [styles.play, pressed && { opacity: 0.85 }]}
        onPress={() => void Linking.openURL(APK)}
        accessibilityRole="button"
      >
        <Txt variant="label" tone="accentFg">
          Download
        </Txt>
      </Pressable>
    </View>
  )
}

/** The song on the picture: its name, large, and what to do with it. */
function Hero({ queue }: { queue: Track[] }) {
  const styles = useStyles()
  const color = useColor()
  const { track } = useShown()
  const { track: playing, isPlaying, toggle, playTrack } = usePlayer()
  const { isLiked, toggle: toggleLike } = useLikes()
  const [menuFor, setMenuFor] = useState<Track | null>(null)

  const { title, by } = songName(track)
  // Film titles run from "Pal" to a whole sentence.
  const size = title.length > 38 ? 34 : title.length > 14 ? 50 : 68
  const current = playing?.id === track.id
  const liked = isLiked(track.id)
  return (
    <View style={styles.name}>
      <Txt
        variant="display"
        style={{ fontSize: size, lineHeight: size * (hasDevanagari(title) ? 1.22 : 1.08) }}
        numberOfLines={3}
        accessibilityRole="header"
      >
        {title}
      </Txt>
      <Txt numberOfLines={1}>{by}</Txt>
      <View style={styles.actions}>
        <Pressable
          style={styles.play}
          onPress={() =>
            current
              ? toggle()
              : playTrack(track, queue.some((t) => t.id === track.id) ? queue : [track, ...queue])
          }
          accessibilityRole="button"
        >
          {current && isPlaying ? (
            <Pause size={20} color={color.accentFg} fill={color.accentFg} />
          ) : (
            <Play size={20} color={color.accentFg} fill={color.accentFg} />
          )}
          <Txt variant="label" tone="accentFg">
            {current && isPlaying ? 'Pause' : 'Play'}
          </Txt>
        </Pressable>
        <Pressable
          style={styles.round}
          onPress={() => toggleLike(track)}
          accessibilityRole="button"
          accessibilityLabel={liked ? 'Unlike' : 'Like'}
        >
          <Heart
            size={20}
            color={liked ? color.accent : color.text}
            fill={liked ? color.accent : 'transparent'}
          />
        </Pressable>
        <Pressable
          style={styles.round}
          onPress={() => setMenuFor(track)}
          accessibilityRole="button"
          accessibilityLabel="Add to the queue or a playlist"
        >
          <Plus size={20} color={color.text} />
        </Pressable>
      </View>
      <TrackMenu track={menuFor} onClose={() => setMenuFor(null)} />
    </View>
  )
}

/** The same choice as on the web: this lane also holds hobby uploads under film stars' names. */
const newHits = (tracks: Track[]) =>
  (tracks as (Track & { cats?: string[] })[])
    .filter(
      (t) =>
        t.cats?.includes('New Hits') &&
        /^(?:T-Series|Sony Music|Universal Music|Zee Music|YRF|Tips)/.test(t.artist),
    )
    .slice(0, 12)

const useStyles = themed((color) => ({
  hero: { minHeight: STILL, justifyContent: 'space-between' },
  still: { position: 'absolute', top: 0, left: 0 },
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 300 },
  chips: { paddingHorizontal: space.lg, gap: 7 },
  chip: {
    height: 37,
    justifyContent: 'center',
    paddingHorizontal: 15,
    borderRadius: radius.pill,
    backgroundColor: `${color.ground}99`,
  },
  name: { paddingHorizontal: space.lg, paddingTop: 80 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: space.md },
  play: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: 22,
    borderRadius: radius.pill,
    backgroundColor: color.accent,
  },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.panelStrong,
  },
  rows: { gap: 30, paddingTop: 30 },
  notice: {
    marginHorizontal: space.lg,
    padding: space.lg,
    borderRadius: radius.lg,
    backgroundColor: color.panel,
  },
  update: { flexDirection: 'row', alignItems: 'center', gap: space.md },
}))
