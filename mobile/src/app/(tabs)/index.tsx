// Home — the website's, as it looks on a phone (HomeView in src/app/App.tsx).
//
// The same tiles whatever was played last: today's pick, the two catalogues, the
// listener's month, songs they don't know and the moods. What was played last comes
// further down, among the rows. The catalogue slices the web app puts in its sidebar
// are chips on top.

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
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
import { LinearGradient } from 'expo-linear-gradient'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useRouter, type Href } from 'expo-router'
import { Heart, Pause, Play, Plus } from 'lucide-react-native'
import type { Track } from '@core/types'
import { fetchTrending, fetchUnderground } from '@core/audius'
import { MOODS } from '@core/moods'
import type { SongFrame } from '@core/picks'
import { buildRecap, monthLine, periodStart } from '@core/recap'
import { songName } from '@core/songname'
import { usePlayer } from '../../lib/player'
import { loadTracks, prewarm } from '../../lib/catalog'
import { useHistory } from '../../lib/history'
import { useLikes } from '../../lib/likes'
import { themed, useColor } from '../../lib/songLight'
import { loadToday, useDiscovery, useToday } from '../../lib/today'
import { APK, newerThan } from '../../lib/update'
import { Picture, Still } from '../../ui/Picture'
import { Rail } from '../../ui/Rail'
import { Screen } from '../../ui/Room'
import { TrackMenu } from '../../ui/TrackMenu'
import { Txt } from '../../ui/Txt'
import { radius, space, MINI_PLAYER_HEIGHT, TAB_BAR_HEIGHT } from '../../ui/theme'

const SLICES = [
  { key: 'bollywood', label: 'Bollywood' },
  { key: 'hollywood', label: 'Hollywood' },
  { key: 'podcasts', label: 'Podcasts' },
  { key: 'stations', label: 'Stations' },
] as const

const PICK_HEIGHT = 290
const TILE_HEIGHT = 150
const GAP = 12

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
  const today = useToday()
  const [bollywood, setBollywood] = useState<Track[]>([])
  const [trending, setTrending] = useState<Track[]>([])
  const [underground, setUnderground] = useState<Track[]>([])
  const [refreshing, setRefreshing] = useState(false)
  const [failed, setFailed] = useState(false)

  const load = useCallback(async () => {
    setFailed(false)
    const row = async (tracks: Promise<Track[]>, show: (t: Track[]) => void) => show(await tracks)
    const done = await Promise.allSettled([
      loadToday(),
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

  const wide = width - space.lg * 2
  const half = Math.floor((wide - GAP) / 2)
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
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginTop: insets.top + space.sm }}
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

        <View style={styles.tiles}>
          <NewVersion />
          {failed && (
            <View style={styles.notice}>
              <Txt variant="label">You seem to be offline</Txt>
              <Txt variant="caption" tone="dim">
                Pull down to try again.
              </Txt>
            </View>
          )}
          <TodaysPick song={today?.pick} width={wide} />
          <SongTile name="Bollywood" song={today?.bollywood} width={half} to="/browse/bollywood" />
          <SongTile name="Hollywood" song={today?.hollywood} width={half} to="/browse/hollywood" />
          <RecapTile width={half} />
          <DiscoveryTile width={half} />
          <View style={[styles.tile, styles.moods]}>
            <Txt variant="label" accessibilityRole="header">
              Pick a mood
            </Txt>
            <View style={styles.moodList}>
              {MOODS.map((mood) => (
                <Pressable
                  key={mood}
                  style={({ pressed }) => [styles.mood, pressed && { opacity: 0.6 }]}
                  onPress={() => router.push(`/browse/${mood}`)}
                  accessibilityRole="button"
                >
                  <Txt variant="tile">{mood}</Txt>
                </Pressable>
              ))}
            </View>
          </View>
        </View>

        <View style={styles.rows}>
          <Rail title="New in Bollywood" tracks={bollywood} onPressTrack={playTrack} />
          <Rail title="Played recently" tracks={history} onPressTrack={playTrack} />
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
        style={({ pressed }) => [styles.play, styles.playWide, pressed && { opacity: 0.85 }]}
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

/** The dark that a tile's words stand on, or they would be lost on a bright picture. */
function Shade({ from }: { from: number }) {
  const { shade } = useColor()
  return (
    <LinearGradient
      colors={[`${shade}00`, `${shade}80`, `${shade}eb`]}
      locations={[from, from + 0.38, 1]}
      style={fill}
      pointerEvents="none"
    />
  )
}

/** Plays, or pauses when it is `current` that plays. */
function PlayButton({
  name,
  current,
  onPlay,
  wide,
}: {
  name: string
  current: boolean
  onPlay: () => void
  wide?: boolean
}) {
  const styles = useStyles()
  const color = useColor()
  const { isPlaying, toggle } = usePlayer()
  const playing = current && isPlaying
  const label = playing ? 'Pause' : 'Play'
  const Icon = playing ? Pause : Play
  return (
    <Pressable
      style={({ pressed }) => [
        styles.play,
        wide ? styles.playWide : styles.playCorner,
        pressed && { opacity: 0.85 },
      ]}
      onPress={current ? toggle : onPlay}
      accessibilityRole="button"
      accessibilityLabel={`${label} ${name}`}
    >
      <Icon size={20} color={color.accentFg} fill={color.accentFg} />
      {wide && (
        <Txt variant="label" tone="accentFg">
          {label}
        </Txt>
      )}
    </Pressable>
  )
}

/** The play button of a song on Home. The others picked in its language come after it. */
function SongPlay({ song, wide }: { song: SongFrame; wide?: boolean }) {
  const { track, playTrack } = usePlayer()
  const today = useToday()
  return (
    <PlayButton
      name={songName(song.track).title}
      current={track?.id === song.track.id}
      onPlay={() => playTrack(song.track, today?.playFrom(song))}
      wide={wide}
    />
  )
}

function TodaysPick({ song, width }: { song?: SongFrame; width: number }) {
  const styles = useStyles()
  const color = useColor()
  const { isLiked, toggle } = useLikes()
  const [menuFor, setMenuFor] = useState<Track | null>(null)
  // The catalogues are still on their way.
  if (!song) return <View style={[styles.tile, { width, height: PICK_HEIGHT }]} />

  const { track } = song
  const { title, by } = songName(track)
  const liked = isLiked(track.id)
  return (
    <View style={[styles.tile, { width, height: PICK_HEIGHT }]}>
      <Still of={song} width={width} height={PICK_HEIGHT} />
      <Shade from={0.1} />
      <View style={styles.pick}>
        <Txt variant="label">Today’s pick</Txt>
        {/* Film titles run from "Pal" to a whole sentence. */}
        <Txt
          variant={title.length > 18 ? 'title' : 'display'}
          numberOfLines={2}
          accessibilityRole="header"
        >
          {title}
        </Txt>
        <Txt numberOfLines={1}>{by}</Txt>
        <View style={styles.actions}>
          <SongPlay song={song} wide />
          <Pressable
            style={styles.round}
            onPress={() => toggle(track)}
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
      </View>
      <TrackMenu track={menuFor} onClose={() => setMenuFor(null)} />
    </View>
  )
}

/** A small tile. A tap on it opens a page; `play` is a button of its own. */
function Tile({
  name,
  note,
  width,
  to,
  big,
  play,
  children,
}: {
  name: string
  note?: string
  width: number
  to: Href
  /** A larger name, with one line under it. */
  big?: boolean
  play?: ReactNode
  children?: ReactNode
}) {
  const styles = useStyles()
  const color = useColor()
  const router = useRouter()
  return (
    <View style={[styles.tile, { width, height: TILE_HEIGHT }]}>
      {children}
      <Pressable
        style={({ pressed }) => [styles.words, pressed && { backgroundColor: color.panelHover }]}
        onPress={() => router.push(to)}
        accessibilityRole="button"
      >
        <Txt variant={big ? 'tile' : 'tileSmall'} numberOfLines={1}>
          {name}
        </Txt>
        <Txt variant="caption" numberOfLines={big ? 1 : 2}>
          {note}
        </Txt>
      </Pressable>
      {play}
    </View>
  )
}

/** A catalogue, with one of its songs in the picture. */
function SongTile({
  name,
  song,
  width,
  to,
}: {
  name: string
  song?: SongFrame
  width: number
  to: Href
}) {
  const { title, by } = song ? songName(song.track) : { title: '', by: '' }
  return (
    <Tile
      name={name}
      note={song && `${title} · ${by}`}
      width={width}
      to={to}
      big
      play={song && <SongPlay song={song} />}
    >
      {song && <Still of={song} width={width} height={TILE_HEIGHT} />}
      <Shade from={0.14} />
    </Tile>
  )
}

/** Its picture is the listener's own: the hours of the day they play music at. */
function RecapTile({ width }: { width: number }) {
  const styles = useStyles()
  const color = useColor()
  const { plays } = useHistory()
  const recap = useMemo(() => buildRecap(plays ?? [], periodStart('month')), [plays])
  const most = Math.max(1, ...recap.byHour)
  return (
    <Tile name="Your Recap" note={monthLine(recap)} width={width} to="/recap">
      <LinearGradient colors={[color.dusk, color.night]} end={{ x: 0.17, y: 1 }} style={fill} />
      <View style={styles.hours}>
        {recap.byHour.map((n, h) => (
          <View key={h} style={[styles.hour, { height: `${(n / most) * 100}%` }]} />
        ))}
      </View>
    </Tile>
  )
}

function DiscoveryTile({ width }: { width: number }) {
  const { track, playTrack } = usePlayer()
  const mix = useDiscovery()
  const songs = mix?.tracks ?? []
  return (
    <Tile
      name="Discovery Mix"
      note={mix?.blurb}
      width={width}
      to="/mix"
      play={
        mix && (
          <PlayButton
            name={mix.name}
            current={songs.some((t) => t.id === track?.id)}
            onPlay={() => playTrack(songs[0], songs)}
          />
        )
      }
    >
      {/* Three slices of its songs: frames, as a third of a thumbnail would cut through
          the words on it. */}
      <View style={[fill, { flexDirection: 'row' }]}>
        {mix?.art.slice(0, 3).map((art) => (
          <Picture key={art} artwork={art} frame={2} width={width / 3} height={TILE_HEIGHT} />
        ))}
      </View>
      <Shade from={0.14} />
    </Tile>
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

const fill = { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 } as const

const useStyles = themed((color) => ({
  chips: { paddingHorizontal: space.lg, gap: 7 },
  chip: {
    height: 37,
    justifyContent: 'center',
    paddingHorizontal: 15,
    borderRadius: radius.pill,
    backgroundColor: color.panel,
  },
  tiles: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GAP,
    paddingHorizontal: space.lg,
    paddingTop: GAP,
  },
  tile: { overflow: 'hidden', borderRadius: 14, backgroundColor: color.panel },
  pick: { ...fill, justifyContent: 'flex-end', padding: space.xl },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: space.md },
  words: { ...fill, justifyContent: 'flex-end', paddingHorizontal: space.lg, paddingBottom: 14 },
  play: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    borderRadius: radius.pill,
    backgroundColor: color.accent,
  },
  playWide: { paddingHorizontal: 22 },
  playCorner: { position: 'absolute', top: GAP, right: GAP, width: 44 },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.panelStrong,
  },
  hours: {
    position: 'absolute',
    top: space.lg,
    left: space.lg,
    right: space.lg,
    height: 52,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 2,
  },
  hour: { flex: 1, minHeight: 3, borderRadius: 1.5, backgroundColor: color.text, opacity: 0.85 },
  moods: { width: '100%', paddingHorizontal: 20, paddingVertical: 18 },
  moodList: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 19, paddingTop: 6 },
  mood: { minHeight: 44, justifyContent: 'center' },
  rows: { gap: 30, paddingTop: 30 },
  notice: {
    width: '100%',
    padding: space.lg,
    borderRadius: radius.lg,
    backgroundColor: color.panel,
  },
  update: { flexDirection: 'row', alignItems: 'center', gap: space.md },
}))
