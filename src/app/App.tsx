import {
  createContext,
  memo,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import {
  Check,
  Captions,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleUser,
  Clapperboard,
  Clock3,
  Disc3,
  Download,
  Ellipsis,
  Film,
  Gauge,
  GripVertical,
  HardDrive,
  Headphones,
  Heart,
  Home,
  Library as LibraryIcon,
  ListMusic,
  ListPlus,
  ListX,
  LogIn,
  LogOut,
  Mail,
  Maximize2,
  Mic2,
  Minimize2,
  Moon,
  Pencil,
  TrendingUp,
  Pause,
  Play,
  Plus,
  Podcast,
  Radio,
  Repeat,
  Repeat1,
  Search as SearchIcon,
  Shuffle,
  SkipBack,
  SkipForward,
  Copy,
  Link2,
  Lock,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  Users,
  Volume,
  Volume1,
  Volume2,
  VolumeX,
  X,
  Youtube,
} from 'lucide-react'
import { PlayerProvider, usePlayer } from './player'
import { AuthProvider, useAuth } from './auth'
import { PlaylistsProvider, usePlaylists, type UserPlaylist } from './playlists'
import type { Playlist, Track, View } from '../lib/types'
import { activeLineIndex, fetchLyrics, hasDevanagari, romanize, type Lyrics } from '../lib/lyrics'
import {
  fetchSpotifyImport,
  parseSpotifyUrl,
  resolveTrack,
  type SpotifyImport,
} from '../lib/spotify'
import {
  fetchPlaylist,
  fetchPlaylistTracks,
  fetchTrending,
  fetchTrendingPlaylists,
  searchPlaylists,
  searchTracks,
  warmup,
} from '../lib/audius'
import { searchYT } from '../lib/youtube'
import { BOLLYWOOD_TRACKS, bollywoodByCategory } from '../lib/bollywood'
import { picksFor, type SongFrame } from '../lib/picks'
import { buildRecap, periodStart } from '../lib/recap'
import { HOLLYWOOD_TRACKS, HOLLYWOOD_ARTISTS, hollywoodByArtist } from '../lib/hollywood'
import {
  isDesktop,
  discordEnabled,
  setDiscordEnabled,
  getDiscordStatus,
  type DiscordStatus,
} from '../lib/discord'
import { VibeProvider, useVibe, VIBES } from './vibe'
import VibeBackground from './VibeBackground'
import { ErrorBoundary } from './ErrorBoundary'
import { PODCAST_TRACKS, podcastsByCategory } from '../lib/podcasts'
import { importLibrary } from '../lib/backup'
import { stationSongs } from '../lib/moods'
import { RADIO_STATIONS } from '../lib/radio'
import { cloudAddToPlaylist, cloudFetchHistory, cloudFetchPublicPlaylist } from '../lib/cloud'
import { watchPlayerRect } from '../lib/taskbar'
import { restartToUpdate, watchUpdates, type UpdateStatus } from '../lib/updater'
import { ListenProvider, useListen } from './listen'
import { useIndianCatalog } from '../lib/indianCatalog'
import { peekRoom, webOrigin, type RoomPreview } from '../lib/listen'
import { clearTrackRefFromUrl, resolveTrackRef, watchTrackLinks } from '../lib/tracklink'
import { canStartRadio } from '../lib/recommend'
import { cropFor, frameUrl, isMissing, readImage, sceneAt, setHues, useLook } from '../lib/look'
import { songName } from '../lib/songname'
import {
  clearInviteFromUrl,
  isDesktopApp,
  onAndroid,
  openInDesktopApp,
  watchInvites,
  downloadUrl,
} from '../lib/invite'
import { RecapView } from './features/Recap'
import { MadeForYou, MixArt, MixView, useMixes } from './features/Mixes'
import { usePlayEvents } from './features/usePlayEvents'
import { ActivityBeacon, FriendsView, friendRefFromUrl } from './features/Friends'
import { LocalFilesView } from './features/LocalFiles'
import { ReactionOverlay, RoomPanel, RoomPanelButton } from './features/Room'
import {
  DesktopPrefsSync,
  DesktopSettings,
  InstallButton,
  LastfmSettings,
  MiniPlayerRow,
  Scrobbler,
} from './features/Extras'

/* ------------------------------------------------------------------ utils */

const isCoarsePointer = () => window.matchMedia?.('(hover: none) and (pointer: coarse)').matches

export function fmtTime(sec: number): string {
  if (!sec || !Number.isFinite(sec)) return '0:00'
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

function fmtCount(n?: number): string {
  if (!n) return '0'
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`
  return String(n)
}

export function fmtAgo(ts?: number): string {
  if (!ts) return ''
  const s = Math.max(1, Math.floor((Date.now() - ts) / 1000))
  if (s < 60) return `${s} sec ago`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m} min ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h} hr ago`
  const d = Math.floor(h / 24)
  return `${d} day${d > 1 ? 's' : ''} ago`
}

function fill(pct: number): CSSProperties {
  return { ['--fill' as string]: `${pct}%` }
}

export function fmtDuration(totalSec: number): string {
  const sec = Math.floor(totalSec || 0)
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  if (h > 0) return `${h}h ${m}m`
  if (m > 0) return `${m}m`
  return `${sec}s`
}

const GENRES: { name: string; genre: string }[] = [
  { name: 'Electronic', genre: 'Electronic' },
  { name: 'Hip-Hop & Rap', genre: 'Hip-Hop/Rap' },
  { name: 'Pop', genre: 'Pop' },
  { name: 'Rock', genre: 'Rock' },
  { name: 'Lo-Fi', genre: 'Lo-Fi' },
  { name: 'House', genre: 'House' },
  { name: 'Techno', genre: 'Techno' },
  { name: 'R&B & Soul', genre: 'R&B/Soul' },
  { name: 'Deep House', genre: 'Deep House' },
  { name: 'Trap', genre: 'Trap' },
  { name: 'Dubstep', genre: 'Dubstep' },
  { name: 'Ambient', genre: 'Ambient' },
  { name: 'Jazz', genre: 'Jazz' },
  { name: 'Classical', genre: 'Classical' },
]

// Top Charts tiles → Audius trending (overall or by genre). 0 extra cost — same
// trending endpoint Home uses, rendered as chart-style lists via GenreView.
const CHARTS: { name: string; genre: string }[] = [
  { name: 'Top 50 · Global', genre: '' },
  { name: 'Pop', genre: 'Pop' },
  { name: 'Hip-Hop & Rap', genre: 'Hip-Hop/Rap' },
  { name: 'Electronic', genre: 'Electronic' },
  { name: 'R&B & Soul', genre: 'R&B/Soul' },
  { name: 'Rock', genre: 'Rock' },
]

// Colour themes (keys match html[data-accent=…] blocks in theme.css). The first
// follows the song's picture and has no block: see SongLight. Its key is the old
// default's, so whoever never chose another colour gets it.
const THEMES: { key: string; name: string; color: string }[] = [
  {
    key: 'crimson',
    name: 'From the artwork',
    color: 'conic-gradient(oklch(.6 .16 20), oklch(.75 .15 90), oklch(.65 .14 200), oklch(.55 .17 300), oklch(.6 .16 20))',
  },
  { key: 'red', name: 'Crimson', color: 'oklch(.62 .2 18)' },
  { key: 'ocean', name: 'Ocean', color: 'oklch(.62 .15 248)' },
  { key: 'emerald', name: 'Emerald', color: 'oklch(.66 .15 156)' },
  { key: 'violet', name: 'Violet', color: 'oklch(.6 .18 302)' },
  { key: 'sunset', name: 'Sunset', color: 'oklch(.7 .16 55)' },
]

function applyAccent(key: string) {
  try {
    if (!key || key === 'crimson') delete document.documentElement.dataset.accent
    else document.documentElement.dataset.accent = key
  } catch {
    /* noop */
  }
}

// The lane also holds hobby uploads that borrow film stars' names and faces.
const NEW_IN_BOLLYWOOD = bollywoodByCategory('New Hits')
  .filter((t) => /^(?:T-Series|Sony Music|Universal Music|Zee Music|YRF|Tips)/.test(t.artist))
  .slice(0, 12)

// Preset Hindi / Bollywood search lanes (work on both YouTube and Audius).
const HINDI_CHIPS: { label: string; q: string }[] = [
  { label: 'New Hits', q: 'new hindi song official video' },
  { label: 'Old Classics', q: 'old hindi song kishore kumar lata mangeshkar' },
  { label: '90s Bollywood', q: '90s bollywood hindi song' },
  { label: '2000s Hits', q: '2000s bollywood hindi song' },
  { label: '2010s Hits', q: '2010s bollywood hindi song' },
  { label: 'Arijit Singh', q: 'arijit singh song' },
  { label: 'Lata & Kishore', q: 'lata mangeshkar kishore kumar duet song' },
  { label: 'Mohammed Rafi', q: 'mohammed rafi song' },
  { label: 'Romantic', q: 'romantic hindi love song official video' },
  { label: 'Sad Songs', q: 'sad hindi song official video' },
  { label: 'Sufi', q: 'sufi song hindi rahat fateh ali khan' },
  { label: 'Ghazals', q: 'ghazal jagjit singh' },
  { label: 'Devotional', q: 'hindi bhajan devotional song' },
  { label: 'Wedding', q: 'bollywood wedding shaadi song' },
  { label: 'Punjabi', q: 'punjabi song official video' },
  { label: 'Honey Singh', q: 'yo yo honey singh song' },
  { label: 'Lo-Fi Hindi', q: 'hindi lofi song slowed reverb' },
  { label: 'Party', q: 'bollywood party dance song official video' },
]

// Hollywood / English chips = one per artist in the baked catalog. Filtering is
// zero-quota (baked); the live query is only used as a fallback if a chip is thin.
const HOLLYWOOD_CHIPS: { label: string; q: string }[] = HOLLYWOOD_ARTISTS.map((a) => ({
  label: a,
  q: `${a} official audio song`,
}))

// Indian podcasts (played from YouTube — full episodes, so the player search
// allows long videos). Each chip is a show / category → a YouTube search.
const INDIAN_PODCASTS: { label: string; q: string }[] = [
  { label: 'Trending', q: 'best indian podcast full episode hindi' },
  { label: 'The Ranveer Show', q: 'the ranveer show podcast full episode' },
  { label: 'Raj Shamani', q: 'figuring out with raj shamani podcast full episode' },
  { label: 'WTF · Nikhil Kamath', q: 'wtf is with nikhil kamath podcast episode' },
  { label: 'BeerBiceps', q: 'beerbiceps podcast hindi full episode' },
  { label: 'Dostcast', q: 'dostcast podcast full episode' },
  { label: 'Cyrus Says', q: 'cyrus says podcast ivm full episode' },
  { label: 'The Deshbhakt', q: 'the deshbhakt akash banerjee podcast' },
  { label: 'Sandeep Maheshwari', q: 'sandeep maheshwari podcast full' },
  { label: 'Finance', q: 'paisa vaisa indian finance podcast episode' },
  { label: 'Startups', q: 'indian startup founder podcast full episode' },
  { label: 'Tech', q: 'indian tech podcast full episode hindi' },
  { label: 'Comedy', q: 'indian comedy podcast hindi full episode' },
  { label: 'Spirituality', q: 'indian spirituality podcast hindi episode' },
  { label: 'Hindi Stories', q: 'hindi kahaniyan audio story podcast' },
  { label: 'Cricket', q: 'indian cricket podcast full episode' },
  { label: 'Bollywood Talk', q: 'bollywood celebrity interview podcast hindi' },
  { label: 'Health', q: 'health fitness podcast india hindi episode' },
]

// Tile palette (cycled) for the Browse catalog tiles: shades around the song's colour.
const TILE_COLORS = [
  [0.4, 0], [0.34, 40], [0.46, -30], [0.37, 20], [0.43, -50], [0.32, -15], [0.48, 30],
].map(([l, turn]) => `oklch(${l} .1 calc(var(--room-h) + ${turn}))`)

type Station = { name: string; q: string }

// ── Languages — powered by keyless YouTube search, so every catalog is real &
// huge (Indian regional + world). Clicking a tile opens a "station" of songs.
// NOTE on queries: YouTube returns 1–2h compilation videos for phrasings like
// "latest <lang> hit songs 2025" (filtered out as non-songs). Appending
// "official video" / "video song" reliably yields individual tracks (~39/40).
const LANGUAGES: Station[] = [
  { name: 'Hindi / Bollywood', q: 'bollywood hindi hit songs official video' },
  { name: 'Punjabi', q: 'punjabi hit songs official video' },
  { name: 'Tamil', q: 'tamil hit songs official video' },
  { name: 'Telugu', q: 'telugu hit songs official video' },
  { name: 'Bengali', q: 'bengali hit songs official video' },
  { name: 'Marathi', q: 'marathi hit songs official video' },
  { name: 'Gujarati', q: 'gujarati hit songs official video' },
  { name: 'Bhojpuri', q: 'bhojpuri hit songs official video' },
  { name: 'Kannada', q: 'kannada hit songs official video' },
  { name: 'Malayalam', q: 'malayalam hit songs official video' },
  { name: 'English / Pop', q: 'english pop hit songs official video' },
  { name: 'K-Pop', q: 'kpop song official mv' },
  { name: 'Spanish / Latin', q: 'latin reggaeton hit songs official video' },
  { name: 'Arabic', q: 'arabic hit songs official video' },
  { name: 'Japanese', q: 'jpop hit songs official video' },
  { name: 'Korean R&B', q: 'korean rnb song official mv' },
  { name: 'French', q: 'french pop song official video' },
  { name: 'Turkish', q: 'turkish pop song official video' },
  { name: 'Portuguese', q: 'brazilian hit songs official video' },
  { name: 'Afrobeats', q: 'afrobeats hit songs official video' },
  { name: 'Nepali', q: 'nepali hit songs official video' },
  { name: 'Urdu', q: 'coke studio pakistan song' },
]

// ── Genres — also via YouTube so mainstream genres Audius lacks are covered.
const WORLD_GENRES: Station[] = [
  { name: 'Pop', q: 'pop hit songs official video' },
  { name: 'Hip-Hop / Rap', q: 'hip hop rap song official video' },
  { name: 'Rock', q: 'rock song official video' },
  { name: 'EDM / Dance', q: 'edm dance song official video' },
  { name: 'Lo-Fi', q: 'lofi hip hop beats song' },
  { name: 'R&B / Soul', q: 'rnb soul song official video' },
  { name: 'Jazz', q: 'jazz song official audio' },
  { name: 'Classical', q: 'classical music famous piece' },
  { name: 'Metal', q: 'metal song official video' },
  { name: 'Country', q: 'country song official video' },
  { name: 'Indie', q: 'indie song official video' },
  { name: 'Reggae', q: 'reggae song official video' },
  { name: 'Blues', q: 'blues song official audio' },
  { name: 'Funk', q: 'funk song official video' },
  { name: 'Folk', q: 'folk acoustic song official video' },
  { name: 'Disco', q: 'disco song 70s 80s' },
  { name: 'Phonk', q: 'phonk song' },
  { name: 'Synthwave', q: 'synthwave song' },
]

// ── Moods & activities.
const MOODS: Station[] = [
  { name: 'Workout', q: 'workout motivation song official video' },
  { name: 'Chill', q: 'chill song official video' },
  { name: 'Party', q: 'party dance song official video' },
  { name: 'Focus', q: 'study focus song' },
  { name: 'Sleep', q: 'calm acoustic song' },
  { name: 'Romance', q: 'romantic love song official video' },
  { name: 'Sad', q: 'sad song official video' },
  { name: 'Happy', q: 'happy feel good song official video' },
  { name: 'Drive', q: 'long drive song official video' },
  { name: 'Throwback', q: 'throwback 2000s hit song official video' },
  { name: 'Meditation', q: 'meditation calm music' },
  { name: 'Devotional', q: 'devotional bhajan song' },
]
// The ones on Home: those with enough songs built in to open at once.
const HOME_MOODS = MOODS.filter((m) => stationSongs(m.name).length > 5)

/* ------------------------------------------------------------ navigation */

interface NavValue {
  view: View
  section: string
  query: string
  setQuery: (q: string) => void
  navigate: (v: View, section?: string) => void
  /** Open Browse. The search page shows results instead while a query is left in the box. */
  browse: () => void
  back: () => void
  forward: () => void
  canBack: boolean
  canForward: boolean
}

const NavContext = createContext<NavValue | null>(null)
export const useNav = () => {
  const ctx = useContext(NavContext)
  if (!ctx) throw new Error('useNav must be inside NavProvider')
  return ctx
}

function sectionForView(v: View): string {
  switch (v.type) {
    case 'home':
      return 'home'
    case 'search':
      return 'browse'
    case 'genre':
    case 'station':
      return 'browse'
    case 'library':
      return 'song'
    case 'myplaylist':
      return 'playlists'
    case 'shared':
      return 'playlists'
    case 'hindi':
      return 'hindi'
    case 'hollywood':
      return 'hollywood'
    case 'artists':
    case 'artist':
      return 'artists'
    case 'podcasts':
      return 'podcasts'
    case 'radio':
      return 'radio'
    case 'account':
      return 'account'
    case 'recap':
      return 'recap'
    case 'friends':
      return 'friends'
    case 'local':
      return 'local'
    case 'mix':
      return 'home'
    default:
      return ''
  }
}

// A shared playlist link looks like https://…/?pl=<id> — open straight into it.
function initialView(): { view: View; section: string } {
  try {
    const pl = new URLSearchParams(window.location.search).get('pl')
    if (pl) return { view: { type: 'shared', id: pl }, section: 'playlists' }
  } catch {
    /* noop */
  }
  // A friend invite (…/?friend=<id>) opens on the Friends tab, which offers to add them.
  if (friendRefFromUrl()) return { view: { type: 'friends' }, section: 'friends' }
  return { view: { type: 'home' }, section: 'home' }
}

function NavProvider({ children }: { children: ReactNode }) {
  // One state, so a navigate called from an old render can't leave the pointer
  // outside the history.
  const [{ history, pointer }, setNav] = useState(() => ({ history: [initialView()], pointer: 0 }))
  const [query, setQuery] = useState('')

  const navigate = (view: View, section = sectionForView(view)) =>
    setNav(({ history, pointer }) => {
      // A copy, so that clicking the page already shown also clears an error on it.
      const entry = { view: { ...view }, section }
      // The page already shown is replaced: another entry would only make Back look dead.
      return JSON.stringify(history[pointer].view) === JSON.stringify(view)
        ? { history: history.map((e, i) => (i === pointer ? entry : e)), pointer }
        : { history: [...history.slice(0, pointer + 1), entry], pointer: pointer + 1 }
    })
  const go = (step: number) =>
    setNav(({ history, pointer }) => ({
      history,
      pointer: Math.max(0, Math.min(history.length - 1, pointer + step)),
    }))

  const value: NavValue = {
    ...history[pointer],
    query,
    setQuery,
    navigate,
    browse: () => {
      setQuery('')
      navigate({ type: 'search' })
    },
    back: () => go(-1),
    forward: () => go(1),
    canBack: pointer > 0,
    canForward: pointer < history.length - 1,
  }
  return <NavContext.Provider value={value}>{children}</NavContext.Provider>
}

/* ----------------------------------------------------- UI panels (player) */

interface UIValue {
  fullscreen: boolean
  setFullscreen: (v: boolean) => void
  /** The Lyrics / Up next panel, opened on top of the page or the full-screen player. */
  panelOpen: boolean
  setPanelOpen: (v: boolean) => void
  panelTab: 'lyrics' | 'queue'
  setPanelTab: (t: 'lyrics' | 'queue') => void
}

const UIContext = createContext<UIValue | null>(null)
const useUI = () => {
  const ctx = useContext(UIContext)
  if (!ctx) throw new Error('useUI must be inside UIProvider')
  return ctx
}

function UIProvider({ children }: { children: ReactNode }) {
  const [fullscreen, setFullscreen] = useState(false)
  const [panelOpen, setPanelOpen] = useState(false)
  const [panelTab, setPanelTab] = useState<'lyrics' | 'queue'>('lyrics')
  const value: UIValue = {
    fullscreen,
    // The panel opened over one screen doesn't follow to the other.
    setFullscreen: (v) => {
      setPanelOpen(false)
      setFullscreen(v)
    },
    panelOpen,
    setPanelOpen,
    panelTab,
    setPanelTab,
  }
  return (
    <UIContext.Provider value={value}>
      <ImportProvider>{children}</ImportProvider>
    </UIContext.Provider>
  )
}

/* ------------------------------------------------------------ play mode */

// How a click on a song should behave depends on the page it is on.
//
// On a COLLECTION page (a playlist, Liked Songs, an artist, a mix) the song
// plays within that list, in the list's order. Everywhere else — search, Home,
// a genre or language lane — the list is just where the song happened to be
// found, so the click starts a RADIO: that song, then songs related to it.
//
// The page decides, not each row: CenterColumn provides the mode for the
// current view and every TrackRow / TrackCard under it reads it from here.
interface PlayMode {
  mode: 'collection' | 'radio'
  /** Shown in the queue as "Playing from …" for a collection. */
  label: string
}

const PlayModeContext = createContext<PlayMode>({ mode: 'collection', label: '' })

/** Returns the right "play this song" action for wherever the caller is rendered. */
function usePlayFrom(): (track: Track, context: Track[]) => void {
  const { mode, label } = useContext(PlayModeContext)
  const { playContext, playRadio } = usePlayer()
  return (track, context) =>
    mode === 'radio' ? playRadio(track) : playContext(context, track.id, label)
}

/* --------------------------------------------------------------- visuals */

export function Cover({
  src,
  fallbackSrc,
  alt,
  className,
  frame = 2,
}: {
  src?: string
  /**
   * Tried when `src` fails to load, before giving up to the placeholder.
   * This exists for YouTube art: maxresdefault is the one worth showing but is
   * missing for roughly one video in twelve, while hqdefault always exists. A
   * plain `a || b` cannot express that — the URL is non-empty either way, so the
   * fallback would never fire; only a load error reveals which.
   */
  fallbackSrc?: string
  alt: string
  className?: string
  /** Which frame of a video to prefer. */
  frame?: number
}) {
  // YouTube's own covers are adverts, so a plain frame of the video goes first.
  const frames = [frame, 3, 1].map((n) => frameUrl(src, n, 'mq')).filter(Boolean)
  const sources = [...frames, src, fallbackSrc].filter((s): s is string => !!s)
  // Kept with its artwork — persistent Cover instances (player bar, mini player)
  // are reused across tracks, so without this one broken image would show the
  // placeholder for every later track too.
  const [state, setState] = useState<{ src?: string; tried: number; crop?: CSSProperties }>({
    src,
    tried: 0,
  })
  const { tried, crop } = state.src === src ? state : { tried: 0, crop: undefined }
  const current = sources[tried]
  const giveUp = () => setState({ src, tried: tried + 1 })
  const isFrame = tried < frames.length
  const isVideo = !!current?.includes('ytimg.com')
  return (
    <div className={`cover ${isVideo ? 'cover--film' : ''} ${className ?? ''}`}>
      {current ? (
        <>
          {/* A square cover in a wide box sits on a blurred copy of itself. */}
          {!isVideo && <img className="cover__fill" src={current} alt="" loading="lazy" />}
          <img
            key={current}
            src={current}
            alt={alt}
            loading="lazy"
            // Frames are read for their black bars; other servers may refuse this.
            crossOrigin={isFrame ? 'anonymous' : undefined}
            style={crop}
            onError={giveUp}
            onLoad={(e) => {
              if (isMissing(e.currentTarget)) return giveUp()
              if (!isFrame) return
              const seen = readImage(e.currentTarget)
              if (seen?.dull) giveUp()
              else if (seen) setState({ src, tried, crop: cropFor([seen]) as CSSProperties })
            }}
          />
        </>
      ) : (
        <div className="cover__fallback" aria-hidden>
          <ListMusic size={'38%'} />
        </div>
      )}
    </div>
  )
}

/** The song the app is dressed in: the one playing, else today's pick. Never an old one. */
function useShownSong(): SongFrame {
  const { currentTrack: track, progress, duration, live } = usePlayer()
  if (!track) return picksFor().pick
  return { track, scene: live ? 3 : sceneAt(progress, duration || track.duration) }
}

/**
 * The picture of the shown song, or of another one, large. It fades from one frame to
 * the next as the song goes on.
 */
function SongStill({ of, small }: { of?: SongFrame; small?: boolean }) {
  const shown = useShownSong()
  const { track, scene } = of ?? shown
  const look = useLook(track.artwork)
  const id = `${track.id} ${scene}`
  const frame = look ? look.frames[scene - 1] : scene
  const sizes = small ? (['mq'] as const) : (['maxres', 'sd', 'mq'] as const)
  const frames = frame ? sizes.map((s) => frameUrl(track.artwork, frame, s)).filter(Boolean) : []
  const sources = [...frames, track.artworkLarge, track.artwork].filter(Boolean)
  const [state, setState] = useState({ id, tried: 0, loaded: false })
  const { tried, loaded } = state.id === id ? state : { tried: 0, loaded: false }
  // Wait for the look: its crop has to be there first, or the picture would jump.
  const src = look === undefined ? undefined : sources[tried]
  const film = !!src?.includes('ytimg.com')
  const style = look?.crop as CSSProperties | undefined

  // Stays underneath until the next picture has faded in over it.
  const [under, setUnder] = useState<{
    id: string
    src: string
    style?: CSSProperties
    film: boolean
  }>()
  useEffect(() => {
    if (!loaded || !src) return
    const t = setTimeout(() => setUnder({ id, src, style, film }), 950)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, id, src])

  const failed = () => setState({ id, tried: tried + 1, loaded: false })
  return (
    <div className="still" aria-hidden>
      {under && under.id !== id && (
        <img
          key={under.id}
          className={under.film ? '' : 'still__blur'}
          src={under.src}
          style={under.style}
          alt=""
        />
      )}
      {src && (
        <img
          key={id}
          className={`${film ? '' : 'still__blur'} ${loaded ? '' : 'is-coming'}`}
          src={src}
          style={style}
          alt=""
          onError={failed}
          onLoad={(e) =>
            isMissing(e.currentTarget) ? failed() : setState({ id, tried, loaded: true })
          }
        />
      )}
      {src && !film && !small && loaded && <img className="still__art" src={src} alt="" />}
    </div>
  )
}

/** The picture on top of a page: a frame of its first song, or an icon where there is none. */
export function HeadArt({
  track,
  scene = 2,
  icon: Icon,
}: Partial<SongFrame> & { icon: typeof Home }) {
  return (
    <div className="phead__cover phead__cover--art">
      {track?.artwork ? <SongStill of={{ track, scene }} /> : <Icon size={56} />}
    </div>
  )
}

/** Gives the whole app the colours of the picture on show. */
function SongLight() {
  const { track, scene } = useShownSong()
  const hues = useLook(track.artwork)?.hues
  const { room, light } = hues?.[scene - 1] ?? hues?.[0] ?? {}
  useEffect(() => {
    if (room === undefined || light === undefined) return
    setHues(room, light)
  }, [room, light])
  return null
}

function PlayingBars() {
  return (
    <span className="eq" aria-label="Now playing">
      <span></span>
      <span></span>
      <span></span>
      <span></span>
    </span>
  )
}

function Loading({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="state">
      <div className="spinner" />
      <span>{label}…</span>
    </div>
  )
}

function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  // Coming back online is the usual cure, so don't wait for the click.
  useEffect(() => {
    if (!onRetry) return
    window.addEventListener('online', onRetry)
    return () => window.removeEventListener('online', onRetry)
  }, [onRetry])

  return (
    <div className="state state--error">
      <p>{message}</p>
      <p className="state__hint">
        {onRetry
          ? 'Check your connection, then try again.'
          : 'Audius nodes can be flaky — try again in a moment.'}
      </p>
      {onRetry && (
        <button className="btn-follow" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  )
}

/* --------------------------------------------------------------- big play */

export function BigPlay({
  tracks,
  size = 52,
  name,
}: {
  tracks: Track[]
  size?: number
  /** Where it says it is playing from, when that isn't the page it is on. */
  name?: string
}) {
  const { playContext, currentTrack, isPlaying, togglePlay, queue, index, progress, duration } =
    usePlayer()
  // Pressing the page's big button means "play this list", even on a page
  // where clicking a single song would start a radio.
  const { label } = useContext(PlayModeContext)
  // "Is this button's list the one currently playing?" — compare by content, not
  // just length: a length check mis-fires between two equal-length lists that
  // share the current track, and breaks once autoplay radio grows the queue.
  const isThis =
    !!currentTrack &&
    tracks.length > 0 &&
    tracks.length <= queue.length &&
    tracks.every((t, i) => t.id === queue[i]?.id)
  const active = isThis && isPlaying
  // Stopped at the end of the last song: the list is over, so Play starts it again.
  const ended =
    !isPlaying && index === queue.length - 1 && duration > 0 && progress >= duration - 2
  return (
    <button
      className="bigplay"
      style={{ width: size, height: size }}
      disabled={!tracks.length}
      onClick={() =>
        isThis && !ended ? togglePlay() : playContext(tracks, undefined, name ?? label)
      }
      aria-label={`${active ? 'Pause' : 'Play'} ${name ?? ''}`.trim()}
    >
      {active ? (
        <Pause size={size * 0.42} fill="currentColor" />
      ) : (
        <Play size={size * 0.42} fill="currentColor" style={{ marginLeft: 2 }} />
      )}
    </button>
  )
}

/* ------------------------------------------------- add-to-playlist menu */

// A "+" button that opens a small popover to add a track to one of your
// playlists (or create a new one on the spot). The menu is rendered with
// position:fixed off the button's rect so it isn't clipped by the scroll area,
// and in document.body because a track row and the app window each capture
// fixed children and clip them too.
function AddToPlaylistButton({
  track,
  className = 'trow__queue',
  iconSize = 15,
}: {
  track: Track
  className?: string
  iconSize?: number
}) {
  const { playlists, createPlaylist, addToPlaylist, inPlaylist } = usePlaylists()
  // Keeps the song it was opened for: in the player bar the next one may start meanwhile.
  const [menu, setMenu] = useState<{ button: HTMLElement; track: Track } | null>(null)
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const popRef = useRef<HTMLDivElement>(null)

  const openMenu = (e: React.MouseEvent<HTMLElement>) => {
    e.stopPropagation()
    setMenu({ button: e.currentTarget, track })
    setCreating(false)
    setName('')
  }

  // Below the button, moved as far as its real size needs to stay on screen.
  useLayoutEffect(() => {
    const pop = popRef.current
    if (!menu || !pop) return
    const r = menu.button.getBoundingClientRect()
    const x = Math.min(window.innerWidth - pop.offsetWidth - 12, r.right - pop.offsetWidth)
    const y = Math.min(window.innerHeight - pop.offsetHeight - 12, r.bottom + 8)
    pop.style.left = `${Math.max(12, x)}px`
    pop.style.top = `${Math.max(12, y)}px`
  }, [menu, creating, playlists])

  useEffect(() => {
    if (!menu) return
    // In the document the menu comes last, far from its button.
    popRef.current?.focus({ preventScroll: true })
    const close = () => setMenu(null)
    // Don't close on scrolls that happen INSIDE the popover's own (scrollable)
    // playlist list — only on page/background scrolls.
    const onScroll = (e: Event) => {
      if (popRef.current?.contains(e.target as Node)) return
      close()
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('resize', close)
    window.addEventListener('keydown', onKey)
    document.addEventListener('scroll', onScroll, true)
    return () => {
      window.removeEventListener('resize', close)
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('scroll', onScroll, true)
      menu.button.focus({ preventScroll: true })
    }
  }, [menu])

  const create = () => {
    const n = name.trim()
    if (!n || !menu) return
    createPlaylist(n, [menu.track])
    setMenu(null)
  }

  // Playlists sync to the cloud and can be shared; a local file's path would be
  // meaningless (and a little revealing) anywhere but on this machine.
  if (track.source === 'local' && !menu) return null

  return (
    <>
      <button
        className={className}
        onClick={openMenu}
        aria-label="Add to playlist"
        title="Add to playlist"
      >
        <Plus size={iconSize} />
      </button>
      {menu &&
        createPortal(
          <>
            <div
              className="pop__scrim"
              onClick={() => setMenu(null)}
              onWheel={() => setMenu(null)}
            />
            <div
              ref={popRef}
              className="pop"
              role="dialog"
              aria-label="Add to playlist"
              tabIndex={-1}
              // React passes events on to the track row, which plays on double-click.
              onClick={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
            >
              <div className="pop__title">Add to playlist</div>
              <div className="pop__list">
                {playlists.length === 0 && !creating && (
                  <div className="pop__empty">No playlists yet — create one below.</div>
                )}
                {playlists.map((p) => {
                  const has = inPlaylist(p.id, menu.track.id)
                  return (
                    <button
                      key={p.id}
                      className={`pop__item ${has ? 'is-in' : ''}`}
                      onClick={() => {
                        addToPlaylist(p.id, [menu.track])
                        setMenu(null)
                      }}
                    >
                      <ListMusic size={14} />
                      <span className="pop__name" title={p.name}>
                        {p.name}
                      </span>
                      {has ? <Check size={15} /> : <Plus size={15} />}
                    </button>
                  )
                })}
              </div>
              {creating ? (
                <div className="pop__create">
                  <input
                    autoFocus
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') create()
                      if (e.key === 'Escape') setCreating(false)
                    }}
                    placeholder="Playlist name"
                    spellCheck={false}
                  />
                  <button className="pop__addbtn" onClick={create} aria-label="Create playlist">
                    <Check size={16} />
                  </button>
                </div>
              ) : (
                <button className="pop__new" onClick={() => setCreating(true)}>
                  <Plus size={16} /> New playlist
                </button>
              )}
            </div>
          </>,
          document.body,
        )}
    </>
  )
}

/* --------------------------------------------------------------- cards */

// Two quick clicks on a button inside a card or row are not a double-click on
// it. A row's number counts too: its play button is gone by the second click.
const onButton = (e: React.MouseEvent) => !!(e.target as Element).closest('button, .trow__index')

function TrackCard({ track, context }: { track: Track; context: Track[] }) {
  const { currentTrack, isPlaying, togglePlay } = usePlayer()
  const play = usePlayFrom()
  const isCurrent = currentTrack?.id === track.id
  const { title, by } = songName(track)
  return (
    <div
      className="card"
      onDoubleClick={(e) => !onButton(e) && play(track, context)}
      onClick={() => {
        if (isCoarsePointer()) play(track, context)
      }}
    >
      <div className="card__art">
        <Cover src={track.artwork} alt="" />
        <button
          className={`card__play ${isCurrent && isPlaying ? 'is-current' : ''}`}
          onClick={(e) => {
            e.stopPropagation()
            if (e.detail > 1) return // a double-click would pause what it just started
            if (isCurrent) togglePlay()
            else play(track, context)
          }}
          aria-label={`${isCurrent && isPlaying ? 'Pause' : 'Play'} ${title}`}
        >
          {isCurrent && isPlaying ? (
            <Pause size={18} fill="currentColor" />
          ) : (
            <Play size={18} fill="currentColor" />
          )}
        </button>
      </div>
      <div className="card__title" title={track.title}>
        {title}
      </div>
      <div className="card__sub" title={track.artist}>
        {by}
      </div>
    </div>
  )
}

function PlaylistCard({ playlist }: { playlist: Playlist }) {
  const { navigate } = useNav()
  return (
    <div className="card" onClick={() => navigate({ type: 'playlist', id: playlist.id })}>
      <div className="card__art">
        <Cover src={playlist.artwork} alt={playlist.name} />
        <button className="card__play" aria-label={`Open ${playlist.name}`}>
          <Play size={18} fill="currentColor" />
        </button>
      </div>
      <div className="card__title" title={playlist.name}>
        {playlist.name}
      </div>
      <div className="card__sub" title={playlist.description || playlist.owner}>
        {playlist.description?.trim() || `By ${playlist.owner}`}
      </div>
    </div>
  )
}

function Section({
  title,
  onShowAll,
  children,
}: {
  title: string
  onShowAll?: () => void
  children: ReactNode
}) {
  return (
    <section className="section">
      <div className="section__head">
        <h2>{title}</h2>
        {onShowAll && (
          <button className="section__all" onClick={onShowAll}>
            Show all
          </button>
        )}
      </div>
      <div className="row">{children}</div>
    </section>
  )
}

/* --------------------------------------------------- track list (details) */

const TrackRow = memo(function TrackRow({
  track,
  index,
  context,
  onRemove,
}: {
  track: Track
  index: number
  context: Track[]
  onRemove?: () => void
}) {
  const { currentTrack, isPlaying, togglePlay, toggleLike, isLiked, addToQueue, playRadio } =
    usePlayer()
  const play = usePlayFrom()
  const isCurrent = currentTrack?.id === track.id
  const liked = isLiked(track.id)
  const { title, by } = songName(track)
  return (
    <div
      className={`trow ${isCurrent ? 'is-current' : ''}`}
      onDoubleClick={(e) => !onButton(e) && play(track, context)}
    >
      <div className="trow__index">
        {isCurrent && isPlaying ? (
          <PlayingBars />
        ) : (
          <>
            <span className="trow__num">{index + 1}</span>
            <button
              className="trow__play"
              onClick={(e) => {
                if (e.detail > 1) return // a double-click would pause what it just started
                if (isCurrent) togglePlay()
                else play(track, context)
              }}
              aria-label={`Play ${title}`}
            >
              <Play size={13} fill="currentColor" />
            </button>
          </>
        )}
      </div>
      <div
        className="trow__main"
        onClick={() => {
          if (isCoarsePointer()) play(track, context)
        }}
      >
        <Cover src={track.artwork} alt="" className="trow__art" />
        <div className="trow__meta">
          <div className={`trow__title ${isCurrent ? 'accent' : ''}`} title={track.title}>
            {title}
          </div>
          <div className="trow__artist" title={track.artist}>
            {by}
          </div>
        </div>
      </div>
      <div className="trow__plays">{!!track.playCount && `${fmtCount(track.playCount)} plays`}</div>
      <div className="trow__actions">
        {canStartRadio(track) && (
          // Available on every page — inside a playlist this is how to leave
          // its order and hear more like one song.
          <button
            className="trow__queue trow__radio"
            onClick={() => playRadio(track)}
            aria-label="Start radio"
            title="Start radio — play songs like this"
          >
            <Radio size={15} />
          </button>
        )}
        <button
          className="trow__queue"
          onClick={() => addToQueue(track)}
          aria-label="Add to queue"
          title="Add to queue"
        >
          <ListPlus size={15} />
        </button>
        <AddToPlaylistButton track={track} className="trow__queue" />
        <button
          className={`trow__like ${liked ? 'is-liked' : ''}`}
          onClick={() => toggleLike(track)}
          aria-label={liked ? 'Unlike' : 'Like'}
        >
          <Heart size={15} fill={liked ? 'currentColor' : 'none'} />
        </button>
        {onRemove && (
          <button
            className="trow__queue trow__remove"
            onClick={onRemove}
            aria-label="Remove from playlist"
            title="Remove from playlist"
          >
            <X size={15} />
          </button>
        )}
      </div>
      <div className="trow__time">{fmtTime(track.duration)}</div>
    </div>
  )
})

const TLIST_PAGE = 60

/** Give it a `key` where one instance would be reused for a different list. */
export function TrackList({
  tracks,
  context,
  onRemove,
}: {
  tracks: Track[]
  context?: Track[]
  onRemove?: (track: Track, index: number) => void
}) {
  const ctx = context ?? tracks
  // Render incrementally: some baked lists are 700+ rows, and mounting them all
  // at once makes opening the view slow and janky. Show a page, then load more
  // as the sentinel scrolls into view.
  const [limit, setLimit] = useState(TLIST_PAGE)
  const shown = Math.min(limit, tracks.length)
  const sentinelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (shown >= tracks.length) return
    const el = sentinelRef.current
    if (!el) return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setLimit((n) => n + TLIST_PAGE)
      },
      { rootMargin: '800px 0px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [shown, tracks.length])

  return (
    // The built-in catalogues don't know their play counts: no column for those.
    <div className={`tlist ${tracks.some((t) => t.playCount) ? '' : 'tlist--noplays'}`}>
      <div className="tlist__head">
        <div className="trow__index">#</div>
        <div className="trow__main">Title</div>
        <div className="trow__plays">Plays</div>
        <div className="trow__like"></div>
        <div className="trow__time">
          <Clock3 size={15} />
        </div>
      </div>
      {tracks.slice(0, shown).map((t, i) => (
        <TrackRow
          key={`${t.id}-${i}`}
          track={t}
          index={i}
          context={ctx}
          onRemove={onRemove ? () => onRemove(t, i) : undefined}
        />
      ))}
      {shown < tracks.length && <div ref={sentinelRef} aria-hidden="true" style={{ height: 1 }} />}
    </div>
  )
}

/* ------------------------------------------------------------------ views */

// Phones only: they have no sidebar, so these places are reached from here.
function HomeChips() {
  const { navigate } = useNav()
  const { user } = useAuth()
  return (
    <div className="homechips">
      <button
        className="homechips__you"
        onClick={() => navigate({ type: 'account' }, 'account')}
        aria-label="Your account and settings"
      >
        {user?.picture ? <img src={user.picture} alt="" /> : <CircleUser size={20} />}
      </button>
      {/* The sidebar, with its own link to the app, is not on a phone's screen. */}
      {onAndroid() && <a href={downloadUrl()}>Get the app</a>}
      <button onClick={() => navigate({ type: 'hindi' })}>Bollywood</button>
      <button onClick={() => navigate({ type: 'hollywood' })}>Hollywood</button>
      <button onClick={() => navigate({ type: 'artists' })}>Artists</button>
      <button onClick={() => navigate({ type: 'podcasts' })}>Podcasts</button>
    </div>
  )
}

/** Plays a song and more like it, or pauses it. */
function SongPlay({ track, wide }: { track: Track; wide?: boolean }) {
  const { currentTrack, isPlaying, isBuffering, togglePlay, playRadio } = usePlayer()
  const current = currentTrack?.id === track.id
  const playing = current && isPlaying
  const label = playing ? 'Pause' : 'Play'
  return (
    <button
      className={`htile__play ${wide ? 'htile__play--wide' : ''}`}
      onClick={() => (current ? togglePlay() : playRadio(track))}
      aria-label={`${label} ${songName(track).title}`}
    >
      {current && isBuffering ? (
        <span className="spinner spinner--sm" />
      ) : playing ? (
        <Pause size={20} fill="currentColor" />
      ) : (
        <Play size={20} fill="currentColor" />
      )}
      {wide && label}
    </button>
  )
}

/** One of Home's tiles. A click on it opens a page; `play` is a button of its own. */
function HomeTile({
  area,
  name,
  note,
  view,
  play,
  children,
}: {
  area: string
  name: string
  note?: string
  view: View
  play?: ReactNode
  children: ReactNode
}) {
  const { navigate } = useNav()
  return (
    <div className={`htile htile--${area}`}>
      {children}
      <button className="htile__open" onClick={() => navigate(view)}>
        <b>{name}</b>
        <span>{note}</span>
      </button>
      {play}
    </div>
  )
}

function TodaysPick({ song }: { song: SongFrame }) {
  const { title, by } = songName(song.track)
  return (
    <section className="htile htile--pick">
      <SongStill of={song} />
      <div className="htile__text">
        <span>Today’s pick</span>
        {/* Film titles run from "Pal" to a whole sentence. */}
        <h2 className={title.length > 18 ? 'is-long' : ''} title={song.track.title}>
          {title}
        </h2>
        <p>{by}</p>
        <div className="htile__actions">
          <SongPlay track={song.track} wide />
          <LikeButton track={song.track} />
          <AddToPlaylistButton track={song.track} className="pbtn" iconSize={20} />
        </div>
      </div>
    </section>
  )
}

/** Its picture is the listener's own: the hours of the day they play music at. */
function RecapTile() {
  const { events, loading } = usePlayEvents()
  const { byHour, uniqueTracks, minutes } = useMemo(
    () => buildRecap(events, periodStart('month')),
    [events],
  )
  const most = Math.max(1, ...byHour)
  const songs = `${uniqueTracks} song${uniqueTracks === 1 ? '' : 's'}`
  const time = minutes < 60 ? `${minutes} min` : fmtDuration(minutes * 60)
  return (
    <HomeTile
      area="recap"
      name="Your Recap"
      note={
        loading || !uniqueTracks
          ? 'Your month in music'
          : `${songs}, about ${time} this month`
      }
      view={{ type: 'recap' }}
    >
      <div className="htile__hours" aria-hidden>
        {byHour.map((n, h) => (
          <i key={h} style={{ height: `${(n / most) * 100}%` }} />
        ))}
      </div>
    </HomeTile>
  )
}

function MoodTile() {
  const { navigate } = useNav()
  return (
    <section className="htile htile--moods">
      <h2>Pick a mood</h2>
      <div>
        {HOME_MOODS.map((m) => (
          <button key={m.name} onClick={() => navigate({ type: 'station', ...m })}>
            {m.name}
          </button>
        ))}
      </div>
    </section>
  )
}

/** What a tile says of the song in its picture. */
const songLine = (track: Track) => {
  const { title, by } = songName(track)
  return `${title} · ${by}`
}

// The layout never changes. What was played last comes far down the page, not on top.
function HomeView() {
  const { navigate, browse, setQuery } = useNav()
  const { recent, getStats } = usePlayer()
  const { mixes } = useMixes()
  const discover = mixes.find((m) => m.id === 'discover')
  const { pick, bollywood, hollywood } = picksFor()
  const [stats] = useState(() => getStats())
  const [playlists, setPlaylists] = useState<Playlist[]>([])

  useEffect(() => {
    let cancelled = false
    // Popular playlists are an Audius-only bonus row — best-effort, never blocks.
    fetchTrendingPlaylists()
      .then((p) => !cancelled && setPlaylists(p))
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <div className="view home">
      <HomeChips />
      <div className="hometiles">
        <TodaysPick song={pick} />
        <HomeTile
          area="bolly"
          name="Bollywood"
          note={songLine(bollywood.track)}
          view={{ type: 'hindi' }}
          play={<SongPlay track={bollywood.track} />}
        >
          <SongStill of={bollywood} />
        </HomeTile>
        <HomeTile
          area="holly"
          name="Hollywood"
          note={songLine(hollywood.track)}
          view={{ type: 'hollywood' }}
          play={<SongPlay track={hollywood.track} />}
        >
          <SongStill of={hollywood} />
        </HomeTile>
        <RecapTile />
        <HomeTile
          area="mix"
          name="Discovery Mix"
          note={discover?.blurb}
          view={{ type: 'mix', id: 'discover' }}
          play={discover && <BigPlay tracks={discover.tracks} size={44} name={discover.name} />}
        >
          {discover && <MixArt mix={discover} />}
        </HomeTile>
        <MoodTile />
      </div>

      <Section title="New in Bollywood" onShowAll={() => navigate({ type: 'hindi' })}>
        {NEW_IN_BOLLYWOOD.map((t) => (
          <TrackCard key={t.id} track={t} context={NEW_IN_BOLLYWOOD} />
        ))}
      </Section>

      <MadeForYou mixes={mixes.filter((m) => m !== discover)} />

      {recent.length > 0 && (
        <Section title="Played recently">
          {recent.slice(0, 12).map((t) => (
            <TrackCard key={t.id} track={t} context={recent} />
          ))}
        </Section>
      )}

      {stats.topArtists.length > 0 && (
        <div className="section">
          <div className="section__head">
            <h2>Your top artists</h2>
          </div>
          <div className="artist-chips">
            {stats.topArtists.slice(0, 8).map((a) => (
              <button
                className="artist-chip"
                key={a.artist}
                onClick={() => {
                  setQuery(a.artist)
                  navigate({ type: 'search' }, 'browse')
                }}
              >
                <span className="artist-chip__name">{a.artist}</span>
                <span className="artist-chip__count">{a.count} play{a.count === 1 ? '' : 's'}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {playlists.length > 0 && (
        <Section title="Popular playlists" onShowAll={browse}>
          {playlists.slice(0, 10).map((p) => (
            <PlaylistCard key={p.id} playlist={p} />
          ))}
        </Section>
      )}
    </div>
  )
}

function GenreView({ genre, name }: { genre: string; name: string }) {
  const [tracks, setTracks] = useState<Track[]>([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setErr(null)
    setTracks([])
    fetchTrending(genre || undefined)
      .then((t) => !cancelled && setTracks(t))
      .catch(() => !cancelled && setErr('Could not load this genre.'))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [genre])

  return (
    <div className="view">
      <header className="phead">
        <HeadArt track={tracks[0]} icon={Radio} />
        <div className="phead__meta">
          <span className="phead__type">Station · This week</span>
          <h1 className="phead__title">{name}</h1>
          <p className="phead__sub">{tracks.length} trending tracks</p>
          <div className="phead__actions">
            <BigPlay tracks={tracks} />
          </div>
        </div>
      </header>
      {loading ? <Loading /> : err ? <ErrorState message={err} /> : <TrackList tracks={tracks} />}
    </div>
  )
}

// A labeled grid of colorful category tiles; each opens a YouTube "station".
function CategoryGrid({ title, list, offset = 0 }: { title: string; list: Station[]; offset?: number }) {
  const { navigate } = useNav()
  return (
    <div className="section">
      <div className="section__head">
        <h2>{title}</h2>
      </div>
      <div className="tilegrid">
        {list.map((s, i) => (
          <button
            key={s.name}
            className="tile"
            style={{ background: TILE_COLORS[(i + offset) % TILE_COLORS.length] }}
            onClick={() => navigate({ type: 'station', q: s.q, name: s.name }, 'browse')}
          >
            <span>{s.name}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

function MobileSearchField() {
  const { query, setQuery } = useNav()
  return (
    <label className="msearch">
      <SearchIcon size={18} />
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search or paste a Spotify link"
        spellCheck={false}
      />
      {query && (
        <button className="msearch__clear" onClick={() => setQuery('')} aria-label="Clear search">
          <X size={16} />
        </button>
      )}
    </label>
  )
}

interface ImportJob {
  data: SpotifyImport
  /** The playlist being filled; null when the songs go to the queue. */
  savedId: string | null
  name: string
  scanned: number
  matched: number
  done: boolean
}

interface ImportValue {
  /** By Spotify link. */
  jobs: Record<string, ImportJob>
  /** Match the songs and put them in a new playlist, or with no name, play them. */
  startImport: (url: string, data: SpotifyImport, saveAs?: string) => Promise<void>
  /** Drop a finished import, so opening its link again offers to import again. */
  forget: (url: string) => void
}

const ImportContext = createContext<ImportValue | null>(null)
const useImports = () => {
  const ctx = useContext(ImportContext)
  if (!ctx) throw new Error('useImports must be inside ImportProvider')
  return ctx
}

// Runs the Spotify imports. It sits above the pages because an import has to go
// on after its page is left, for one to open the playlist it is filling.
function ImportProvider({ children }: { children: ReactNode }) {
  const { playTrack, appendToContext, queue } = usePlayer()
  const { createPlaylist, addToPlaylist } = usePlaylists()
  const [jobs, setJobs] = useState<Record<string, ImportJob>>({})

  // The queue the current "Just play" import is adding to. It only ever grows at
  // the end; any other change means something else was played, and the import
  // must leave that alone.
  const feedRef = useRef<{ queue: Track[] } | null>(null)
  useLayoutEffect(() => {
    const feed = feedRef.current
    if (!feed || queue === feed.queue) return
    if (queue.length > feed.queue.length && feed.queue.every((t, i) => queue[i] === t))
      feed.queue = queue
    else feedRef.current = null
  }, [queue])

  const startImport = async (url: string, data: SpotifyImport, saveAs?: string) => {
    // The playlist row is created FIRST and filled as matches arrive, so it
    // shows up in the sidebar immediately and the user can watch it populate
    // rather than waiting on a spinner.
    const savedId = saveAs ? createPlaylist(saveAs) : null
    let job: ImportJob = { data, savedId, name: saveAs ?? '', scanned: 0, matched: 0, done: false }
    const update = (patch: Partial<ImportJob>) => {
      job = { ...job, ...patch }
      setJobs((all) => ({ ...all, [url]: job }))
    }
    update({})

    // From here on, so that something played before the first match arrives
    // isn't cut off by it.
    let feed: typeof feedRef.current = savedId ? null : (feedRef.current = { queue })
    let started = false
    const queued = new Set<string>()
    const replaced = () => !!feed && feedRef.current !== feed

    // Returns how many were actually taken, so a skipped duplicate doesn't
    // inflate "saved N of M": two Spotify tracks often resolve to one video.
    const take = (songs: Track[]): number => {
      if (savedId) return addToPlaylist(savedId, songs)
      const fresh = songs.filter((t) => !queued.has(t.id) && queued.add(t.id))
      if (!fresh.length) return 0
      if (started) appendToContext(fresh)
      else {
        started = true
        feed = feedRef.current = { queue: fresh }
        playTrack(fresh[0], fresh)
      }
      return fresh.length
    }

    /**
     * Resolve every Spotify reference to a playable track, handing them to
     * `take` IN ORDER.
     *
     * Ordering is the whole reason for the results/drained bookkeeping: workers
     * finish out of order, so emitting on completion would scramble the playlist.
     * Instead each result parks at its own index and we drain the prefix that has
     * become contiguous — which keeps the saved playlist in Spotify's order.
     */
    const refs = data.tracks
    const results: (Track | null)[] = []
    let drained = 0
    let i = 0
    const worker = async () => {
      while (i < refs.length && !replaced()) {
        const idx = i++
        const found = await resolveTrack(refs[idx])
        if (replaced()) return // something else was played meanwhile
        results[idx] = found
        const songs: Track[] = []
        while (results[drained] !== undefined) {
          const t = results[drained++]
          if (t) songs.push(t)
        }
        update({ scanned: job.scanned + 1, matched: job.matched + take(songs) })
      }
    }
    // resolve a few at a time so playback starts fast and the queue fills in order
    await Promise.all([worker(), worker(), worker(), worker()])
    update({ done: true })
  }

  const forget = (url: string) =>
    setJobs((all) => {
      if (!all[url]?.done) return all
      const { [url]: _, ...rest } = all
      return rest
    })

  return (
    <ImportContext.Provider value={{ jobs, startImport, forget }}>{children}</ImportContext.Provider>
  )
}

// Paste a Spotify playlist/album/track link → read its songs, match each to a
// playable version from our sources (YouTube/Audius), and play. Spotify audio
// itself is licensed and can't be streamed, so we play matched versions.
function ImportView({ url }: { url: string }) {
  const { jobs, startImport, forget } = useImports()
  const { navigate } = useNav()
  const job = jobs[url]
  const [data, setData] = useState<SpotifyImport | null>(job?.data ?? null)
  const [error, setError] = useState('')
  const [name, setName] = useState('')

  useEffect(() => {
    let cancelled = false
    // Coming back to an import that is still running: its list is already here.
    if (!data)
      fetchSpotifyImport(url)
        .then((d) => {
          if (cancelled) return
          setData(d)
          // Prefill with Spotify's own name: that is almost always what someone
          // wants, and pre-filling turns "name this" from a chore into a glance.
          setName(d.name || 'Imported playlist')
        })
        .catch((e) => !cancelled && setError(String(e?.message || e)))
    return () => {
      cancelled = true
      forget(url)
    }
  }, [url])

  if (!data && !error)
    return (
      <div className="import import--state">
        <span className="spinner" />
        <p>Reading the Spotify link…</p>
      </div>
    )
  if (!data)
    return (
      <div className="import import--state">
        <p className="import__err">{error}</p>
        <p className="import__errsub">Public Spotify playlist, album or track links only.</p>
      </div>
    )

  const total = data.tracks.length
  const save = () => void startImport(url, data, name.trim())
  return (
    <div className="import">
      <div className="import__head">
        {data.image ? (
          <img className="import__img" src={data.image} alt="" />
        ) : (
          <div className="import__img import__img--ph">
            <ListMusic size={30} />
          </div>
        )}
        <div className="import__info">
          <span className="import__src">
            <span className="import__dot" /> Spotify {data.kind}
          </span>
          <h1 className="import__name" title={data.name}>
            {data.name}
          </h1>
          <span className="import__count">
            {data.truncated && data.total <= total
              ? `First ${total} songs — Spotify doesn’t share the rest`
              : `${data.total} song${data.total === 1 ? '' : 's'}`}
            {data.total > total ? ` · importing first ${total}` : ''}
          </span>
          {!job && (
            <div className="import__save">
              <label className="import__label" htmlFor="import-name">
                Save to your playlists as
              </label>
              <input
                id="import-name"
                className="import__input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && name.trim()) save()
                }}
                placeholder="Playlist name"
                maxLength={80}
                autoFocus
              />
              <div className="import__btns">
                <button className="import__cta" onClick={save} disabled={!name.trim()}>
                  <ListPlus size={17} /> Save playlist
                </button>
                <button className="btn-ghost" onClick={() => void startImport(url, data)}>
                  <Play size={15} /> Just play
                </button>
              </div>
            </div>
          )}
          {job && (
            <div className="import__prog">
              <div className="import__bar">
                <span
                  style={{ width: `${job.done ? 100 : Math.round((job.scanned / total) * 100)}%` }}
                />
              </div>
              <span className="import__progtxt">
                {job.done
                  ? job.savedId
                    ? `✓ Saved ${job.matched} of ${total} songs to “${job.name}”`
                    : `✓ Added ${job.matched} of ${total} songs to your queue`
                  : `Matching… ${job.scanned}/${total} · ${job.matched} ${job.savedId ? 'saved' : 'added'}`}
              </span>
              {job.done && job.savedId && (
                <button
                  className="import__open"
                  onClick={() => navigate({ type: 'myplaylist', id: job.savedId! }, 'playlists')}
                >
                  Open playlist <ChevronRight size={15} />
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="import__list">
        {data.tracks.slice(0, 80).map((t, i) => (
          <div className="import__row" key={i}>
            <span className="import__rownum">{i + 1}</span>
            <span className="import__rowmeta">
              <b title={t.title}>{t.title}</b>
              <i title={t.artist}>{t.artist}</i>
            </span>
          </div>
        ))}
        {data.tracks.length > 80 && (
          <div className="import__more">+ {data.tracks.length - 80} more</div>
        )}
      </div>
    </div>
  )
}

function SearchView() {
  const { query, navigate } = useNav()
  const [tracks, setTracks] = useState<Track[]>([])
  const [playlists, setPlaylists] = useState<Playlist[]>([])
  const [yt, setYt] = useState<Track[]>([])
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const q = query.trim()
    setTracks([])
    setPlaylists([])
    setYt([])
    setFailed(false)
    // A pasted Spotify link is handled by <ImportView>, not normal search.
    if (!q || parseSpotifyUrl(q)) {
      setLoading(false)
      return
    }
    setLoading(true)
    let cancelled = false
    const id = setTimeout(() => {
      // Each source is shown as soon as it answers, and fails on its own.
      const show = <T,>(search: Promise<T[]>, set: (found: T[]) => void) =>
        search
          .then((found) => !cancelled && set(found))
          .catch(() => !cancelled && setFailed(true))
      Promise.all([
        show(searchYT(q), setYt),
        show(searchTracks(q), setTracks),
        show(searchPlaylists(q), setPlaylists),
      ]).finally(() => !cancelled && setLoading(false))
    }, 350)
    return () => {
      cancelled = true
      clearTimeout(id)
    }
  }, [query, attempt])

  const spotify = parseSpotifyUrl(query.trim())
  if (spotify) {
    return (
      <div className="view">
        <MobileSearchField />
        <ImportView key={query.trim()} url={query.trim()} />
      </div>
    )
  }

  if (!query.trim()) {
    return (
      <div className="view">
        <MobileSearchField />
        <div className="head-block">
          <div className="head-block__text">
            <span className="eyebrow">Search by song or artist, or paste a Spotify link</span>
            <h1 className="big-title">Browse all</h1>
          </div>
        </div>
        <div className="section">
          <div className="section__head">
            <h2>Top Charts</h2>
          </div>
          <div className="tilegrid">
            {CHARTS.map((c, i) => (
              <button
                key={c.name}
                className="tile"
                style={{ background: TILE_COLORS[(i * 3) % TILE_COLORS.length] }}
                onClick={() => navigate({ type: 'genre', genre: c.genre, name: c.name }, 'browse')}
              >
                <span>{c.name}</span>
              </button>
            ))}
          </div>
        </div>
        <CategoryGrid title="Languages" list={LANGUAGES} offset={0} />
        <CategoryGrid title="Genres" list={WORLD_GENRES} offset={7} />
        <CategoryGrid title="Moods &amp; activities" list={MOODS} offset={3} />
        <div className="section">
          <div className="section__head">
            <h2>Stations on Audius</h2>
          </div>
          <div className="tilegrid">
            {GENRES.map((g, i) => (
              <button
                key={g.genre}
                className="tile"
                style={{ background: TILE_COLORS[(i + 5) % TILE_COLORS.length] }}
                onClick={() => navigate({ type: 'genre', genre: g.genre, name: g.name }, 'browse')}
              >
                <span>{g.name}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    )
  }

  const nothing = !tracks.length && !playlists.length && !yt.length

  return (
    <div className="view">
      <MobileSearchField />
      <div className="head-block">
        <div className="head-block__text">
          <span className="eyebrow">Results for</span>
          <h1 className="big-title">{query}</h1>
        </div>
      </div>

      {nothing && loading ? (
        <Loading label="Searching" />
      ) : nothing && failed ? (
        <ErrorState
          message="Search isn’t working right now."
          onRetry={() => setAttempt((n) => n + 1)}
        />
      ) : nothing ? (
        <div className="state">
          <p>No results found.</p>
        </div>
      ) : (
        <>
          {loading && (
            <div className="spinner spinner--sm" role="status" aria-label="Still searching" />
          )}
          {yt.length > 0 && (
            <>
              <div className="sub-head">
                <h3>From YouTube</h3>
                <span className="src-pill">
                  <Youtube size={13} /> Full catalog
                </span>
              </div>
              <TrackList tracks={yt.slice(0, 12)} />
            </>
          )}
          {tracks.length > 0 && (
            <>
              <div className="sub-head">
                <h3>From Audius</h3>
              </div>
              <TrackList tracks={tracks.slice(0, 8)} />
            </>
          )}
          {playlists.length > 0 && (
            <Section title="Playlists">
              {playlists.slice(0, 10).map((p) => (
                <PlaylistCard key={p.id} playlist={p} />
              ))}
            </Section>
          )}
        </>
      )}
    </div>
  )
}

function HindiView() {
  // chip 0 = "All"; chips 1.. map to HINDI_CHIPS[chip-1].
  const [chip, setChip] = useState(0)
  const [live, setLive] = useState<Track[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  // Baked, ZERO-QUOTA catalog: "All" shows the whole list, each chip filters by
  // category. Songs play through the IFrame by id — no YouTube search needed.
  const baked = useMemo<Track[]>(
    () => (chip === 0 ? BOLLYWOOD_TRACKS : bollywoodByCategory(HINDI_CHIPS[chip - 1].label)),
    [chip],
  )
  const useLive = chip !== 0 && baked.length < 6

  useEffect(() => {
    setErr(null)
    setLive(null)
    if (!useLive) {
      setLoading(false)
      return
    }
    // Rare fallback: a lane with too few baked songs → one (cached) live search.
    let cancelled = false
    const q = HINDI_CHIPS[chip - 1].q
    setLoading(true)
    searchYT(q)
      .then((r) => !cancelled && setLive(r))
      .catch(async () => {
        try {
          const a = await searchTracks(
            q.replace(/\b(songs?|latest|2025|slowed reverb|hits)\b/gi, '').trim() || 'hindi',
          )
          if (!cancelled) setLive(a)
        } catch {
          if (!cancelled) {
            setErr('Could not load this lane.')
            setLive([])
          }
        }
      })
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [chip, useLive])

  const tracks = useLive ? live ?? [] : baked

  return (
    <div className="view">
      <header className="phead">
        <HeadArt {...picksFor().bollywood} icon={Clapperboard} />
        <div className="phead__meta">
          <span className="phead__type">Made for India</span>
          <h1 className="phead__title">Bollywood &amp; Hindi</h1>
          <p className="phead__sub">
            {BOLLYWOOD_TRACKS.length}+ songs ready instantly — old &amp; new, streaming free. No
            waiting, no limits.
          </p>
          <div className="phead__actions">
            <BigPlay tracks={tracks} />
          </div>
        </div>
      </header>

      <div className="chips">
        <button className={`chip ${chip === 0 ? 'active' : ''}`} onClick={() => setChip(0)}>
          All
        </button>
        {HINDI_CHIPS.map((c, i) => (
          <button
            key={c.label}
            className={`chip ${chip === i + 1 ? 'active' : ''}`}
            onClick={() => setChip(i + 1)}
          >
            {c.label}
          </button>
        ))}
      </div>

      {loading ? (
        <Loading label="Loading Hindi songs" />
      ) : err ? (
        <ErrorState message={err} />
      ) : !tracks.length ? (
        <div className="state">
          <p>No songs found for this lane.</p>
        </div>
      ) : (
        <TrackList key={chip} tracks={tracks} />
      )}
    </div>
  )
}

// Hollywood / English songs — same baked + live-fallback pattern as HindiView,
// but chips are ARTISTS and "All" spans the whole catalog.
function HollywoodView() {
  // chip 0 = "All"; chips 1.. map to HOLLYWOOD_CHIPS[chip-1] (one per artist).
  const [chip, setChip] = useState(0)
  const [live, setLive] = useState<Track[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const baked = useMemo<Track[]>(
    () => (chip === 0 ? HOLLYWOOD_TRACKS : hollywoodByArtist(HOLLYWOOD_CHIPS[chip - 1].label)),
    [chip],
  )
  const useLive = chip !== 0 && baked.length < 6

  useEffect(() => {
    setErr(null)
    setLive(null)
    if (!useLive) {
      setLoading(false)
      return
    }
    // Fallback for a thin artist lane → one (cached) live search.
    let cancelled = false
    const q = HOLLYWOOD_CHIPS[chip - 1].q
    setLoading(true)
    searchYT(q)
      .then((r) => !cancelled && setLive(r))
      .catch(async () => {
        try {
          const a = await searchTracks(HOLLYWOOD_CHIPS[chip - 1].label)
          if (!cancelled) setLive(a)
        } catch {
          if (!cancelled) {
            setErr('Could not load this artist.')
            setLive([])
          }
        }
      })
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [chip, useLive])

  const tracks = useLive ? live ?? [] : baked

  return (
    <div className="view">
      <header className="phead">
        <HeadArt {...picksFor().hollywood} icon={Film} />
        <div className="phead__meta">
          <span className="phead__type">English · Global</span>
          <h1 className="phead__title">Hollywood &amp; English</h1>
          <p className="phead__sub">
            {HOLLYWOOD_TRACKS.length}+ songs across {HOLLYWOOD_ARTISTS.length} artists — pop, rock,
            hip-hop &amp; more, streaming free. Pick an artist below.
          </p>
          <div className="phead__actions">
            <BigPlay tracks={tracks} />
          </div>
        </div>
      </header>

      <div className="chips">
        <button className={`chip ${chip === 0 ? 'active' : ''}`} onClick={() => setChip(0)}>
          All
        </button>
        {HOLLYWOOD_CHIPS.map((c, i) => (
          <button
            key={c.label}
            className={`chip ${chip === i + 1 ? 'active' : ''}`}
            onClick={() => setChip(i + 1)}
          >
            {c.label}
          </button>
        ))}
      </div>

      {loading ? (
        <Loading label="Loading songs" />
      ) : err ? (
        <ErrorState message={err} />
      ) : !tracks.length ? (
        <div className="state">
          <p>No songs found for this artist.</p>
        </div>
      ) : (
        <TrackList key={chip} tracks={tracks} />
      )}
    </div>
  )
}

/* ------------------------------------------------------------ indian artists */

// Browse every artist in the baked Indian catalog, grouped by scene (Hindi,
// Punjabi, Tamil, …). A chip row like Hollywood's doesn't scale past ~50
// artists, so this is a proper directory with its own filter, and each artist
// gets a real page rather than a filtered lane.
function ArtistsView() {
  const { navigate } = useNav()
  const { data, error } = useIndianCatalog()
  const [q, setQ] = useState('')

  const scenes = useMemo(() => {
    if (!data) return []
    const needle = q.trim().toLowerCase()
    return data.INDIAN_SCENES.map((scene) => ({
      scene,
      artists: data
        .indianArtistsByScene(scene)
        .filter((a) => !needle || a.name.toLowerCase().includes(needle)),
    })).filter((s) => s.artists.length)
  }, [data, q])

  // Artwork for a card = the artist's first track thumbnail, so no separate
  // image set is needed for 185 people.
  //
  // Built once into a map rather than searched per card: a .find() over 7,336
  // tracks, run for each of 185 cards, is ~1.4M comparisons — and it re-ran on
  // every render, so every keystroke in the filter below paid it.
  const covers = useMemo(() => {
    const m = new Map<string, string>()
    if (data) for (const t of data.INDIAN_TRACKS) if (!m.has(t.artistTag)) m.set(t.artistTag, t.artwork)
    return m
  }, [data])

  if (error) return <ErrorState message={error} />
  if (!data) return <Loading label="Loading the catalogue" />

  const total = data.INDIAN_TRACKS.length
  const shown = scenes.reduce((n, s) => n + s.artists.length, 0)

  return (
    <div className="view">
      <header className="phead">
        <HeadArt icon={Mic2} />
        <div className="phead__meta">
          <span className="phead__type">Indian · All languages</span>
          <h1 className="phead__title">Artists</h1>
          <p className="phead__sub">
            {total.toLocaleString()} songs across {data.INDIAN_ARTISTS.length} artists —{' '}
            {data.INDIAN_SCENES.join(', ')}. Open anyone for their full catalogue.
          </p>
        </div>
      </header>

      <div className="artistsearch">
        <SearchIcon size={16} />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Find an artist…"
          aria-label="Find an artist"
        />
        {q && (
          <button onClick={() => setQ('')} aria-label="Clear">
            <X size={15} />
          </button>
        )}
      </div>

      {!shown ? (
        <div className="state">
          <p>No artist matches “{q}”.</p>
        </div>
      ) : (
        scenes.map(({ scene, artists }) => (
          <section key={scene} className="artistscene">
            <h2 className="artistscene__title">
              {scene} <span>{artists.length}</span>
            </h2>
            <div className="artistgrid">
              {artists.map((a) => (
                <button
                  key={a.name}
                  className="artistcard"
                  onClick={() => navigate({ type: 'artist', name: a.name }, 'artists')}
                >
                  <Cover src={covers.get(a.name)} alt={a.name} className="artistcard__art" />
                  <b>{a.name}</b>
                  <i>{a.count} songs</i>
                </button>
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  )
}

// One artist's full page — everything the harvest found for them.
function ArtistView({ name }: { name: string }) {
  const { navigate } = useNav()
  const { data, error } = useIndianCatalog()

  const tracks = useMemo(() => (data ? data.indianByArtist(name) : []), [data, name])
  const meta = data?.INDIAN_ARTISTS.find((a) => a.name === name)

  if (error) return <ErrorState message={error} />
  if (!data) return <Loading label="Loading songs" />

  return (
    <div className="view">
      <header className="phead">
        <Cover
          src={tracks[0]?.artwork || ''}
          alt={name}
          className="phead__cover phead__cover--artist"
        />
        <div className="phead__meta">
          <span className="phead__type">
            Artist{meta?.scene ? ` · ${meta.scene}` : ''}
          </span>
          <h1 className="phead__title">{name}</h1>
          <p className="phead__sub">
            {tracks.length} songs in the catalogue, streaming free.
          </p>
          <div className="phead__actions">
            <BigPlay tracks={tracks} />
            <button
              className="btn-ghost"
              onClick={() => navigate({ type: 'artists' }, 'artists')}
            >
              <ChevronLeft size={16} /> All artists
            </button>
          </div>
        </div>
      </header>

      {!tracks.length ? (
        <div className="state">
          <p>No songs found for this artist.</p>
        </div>
      ) : (
        <TrackList key={name} tracks={tracks} />
      )}
    </div>
  )
}

// Indian podcasts — full episodes streamed from YouTube. Same chip pattern as
// HindiView, but the search allows long videos (10 min – 5 h) so it returns
// whole episodes instead of dropping them as "too long".
function PodcastsView() {
  // chip 0 = "All"; chips 1.. map to INDIAN_PODCASTS[chip-1].
  const [chip, setChip] = useState(0)
  const [live, setLive] = useState<Track[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  // Baked, ZERO-QUOTA catalog: "All" shows every episode, each chip filters by
  // show. Episodes play through the IFrame by id — no YouTube search needed.
  const baked = useMemo<Track[]>(
    () => (chip === 0 ? PODCAST_TRACKS : podcastsByCategory(INDIAN_PODCASTS[chip - 1].label)),
    [chip],
  )
  const useLive = chip !== 0 && baked.length < 6

  useEffect(() => {
    setErr(null)
    setLive(null)
    if (!useLive) {
      setLoading(false)
      return
    }
    // Rare fallback: a show with too few baked episodes → one (cached) live search.
    let cancelled = false
    const q = INDIAN_PODCASTS[chip - 1].q
    setLoading(true)
    searchYT(q, { minSec: 600, maxSec: 60 * 60 * 5 })
      .then((r) => !cancelled && setLive(r))
      .catch(() => {
        if (!cancelled) {
          setErr('Could not load this show.')
          setLive([])
        }
      })
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [chip, useLive])

  const tracks = useLive ? live ?? [] : baked

  return (
    <div className="view">
      <header className="phead">
        <HeadArt track={tracks[0]} icon={Podcast} />
        <div className="phead__meta">
          <span className="phead__type">Talk &amp; audio</span>
          <h1 className="phead__title">Indian Podcasts</h1>
          <p className="phead__sub">
            {PODCAST_TRACKS.length}+ full episodes from India&rsquo;s top shows — ready instantly,
            streaming free.
          </p>
          <div className="phead__actions">
            <BigPlay tracks={tracks} />
          </div>
        </div>
      </header>

      <div className="chips">
        <button className={`chip ${chip === 0 ? 'active' : ''}`} onClick={() => setChip(0)}>
          All
        </button>
        {INDIAN_PODCASTS.map((c, i) => (
          <button
            key={c.label}
            className={`chip ${chip === i + 1 ? 'active' : ''}`}
            onClick={() => setChip(i + 1)}
          >
            {c.label}
          </button>
        ))}
      </div>

      {loading ? (
        <Loading label="Loading podcasts" />
      ) : err ? (
        <ErrorState message={err} />
      ) : !tracks.length ? (
        <div className="state">
          <p>No episodes found for this show.</p>
        </div>
      ) : (
        <TrackList key={chip} tracks={tracks} />
      )}
    </div>
  )
}

// Live internet radio — always-on SomaFM stations streamed through the audio
// element. 0 quota, no search.
function RadioView() {
  const { playTrack, togglePlay, currentTrack, isPlaying } = usePlayer()
  return (
    <div className="view">
      <header className="phead">
        <HeadArt icon={Radio} />
        <div className="phead__meta">
          <span className="phead__type">Live radio</span>
          <h1 className="phead__title">Radio</h1>
          <p className="phead__sub">
            Always-on, commercial-free stations — streaming live via SomaFM.
          </p>
        </div>
      </header>
      <div className="radiogrid">
        {RADIO_STATIONS.map((s) => {
          const cur = currentTrack?.id === s.id
          return (
            <button
              key={s.id}
              className={`radiocard ${cur ? 'is-current' : ''}`}
              onClick={() => (cur ? togglePlay() : playTrack(s, [s], 'Live radio'))}
            >
              <Cover src={s.artwork} alt={s.title} className="radiocard__art" />
              <span className="radiocard__meta">
                <b title={s.title}>{s.title}</b>
                <i title={s.artist}>{s.artist}</i>
              </span>
              <span className="radiocard__play" aria-hidden>
                {cur && isPlaying ? (
                  <Pause size={16} fill="currentColor" />
                ) : (
                  <Play size={16} fill="currentColor" style={{ marginLeft: 1 }} />
                )}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

// Generic "station" — one YouTube search query rendered as a track list. Powers
// every language / genre / mood tile on the Browse page (keyless yt-dlp search,
// with an Audius fallback so it still works if the dev helper is down).
function StationView({ q, name }: { q: string; name: string }) {
  const [tracks, setTracks] = useState<Track[]>([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setErr(null)
    // Baked, ZERO-QUOTA catalog first. Sparse stations (long-mix genres like
    // Lo-Fi / Sleep / Focus) fall through to a live search like before.
    const baked = stationSongs(name)
    if (baked.length >= 8) {
      setTracks(baked)
      setLoading(false)
      return () => {
        cancelled = true
      }
    }
    setLoading(true)
    setTracks([])
    // Plain-text query for Audius (strip YouTube-specific search words).
    const audiusQ =
      q.replace(/\b(official|video|mv|audio|hit|songs?|latest|2024|2025|playlist)\b/gi, '').trim() ||
      name
    searchYT(q)
      .then(async (r) => {
        if (cancelled) return
        // Thin YouTube yield (e.g. Lo-Fi / Meditation return long mixes that get
        // filtered) — supplement with Audius so the station still feels full.
        if (r.length >= 8) {
          setTracks(r)
          return
        }
        try {
          const a = await searchTracks(audiusQ)
          if (!cancelled) {
            const seen = new Set(r.map((t) => t.id))
            setTracks([...r, ...a.filter((t) => !seen.has(t.id))].slice(0, 40))
          }
        } catch {
          if (!cancelled) setTracks(r)
        }
      })
      .catch(async () => {
        try {
          const a = await searchTracks(audiusQ)
          if (!cancelled) setTracks(a)
        } catch {
          if (!cancelled) setErr('Could not load. Make sure the dev server (npm run dev) is running.')
        }
      })
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [q, name])

  return (
    <div className="view">
      <header className="phead">
        <HeadArt track={tracks[0]} icon={Disc3} />
        <div className="phead__meta">
          <span className="phead__type">
            Station <span className="src-pill"><Youtube size={13} /> Full catalog</span>
          </span>
          <h1 className="phead__title">{name}</h1>
          <p className="phead__sub">{tracks.length ? `${tracks.length} songs` : 'Streaming free via YouTube'}</p>
          <div className="phead__actions">
            <BigPlay tracks={tracks} />
          </div>
        </div>
      </header>
      {loading ? (
        <Loading label={`Loading ${name}`} />
      ) : err ? (
        <ErrorState message={err} />
      ) : !tracks.length ? (
        <div className="state">
          <p>No songs found for this station.</p>
        </div>
      ) : (
        <TrackList key={name} tracks={tracks} />
      )}
    </div>
  )
}

function PlaylistView({ id }: { id: string }) {
  const [playlist, setPlaylist] = useState<Playlist | null>(null)
  const [tracks, setTracks] = useState<Track[]>([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setErr(null)
    setPlaylist(null)
    setTracks([])
    Promise.all([fetchPlaylist(id), fetchPlaylistTracks(id)])
      .then(([p, t]) => {
        if (cancelled) return
        setPlaylist(p)
        setTracks(t)
      })
      .catch(() => !cancelled && setErr('Could not load this playlist.'))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [id])

  if (loading) return <Loading label="Loading playlist" />
  if (err) return <ErrorState message={err} />

  const totalSec = tracks.reduce((a, t) => a + t.duration, 0)

  return (
    <div className="view">
      <header className="phead">
        <Cover src={playlist?.artworkLarge} alt={playlist?.name ?? ''} className="phead__cover" />
        <div className="phead__meta">
          <span className="phead__type">Playlist</span>
          <h1 className="phead__title">{playlist?.name}</h1>
          {playlist?.description && <p className="phead__desc">{playlist.description}</p>}
          <p className="phead__sub">
            <strong>{playlist?.owner}</strong> · {tracks.length} song
            {tracks.length === 1 ? '' : 's'} · {Math.round(totalSec / 60)} min
          </p>
          <div className="phead__actions">
            <BigPlay tracks={tracks} />
          </div>
        </div>
      </header>
      <TrackList tracks={tracks} />
    </div>
  )
}

// One of your own playlists (create / rename / delete / remove songs). Backed by
// PlaylistsProvider — synced to Supabase when signed in, local otherwise.
// Share toggles for a playlist you own: public link + collaborative, with a
// copyable link. Cloud-only (needs sign-in so the playlist lives in Supabase).
function ShareControls({ pl }: { pl: UserPlaylist }) {
  const { setShare, waiting } = usePlaylists()
  const { user } = useAuth()
  const [copied, setCopied] = useState(false)
  const linkRef = useRef<HTMLInputElement>(null)
  const link = `${webOrigin()}/?pl=${pl.id}`
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
    } catch {
      // clipboard may be blocked; the field is selectable as a fallback
      linkRef.current?.focus()
      linkRef.current?.select()
      return
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }
  if (!user) {
    return (
      <div className="share share--off">
        <Share2 size={15} /> Sign in to share this playlist or make it collaborative.
      </div>
    )
  }
  return (
    <div className="share">
      <label className="share__opt">
        <span>
          <Link2 size={15} /> Public link <i>Anyone with the link can listen</i>
        </span>
        <span className="switch">
          <input
            type="checkbox"
            checked={pl.isPublic}
            onChange={(e) => setShare(pl.id, { isPublic: e.target.checked })}
          />
          <span className="switch__sl" />
        </span>
      </label>
      <label className="share__opt">
        <span>
          <Users size={15} /> Collaborative <i>Signed-in friends can add songs</i>
        </span>
        <span className="switch">
          <input
            type="checkbox"
            checked={pl.isCollaborative}
            onChange={(e) => setShare(pl.id, { isCollaborative: e.target.checked })}
          />
          <span className="switch__sl" />
        </span>
      </label>
      {/* Turning a link off doesn't count until the account knows. */}
      <div className="share__wait" role="status">
        {waiting && 'Saving to your account… Changes here take effect once that is done.'}
      </div>
      {(pl.isPublic || pl.isCollaborative) && (
        <div className="share__link">
          <input ref={linkRef} readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
          <button className="btn-solid" onClick={copy}>
            {copied ? (
              <>
                <Check size={15} /> Copied
              </>
            ) : (
              <>
                <Copy size={15} /> Copy link
              </>
            )}
          </button>
        </div>
      )}
    </div>
  )
}

function MyPlaylistView({ id }: { id: string }) {
  const { getPlaylist, renamePlaylist, deletePlaylist, removeFromPlaylist } = usePlaylists()
  const { navigate, browse } = useNav()
  const pl = getPlaylist(id)
  const [editing, setEditing] = useState(false)
  const [nameVal, setNameVal] = useState('')

  // The same view is reused when another playlist is opened.
  useEffect(() => setEditing(false), [id])

  if (!pl) {
    return (
      <div className="view">
        <div className="state">
          <p>This playlist doesn&rsquo;t exist anymore.</p>
          <button className="btn-follow" onClick={() => navigate({ type: 'home' }, 'home')}>
            Back home
          </button>
        </div>
      </div>
    )
  }

  const totalSec = pl.tracks.reduce((a, t) => a + t.duration, 0)
  const save = () => {
    const n = nameVal.trim()
    if (n && n !== pl.name) renamePlaylist(pl.id, n)
    setEditing(false)
  }
  const remove = () => {
    deletePlaylist(pl.id)
    navigate({ type: 'home' }, 'home')
  }

  return (
    <div className="view">
      <header className="phead">
        <HeadArt track={pl.tracks[0]} icon={ListMusic} />
        <div className="phead__meta">
          <span className="phead__type">Playlist</span>
          {editing ? (
            <div className="acct-edit">
              <input
                value={nameVal}
                onChange={(e) => setNameVal(e.target.value)}
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter') save()
                  if (e.key === 'Escape') setEditing(false)
                }}
                spellCheck={false}
              />
              <button className="btn-solid" onClick={save}>
                Save
              </button>
              <button className="btn-ghost" onClick={() => setEditing(false)}>
                Cancel
              </button>
            </div>
          ) : (
            <h1 className="phead__title">
              {pl.name}
              <button
                className="acct-editbtn"
                onClick={() => {
                  setNameVal(pl.name)
                  setEditing(true)
                }}
                aria-label="Rename playlist"
              >
                <Pencil size={16} />
              </button>
            </h1>
          )}
          <p className="phead__sub">
            <strong>You</strong> · {pl.tracks.length} song{pl.tracks.length === 1 ? '' : 's'}
            {pl.tracks.length ? ` · ${Math.round(totalSec / 60)} min` : ''}
          </p>
          <div className="phead__actions">
            <BigPlay tracks={pl.tracks} />
            <button className="btn-del" onClick={remove} title="Delete playlist">
              <Trash2 size={15} /> Delete
            </button>
          </div>
        </div>
      </header>
      <ShareControls pl={pl} />
      {pl.tracks.length ? (
        <TrackList key={id} tracks={pl.tracks} onRemove={(t) => removeFromPlaylist(pl.id, t.id)} />
      ) : (
        <div className="state">
          <p>This playlist is empty. Add songs with the + button on any track.</p>
          <button className="btn-follow" onClick={browse}>
            Find songs to add
          </button>
        </div>
      )}
    </div>
  )
}

// Inline search to add songs to a collaborative playlist you don't own.
function SharedAddBox({
  playlistId,
  tracks,
  onAdded,
}: {
  playlistId: string
  tracks: Track[]
  onAdded: (t: Track) => void
}) {
  const [q, setQ] = useState('')
  const [results, setResults] = useState<Track[]>([])
  const [loading, setLoading] = useState(false)
  const [adding, setAdding] = useState(false)
  const [err, setErr] = useState('')
  const latest = useRef(0)
  const add = async (t: Track) => {
    setErr('')
    setAdding(true)
    const result = await cloudAddToPlaylist(playlistId, [t])
    setAdding(false)
    if (result === 'ok') onAdded(t)
    else if (result === 'retry')
      setErr('Could not add that song. Check your connection, then try again.')
    else setErr('You can no longer add songs to this playlist.')
  }
  const search = async () => {
    const query = q.trim()
    if (!query) return
    const n = ++latest.current
    setLoading(true)
    try {
      const [yt, au] = await Promise.all([
        searchYT(query).catch(() => [] as Track[]),
        searchTracks(query).catch(() => [] as Track[]),
      ])
      if (n !== latest.current) return // a newer search has started
      const seen = new Set<string>()
      const merged = [...yt, ...au].filter((t) => t.id && !seen.has(t.id) && seen.add(t.id))
      setResults(merged.slice(0, 8))
    } finally {
      if (n === latest.current) setLoading(false)
    }
  }
  return (
    <div className="shadd">
      <div className="shadd__bar">
        <SearchIcon size={16} />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && search()}
          placeholder="Search songs to add…"
          spellCheck={false}
        />
        <button className="btn-solid" onClick={search}>
          Search
        </button>
      </div>
      {loading && <Loading label="Searching" />}
      {err && (
        <p className="login__err" role="alert">
          {err}
        </p>
      )}
      {results.map((t) => {
        const has = tracks.some((x) => x.id === t.id)
        return (
          <div className="shadd__row" key={t.id}>
            <Cover src={t.artwork} alt={t.title} className="shadd__art" />
            <span className="shadd__meta">
              <b title={t.title}>{songName(t).title}</b>
              <i title={t.artist}>{songName(t).by}</i>
            </span>
            <button
              className="shadd__add"
              onClick={() => void add(t)}
              disabled={adding || has}
              aria-label={has ? 'Already in this playlist' : 'Add to playlist'}
            >
              {has ? <Check size={16} /> : <Plus size={16} />}
            </button>
          </div>
        )
      })}
    </div>
  )
}

// Public/collaborative playlist opened from a share link (?pl=<id>). Anyone can
// view + play; signed-in users can add songs if it's collaborative.
function SharedPlaylistView({ id }: { id: string }) {
  const { navigate } = useNav()
  const { user } = useAuth()
  const { createPlaylist } = usePlaylists()
  const [data, setData] = useState<{
    playlist: { name: string; is_collaborative?: boolean }
    tracks: Track[]
  } | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setFailed(false)
    setData(null)
    setSaved(false)
    cloudFetchPublicPlaylist(id)
      .then((d) => !cancelled && setData(d))
      .catch(() => !cancelled && setFailed(true))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [id, attempt])

  if (loading) return <Loading label="Loading shared playlist" />
  if (failed)
    return (
      <ErrorState
        message="Could not load this playlist."
        onRetry={() => setAttempt((n) => n + 1)}
      />
    )
  if (!data)
    return (
      <div className="view">
        <div className="state">
          <p>This playlist is private or no longer shared.</p>
          <button className="btn-follow" onClick={() => navigate({ type: 'home' }, 'home')}>
            Go home
          </button>
        </div>
      </div>
    )

  const { playlist, tracks } = data
  const collab = !!playlist.is_collaborative
  const saveCopy = () => {
    createPlaylist(`${playlist.name} (copy)`, tracks)
    setSaved(true)
  }

  return (
    <div className="view">
      <header className="phead">
        <HeadArt track={tracks[0]} icon={collab ? Users : ListMusic} />
        <div className="phead__meta">
          <span className="phead__type">{collab ? 'Collaborative playlist' : 'Shared playlist'}</span>
          <h1 className="phead__title">{playlist.name}</h1>
          <p className="phead__sub">
            {tracks.length} song{tracks.length === 1 ? '' : 's'} · shared with you
          </p>
          <div className="phead__actions">
            <BigPlay tracks={tracks} />
            <button className="btn-del" onClick={saveCopy} disabled={saved}>
              {saved ? (
                <>
                  <Check size={15} /> Saved to your library
                </>
              ) : (
                <>
                  <Plus size={15} /> Save a copy
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {collab && user && (
        <div className="section">
          <div className="section__head">
            <h2>Add to this playlist</h2>
          </div>
          <SharedAddBox
            playlistId={id}
            tracks={tracks}
            onAdded={(t) =>
              setData((d) =>
                d
                  ? { ...d, tracks: d.tracks.some((x) => x.id === t.id) ? d.tracks : [...d.tracks, t] }
                  : d,
              )
            }
          />
        </div>
      )}
      {collab && !user && (
        <div className="state">
          <p>Sign in to add songs to this collaborative playlist.</p>
        </div>
      )}

      {tracks.length ? (
        <TrackList tracks={tracks} />
      ) : (
        <div className="state">
          <p>This playlist is empty so far.</p>
        </div>
      )}
    </div>
  )
}

function LibraryView() {
  const { liked } = usePlayer()
  const { playlists } = usePlaylists()
  const { navigate, browse } = useNav()
  return (
    <div className="view">
      {/* Phones have no sidebar, so this is where playlists are opened there. */}
      {playlists.length > 0 && (
        <Section title="Your playlists">
          {playlists.map((p) => (
            <div
              key={p.id}
              className="card"
              onClick={() => navigate({ type: 'myplaylist', id: p.id })}
            >
              <div className="card__art">
                <Cover src={p.tracks[0]?.artwork} alt={p.name} />
                <button className="card__play" aria-label={`Open ${p.name}`}>
                  <Play size={18} fill="currentColor" />
                </button>
              </div>
              <div className="card__title" title={p.name}>
                {p.name}
              </div>
              <div className="card__sub">
                {p.tracks.length} song{p.tracks.length === 1 ? '' : 's'}
              </div>
            </div>
          ))}
        </Section>
      )}
      <header className="phead">
        <HeadArt track={liked[0]} icon={Heart} />
        <div className="phead__meta">
          <span className="phead__type">Playlist</span>
          <h1 className="phead__title">Liked Songs</h1>
          <p className="phead__sub">
            <strong>You</strong> · {liked.length} song{liked.length === 1 ? '' : 's'}
          </p>
          <div className="phead__actions">
            <BigPlay tracks={liked} />
          </div>
        </div>
      </header>
      {liked.length ? (
        <TrackList tracks={liked} />
      ) : (
        <div className="state">
          <p>Songs you like will appear here.</p>
          <button className="btn-follow" onClick={browse}>
            Find something to like
          </button>
        </div>
      )}
    </div>
  )
}

/* ------------------------------------------------------------- dashboard */

function StatCard({
  icon,
  label,
  value,
  accent,
}: {
  icon: ReactNode
  label: string
  value: string | number
  accent?: boolean
}) {
  return (
    <div className={`stat ${accent ? 'stat--accent' : ''}`}>
      <span className="stat__icon">{icon}</span>
      <span className="stat__value">{value}</span>
      <span className="stat__label">{label}</span>
    </div>
  )
}

// Accent-colour picker. Persists to localStorage; applied app-wide via a
// [data-accent] attribute on <html> (theme.css overrides the accent tokens).
function ThemePicker() {
  const [accent, setAccent] = useState(() => {
    try {
      return localStorage.getItem('synapz:accent') || 'crimson'
    } catch {
      return 'crimson'
    }
  })
  const pick = (key: string) => {
    setAccent(key)
    try {
      localStorage.setItem('synapz:accent', key)
    } catch {
      /* noop */
    }
    applyAccent(key)
  }
  return (
    <section className="section">
      <div className="section__head">
        <h2>Colour</h2>
      </div>
      <div className="themepick">
        {THEMES.map((t) => (
          <button
            key={t.key}
            className={`themedot ${accent === t.key ? 'on' : ''}`}
            style={{ background: t.color }}
            onClick={() => pick(t.key)}
            aria-label={t.name}
            title={t.name}
          >
            {accent === t.key && <Check size={16} />}
          </button>
        ))}
      </div>
      <p className="setnote">
        {accent === 'crimson'
          ? 'The app takes its colours from the song that’s playing.'
          : 'The app stays in this colour. Pick the first one to follow the song.'}
      </p>
    </section>
  )
}

// Animated background ("vibe") picker — a mood/genre WebGL backdrop. Off by default.
function VibePicker() {
  const { vibe, setVibe } = useVibe()
  return (
    <section className="section">
      <div className="section__head">
        <h2>Vibe background</h2>
      </div>
      <div className="vibegrid">
        {VIBES.map((v) => (
          <button
            key={v.key}
            className={`vibecard ${vibe.key === v.key ? 'on' : ''} ${
              v.key === 'off' ? 'vibecard--off' : ''
            }`}
            onClick={() => setVibe(v.key)}
            style={
              v.key === 'off'
                ? undefined
                : {
                    backgroundImage: `linear-gradient(135deg, ${v.colors[0]}, ${v.colors[1]} 38%, ${v.colors[2]} 70%, ${v.colors[3]})`,
                  }
            }
            title={v.name}
          >
            <span className="vibecard__emoji">{v.emoji}</span>
            <span className="vibecard__name">{v.name}</span>
          </button>
        ))}
      </div>
      <p style={{ marginTop: 10, fontSize: 13, color: 'var(--muted-foreground)' }}>
        An animated 3D-style backdrop that matches your mood. Off by default; it uses the GPU
        lightly and pauses when the window is hidden.
      </p>
    </section>
  )
}

// Discord Rich Presence controls — desktop app only (renders nothing on web).
// Toggles the "Listening to Synapz Music" status and surfaces the live
// connection state reported by the desktop shell.
function DiscordSettings() {
  const [enabled, setEnabled] = useState(() => discordEnabled())
  const [status, setStatus] = useState<DiscordStatus | null>(null)

  useEffect(() => {
    if (!isDesktop()) return
    let live = true
    const poll = () => getDiscordStatus().then((s) => live && s && setStatus(s))
    poll()
    const iv = setInterval(poll, 4000)
    return () => {
      live = false
      clearInterval(iv)
    }
  }, [])

  if (!isDesktop()) return null

  const toggle = () => {
    const v = !enabled
    setEnabled(v)
    setDiscordEnabled(v)
  }

  const state = !status?.configured
    ? { dot: '#e0a30b', text: 'No Discord Application ID set — see the setup notes' }
    : status.connected
      ? { dot: '#1db954', text: 'Connected to Discord' }
      : { dot: '#8a8a92', text: 'Waiting for Discord — is the desktop app running?' }

  return (
    <section className="section">
      <div className="section__head">
        <h2>Discord presence</h2>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span
          style={{
            width: 10,
            height: 10,
            borderRadius: '50%',
            flex: '0 0 auto',
            background: enabled ? state.dot : '#5a5a62',
          }}
        />
        <span style={{ flex: 1, color: 'var(--muted-foreground)' }}>
          {enabled ? state.text : 'Turned off'}
        </span>
        <button className={enabled ? 'btn-solid' : 'btn-ghost'} onClick={toggle}>
          {enabled ? 'On' : 'Off'}
        </button>
      </div>
      <p style={{ marginTop: 10, fontSize: 13, color: 'var(--muted-foreground)' }}>
        Shows “Listening to Synapz Music” with album art and a progress bar on your Discord
        profile while a song plays. Requires the Discord desktop app to be running.
      </p>
    </section>
  )
}

// Cross-device listening history (cloud play_history). Signed-in only.
function CloudHistory() {
  const { user } = useAuth()
  const { playContext } = usePlayer()
  const [tracks, setTracks] = useState<Track[]>([])

  useEffect(() => {
    if (!user) {
      setTracks([])
      return
    }
    let cancelled = false
    cloudFetchHistory(40)
      .then((t) => !cancelled && t && setTracks(t))
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [user?.id])

  if (!user || !tracks.length) return null
  return (
    <section className="section">
      <div className="section__head">
        <h2>Listening history</h2>
        <span className="section__all">across your devices</span>
      </div>
      <TrackList tracks={tracks} context={tracks} />
      <button
        className="btn-ghost"
        style={{ marginTop: 10 }}
        onClick={() => playContext(tracks, tracks[0]?.id, 'Listening history')}
      >
        <Play size={14} fill="currentColor" /> Play all
      </button>
    </section>
  )
}

// Back up / restore the whole library (liked songs + playlists) as a JSON file.
// Works for everyone — no account needed — and re-imports merge (never duplicate).
function LibraryTransfer() {
  const { liked, likeAll } = usePlayer()
  const { playlists, createPlaylist, addToPlaylist, sync } = usePlaylists()
  const playlistsRef = useRef(playlists)
  playlistsRef.current = playlists
  const [status, setStatus] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const exportLib = () => {
    const data = {
      app: 'synapz-music',
      version: 1,
      liked,
      playlists: playlists.map((p) => ({ name: p.name, tracks: p.tracks })),
    }
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    // Swedish dates are written 2026-03-05, and in local time.
    a.download = `synapz-library-${new Date().toLocaleDateString('sv')}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const importLib = async (file: File) => {
    setStatus('Importing…')
    try {
      // Right after signing in the account's playlists may not be here yet, and
      // merging into nothing would make a second copy of each.
      await sync()
      const data = JSON.parse(await file.text())
      const { songs, playlists: pls } = importLibrary(
        data,
        { playlists: playlistsRef.current, likeAll, createPlaylist, addToPlaylist },
        isDesktop(), // the only place a file on this computer can be played
      )
      setStatus(
        songs || pls
          ? `Imported ${songs} liked song${songs === 1 ? '' : 's'} and ${pls} playlist${
              pls === 1 ? '' : 's'
            }.`
          : 'Nothing new to import from that file.',
      )
    } catch {
      setStatus('Could not read that file — make sure it’s a Synapz export.')
    }
  }

  return (
    <section className="section">
      <div className="section__head">
        <h2>Library backup</h2>
      </div>
      <div className="libxfer">
        <button className="btn-solid libxfer__btn" onClick={exportLib}>
          <Download size={16} /> Export
        </button>
        <button className="btn-ghost libxfer__btn" onClick={() => fileRef.current?.click()}>
          <Upload size={16} /> Import
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) importLib(f)
            e.target.value = ''
          }}
        />
        {status && <span className="libxfer__status">{status}</span>}
      </div>
    </section>
  )
}

function AccountView() {
  const { user, logout, rename, openAuth } = useAuth()
  const { liked, recent, getStats, playRadio } = usePlayer()
  const { navigate, setQuery } = useNav()
  const [stats, setStats] = useState(() => getStats())
  const [editing, setEditing] = useState(false)
  const [nameVal, setNameVal] = useState('')
  const [nameErr, setNameErr] = useState(false)

  // Refresh while the page is open so the live listening timer ticks.
  useEffect(() => {
    const iv = setInterval(() => setStats(getStats()), 1000)
    return () => clearInterval(iv)
  }, [getStats])

  const initials = (user?.name || 'U')
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
  const memberSince = user?.createdAt
    ? new Date(user.createdAt).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
    : '—'
  const fav = stats.topSongs[0]
  const weekMax = Math.max(1, ...stats.week.map((d) => d.sec))
  const weekTotal = stats.week.reduce((a, d) => a + d.sec, 0)

  const saveName = async () => {
    const n = nameVal.trim()
    if (n && n !== user?.name) {
      try {
        await rename(n)
      } catch {
        setNameErr(true)
        return
      }
    }
    setEditing(false)
  }

  const goArtist = (artist: string) => {
    setQuery(artist)
    navigate({ type: 'search' }, 'browse')
  }

  return (
    <div className="view">
      <header className="acct-head">
        {user?.picture ? (
          <img className="acct-avatar" src={user.picture} alt={user.name} />
        ) : (
          <span className="acct-avatar acct-avatar--initials">{initials}</span>
        )}
        <div className="acct-meta">
          <span className="eyebrow">Profile</span>
          {!user ? (
            // Signed out, this page is still where the device settings live
            // (theme, tray, hotkeys, Last.fm) and where local stats show.
            <h1 className="acct-name">Guest</h1>
          ) : editing ? (
            <div className="acct-edit">
              <input
                value={nameVal}
                onChange={(e) => setNameVal(e.target.value)}
                autoFocus
                onKeyDown={(e) => e.key === 'Enter' && saveName()}
                spellCheck={false}
              />
              <button className="btn-solid" onClick={saveName}>
                Save
              </button>
              <button className="btn-ghost" onClick={() => setEditing(false)}>
                Cancel
              </button>
              {nameErr && (
                <span className="login__err" role="alert">
                  Could not save your name. Try again.
                </span>
              )}
            </div>
          ) : (
            <h1 className="acct-name">
              {user.name}
              <button
                className="acct-editbtn"
                onClick={() => {
                  setNameVal(user.name || '')
                  setNameErr(false)
                  setEditing(true)
                }}
                aria-label="Edit name"
              >
                <Pencil size={15} />
              </button>
            </h1>
          )}
          {user ? (
            <div className="acct-tags">
              <span className="acct-tag">
                <Mail size={12} /> {user.email}
              </span>
              <span className="acct-tag">via {user.provider === 'google' ? 'Google' : 'Guest'}</span>
              <span className="acct-tag">Member since {memberSince}</span>
            </div>
          ) : (
            <div className="acct-tags">
              <span className="acct-tag">Sign in to sync likes, playlists and history</span>
            </div>
          )}
        </div>
        <div className="acct-actions">
          {user ? (
            <button
              className="btn-ghost"
              onClick={() => {
                logout()
                navigate({ type: 'home' }, 'home')
              }}
            >
              <LogOut size={15} /> Log out
            </button>
          ) : (
            <button className="btn-solid" onClick={() => openAuth('login')}>
              <LogIn size={15} /> Sign in
            </button>
          )}
        </div>
      </header>

      <div className="stat-grid">
        <StatCard icon={<Headphones size={18} />} label="Listening time" value={fmtDuration(stats.listenedSec)} accent />
        <StatCard icon={<Play size={16} fill="currentColor" />} label="Songs played" value={stats.totalPlays} />
        <StatCard icon={<ListMusic size={18} />} label="Unique tracks" value={stats.uniqueTracks} />
        <StatCard icon={<Heart size={18} />} label="Liked songs" value={liked.length} />
      </div>

      <div className="quicklinks">
        <button className="quicklink" onClick={() => navigate({ type: 'recap' })}>
          <Sparkles size={18} />
          <span>
            <b>Your Recap</b>
            <i>Top songs, artists and streaks</i>
          </span>
        </button>
        <button className="quicklink" onClick={() => navigate({ type: 'friends' })}>
          <Users size={18} />
          <span>
            <b>Friends</b>
            <i>See what they’re playing</i>
          </span>
        </button>
        <button className="quicklink" onClick={() => navigate({ type: 'local' })}>
          <HardDrive size={18} />
          <span>
            <b>Local files</b>
            <i>Play music from this device</i>
          </span>
        </button>
      </div>

      <ThemePicker />

      <VibePicker />

      <DiscordSettings />

      <DesktopSettings />

      <LastfmSettings />

      <CloudHistory />

      <LibraryTransfer />

      {fav && (
        <section className="section">
          <div className="section__head">
            <h2>Your favourite song</h2>
          </div>
          <button className="fav" onClick={() => playRadio(fav.track)}>
            <Cover src={fav.track.artwork} alt={fav.track.title} className="fav__art" />
            <div className="fav__meta">
              <span className="fav__title">{songName(fav.track).title}</span>
              <span className="fav__sub">{songName(fav.track).by}</span>
              <span className="fav__count">
                <TrendingUp size={13} /> Played {fav.count} time{fav.count > 1 ? 's' : ''}
              </span>
            </div>
            <span className="fav__play">
              <Play size={20} fill="currentColor" />
            </span>
          </button>
        </section>
      )}

      <section className="section">
        <div className="section__head">
          <h2>This week</h2>
          <span className="section__all">{fmtDuration(weekTotal)} listened</span>
        </div>
        <div className="weekchart">
          {stats.week.map((d, i) => (
            <div className="weekbar" key={i} title={fmtDuration(d.sec)}>
              <div className="weekbar__track">
                <div
                  className="weekbar__fill"
                  style={{ height: `${Math.round((d.sec / weekMax) * 100)}%` }}
                />
              </div>
              <span className="weekbar__label">{d.label}</span>
            </div>
          ))}
        </div>
      </section>

      {stats.topSongs.length > 0 && (
        <section className="section">
          <div className="section__head">
            <h2>Top songs</h2>
          </div>
          <div className="tlist">
            {stats.topSongs.map((x, i) => (
              <div
                className="trow"
                key={x.track.id}
                onDoubleClick={(e) => !onButton(e) && playRadio(x.track)}
              >
                <div className="trow__index">
                  <span className="trow__num">{i + 1}</span>
                  <button
                    className="trow__play"
                    onClick={() => playRadio(x.track)}
                    aria-label="Play"
                  >
                    <Play size={13} fill="currentColor" />
                  </button>
                </div>
                <div className="trow__main">
                  <Cover src={x.track.artwork} alt={x.track.title} className="trow__art" />
                  <div className="trow__meta">
                    <div className="trow__title">{songName(x.track).title}</div>
                    <div className="trow__artist">{songName(x.track).by}</div>
                  </div>
                </div>
                <div className="trow__plays">{x.count} play{x.count === 1 ? '' : 's'}</div>
                <div className="trow__like"></div>
                <div className="trow__time">{fmtTime(x.track.duration)}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {stats.topArtists.length > 0 && (
        <section className="section">
          <div className="section__head">
            <h2>Top artists</h2>
          </div>
          <div className="artist-chips">
            {stats.topArtists.map((a) => (
              <button className="artist-chip" key={a.artist} onClick={() => goArtist(a.artist)}>
                <span className="artist-chip__name">{a.artist}</span>
                <span className="artist-chip__count">{a.count} play{a.count === 1 ? '' : 's'}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {recent.length > 0 && (
        <Section title="Recently played">
          {recent.slice(0, 10).map((t) => (
            <TrackCard key={t.id} track={t} context={recent} />
          ))}
        </Section>
      )}

      {stats.totalPlays === 0 && (
        <div className="state">
          <p>Start playing songs and your stats will appear here.</p>
        </div>
      )}
    </div>
  )
}

/* --------------------------------------------------------------- sidebar */

// The sidebar's primary nav.
const MENU_ITEMS: { icon: typeof Home; label: string; section: string; view: View }[] = [
  { icon: Home, label: 'Home', section: 'home', view: { type: 'home' } },
  { icon: Clapperboard, label: 'Bollywood', section: 'hindi', view: { type: 'hindi' } },
  { icon: Film, label: 'Hollywood', section: 'hollywood', view: { type: 'hollywood' } },
  { icon: Mic2, label: 'Artists', section: 'artists', view: { type: 'artists' } },
  { icon: Podcast, label: 'Podcasts', section: 'podcasts', view: { type: 'podcasts' } },
  { icon: Users, label: 'Friends', section: 'friends', view: { type: 'friends' } },
]

function NavItem({
  icon: Icon,
  label,
  active,
  count,
  onClick,
}: {
  icon: typeof Home
  label: string
  active: boolean
  count?: number
  onClick: () => void
}) {
  return (
    <button className={`navitem ${active ? 'active' : ''}`} onClick={onClick}>
      <Icon size={20} />
      <span className="navitem__label">{label}</span>
      {!!count && <span className="navitem__count">{count}</span>}
    </button>
  )
}

function Sidebar() {
  const { section, navigate, query, setQuery, view } = useNav()
  const { user, logout, openAuth } = useAuth()
  const { playlists, createPlaylist } = usePlaylists()
  const { liked } = usePlayer()
  const [creating, setCreating] = useState(false)
  const [plName, setPlName] = useState('')

  const onSearchChange = (v: string) => {
    setQuery(v)
    if (view.type !== 'search') navigate({ type: 'search' }, 'browse')
  }

  const submitCreate = () => {
    const n = plName.trim()
    setPlName('')
    setCreating(false)
    if (n) navigate({ type: 'myplaylist', id: createPlaylist(n) })
  }

  const initials = (user?.name || 'U')
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()

  return (
    <aside className="sidebar">
      <div className="brand">
        <svg viewBox="0 0 64 64" width="30" height="30" aria-hidden>
          <defs>
            <linearGradient id="brand-g" x1="8" y1="6" x2="56" y2="60" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#ff3b4e" />
              <stop offset="1" stopColor="#b00d22" />
            </linearGradient>
          </defs>
          <circle cx="32" cy="32" r="32" fill="url(#brand-g)" />
          <g
            stroke="#0f1115"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="#0f1115"
          >
            <path d="M24 26 L20.5 18.5" opacity="0.9" />
            <path d="M42 24 L46 16" opacity="0.9" />
            <path d="M14 41 L24 26 L33 35 L42 24 L50 31" fill="none" />
            <circle cx="14" cy="41" r="3.6" />
            <circle cx="24" cy="26" r="4" />
            <circle cx="33" cy="35" r="3.4" />
            <circle cx="42" cy="24" r="4" />
            <circle cx="50" cy="31" r="3.6" />
          </g>
        </svg>
        <span className="brand__name">Synapz</span>
      </div>

      <div className="sidebar__scroll">
        <nav className="nav">
          <label className="navitem navitem--search" title="Search, or paste a Spotify link">
            <SearchIcon size={20} />
            <input
              value={query}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search"
              aria-label="Search or paste a Spotify link"
              spellCheck={false}
            />
          </label>
          {MENU_ITEMS.map((item) => (
            <NavItem
              key={item.section}
              icon={item.icon}
              label={item.label}
              active={section === item.section}
              onClick={() => navigate(item.view, item.section)}
            />
          ))}
        </nav>

        <h3 className="sidebar__head">Your library</h3>
        <nav className="nav">
          <NavItem
            icon={Heart}
            label="Liked Songs"
            count={liked.length}
            active={section === 'song'}
            onClick={() => navigate({ type: 'library' })}
          />
          <NavItem
            icon={HardDrive}
            label="Local files"
            active={section === 'local'}
            onClick={() => navigate({ type: 'local' })}
          />
          {playlists.map((p) => (
            <button
              key={p.id}
              className={`navitem ${
                view.type === 'myplaylist' && view.id === p.id ? 'active' : ''
              }`}
              onClick={() => navigate({ type: 'myplaylist', id: p.id })}
            >
              <Cover src={p.tracks[0]?.artwork} alt="" className="navitem__art" />
              <span className="navitem__label" title={p.name}>
                {p.name}
              </span>
              <span className="navitem__count">{p.tracks.length}</span>
            </button>
          ))}
          {!creating && (
            <button className="navitem" onClick={() => setCreating(true)}>
              <Plus size={20} />
              <span className="navitem__label">New playlist</span>
            </button>
          )}
        </nav>
        {creating && (
          <div className="sb-create">
            <input
              autoFocus
              value={plName}
              onChange={(e) => setPlName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') submitCreate()
                if (e.key === 'Escape') {
                  setCreating(false)
                  setPlName('')
                }
              }}
              placeholder="Playlist name"
              spellCheck={false}
            />
            <button className="sb-create__ok" onClick={submitCreate} aria-label="Create playlist">
              <Check size={15} />
            </button>
          </div>
        )}
      </div>

      <InstallButton />

      {!isDesktop() && (
        <a
          className="sb-getapp"
          href={downloadUrl()}
          target="_blank"
          rel="noopener noreferrer"
        >
          <Download size={16} />
          <span>{onAndroid() ? 'Get the Android app' : 'Get the desktop app'}</span>
        </a>
      )}

      {!user && (
        <button
          className={`sb-getapp ${section === 'account' ? 'on' : ''}`}
          onClick={() => navigate({ type: 'account' }, 'account')}
        >
          <SlidersHorizontal size={16} />
          <span>Settings &amp; stats</span>
        </button>
      )}

      {user ? (
        <div className={`profile ${section === 'account' ? 'active' : ''}`}>
          <button
            className="profile__main"
            onClick={() => navigate({ type: 'account' }, 'account')}
            title="Open your profile & stats"
          >
            {user.picture ? (
              <img className="profile__avatar profile__avatar--img" src={user.picture} alt={user.name} />
            ) : (
              <span className="profile__avatar">{initials}</span>
            )}
            <span className="profile__meta">
              <span className="profile__name">{user.name || 'Guest'}</span>
              <span className="profile__role">{user.provider === 'google' ? 'Google account' : 'Guest account'}</span>
            </span>
          </button>
          <button
            className="profile__logout"
            onClick={() => {
              logout()
              navigate({ type: 'home' }, 'home')
            }}
            aria-label="Log out"
            title="Log out"
          >
            <LogOut size={16} />
          </button>
        </div>
      ) : (
        <div className="authcta">
          <button className="authcta__signup" onClick={() => openAuth('signup')}>
            <UserPlus size={16} /> Sign up
          </button>
          <button className="authcta__login" onClick={() => openAuth('login')}>
            <LogIn size={16} /> Log in
          </button>
        </div>
      )}
    </aside>
  )
}

/* ----------------------------------------------------------- now playing */

function VolumeIcon({ volume, muted }: { volume: number; muted: boolean }) {
  if (muted || volume === 0) return <VolumeX size={16} />
  if (volume < 34) return <Volume size={16} />
  if (volume < 67) return <Volume1 size={16} />
  return <Volume2 size={16} />
}

/* ---------------------------------------------------- lyrics (synced) */

// The romanised line stands under each Hindi one, for whoever can't read it.
function LyricText({ text }: { text: string }) {
  return (
    <>
      <span>{text}</span>
      {hasDevanagari(text) && <small>{romanize(text)}</small>}
    </>
  )
}

function useLyrics(): { lyrics: Lyrics | null; loading: boolean; activeIdx: number } {
  const { currentTrack, progress } = usePlayer()
  const [found, setFound] = useState<{ id: string; lyrics: Lyrics | null }>()
  const trackId = currentTrack?.id

  useEffect(() => {
    if (!currentTrack) return
    let live = true
    fetchLyrics(currentTrack).then((lyrics) => live && setFound({ id: currentTrack.id, lyrics }))
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackId])

  const lyrics = found && found.id === trackId ? found.lyrics : null
  return {
    lyrics,
    loading: !!trackId && found?.id !== trackId,
    activeIdx: lyrics?.synced ? activeLineIndex(lyrics.synced, progress) : -1,
  }
}

function LyricsPanel() {
  const { currentTrack, seek } = usePlayer()
  const { lyrics, loading, activeIdx } = useLyrics()
  const boxRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    // Not scrollIntoView: that scrolls every ancestor too, and takes the player's
    // own controls off the screen with it.
    const box = boxRef.current
    const line = box?.children[activeIdx] as HTMLElement | undefined
    if (!line || !box) return
    const gap = line.getBoundingClientRect().top - box.getBoundingClientRect().top
    // The line before it stays in view.
    box.scrollTo({ top: box.scrollTop + gap - 64, behavior: 'smooth' })
  }, [activeIdx])

  if (!currentTrack)
    return <div className="lyrics lyrics--empty">Play a song and its words show up here.</div>
  if (loading)
    return (
      <div className="lyrics lyrics--empty">
        <span className="spinner" />
      </div>
    )
  if (lyrics?.instrumental)
    return <div className="lyrics lyrics--empty">This track is instrumental.</div>
  if (!lyrics) return <div className="lyrics lyrics--empty">No lyrics found for this song.</div>

  if (lyrics.synced) {
    return (
      <div className="lyrics lyrics--synced" ref={boxRef}>
        {lyrics.synced.map((line, i) => (
          <p
            key={i}
            className={`lyrics__line ${i === activeIdx ? 'is-active' : ''}`}
            onClick={() => seek(line.time)}
            title="Jump to this line"
          >
            {line.text ? <LyricText text={line.text} /> : '♪'}
          </p>
        ))}
        <div className="lyrics__src">Lyrics via lrclib.net</div>
      </div>
    )
  }
  return (
    <div className="lyrics lyrics--plain">
      {lyrics.plain!.split('\n').map((ln, i) => (
        <p key={i} className="lyrics__line lyrics__line--plain">
          {ln ? <LyricText text={ln} /> : ' '}
        </p>
      ))}
      <div className="lyrics__src">Lyrics via lrclib.net · not time-synced</div>
    </div>
  )
}

/* ---------------------------------------------------------- queue panel */

function QueueRow({
  track,
  playing,
  draggable,
  onPlay,
  onRemove,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
}: {
  track: Track
  playing?: boolean
  draggable?: boolean
  onPlay?: () => void
  onRemove?: () => void
  onDragStart?: () => void
  onDragOver?: (e: React.DragEvent) => void
  onDrop?: () => void
  onDragEnd?: () => void
}) {
  const { title, by } = songName(track)
  return (
    <div
      className={`qrow ${playing ? 'is-playing' : ''} ${draggable ? 'qrow--drag' : ''}`}
      draggable={draggable}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      onDoubleClick={(e) => !onButton(e) && onPlay?.()}
    >
      {draggable && (
        <span className="qrow__grip" aria-hidden>
          <GripVertical size={14} />
        </span>
      )}
      <Cover src={track.artwork} alt="" className="qrow__art" />
      <div className="qrow__meta">
        <div className="qrow__title" title={track.title}>
          {title}
        </div>
        <div className="qrow__artist" title={track.artist}>
          {by}
        </div>
      </div>
      {playing ? (
        <PlayingBars />
      ) : (
        <div className="qrow__actions">
          {onPlay && (
            <button className="qrow__btn" onClick={onPlay} aria-label="Play now">
              <Play size={13} fill="currentColor" />
            </button>
          )}
          {onRemove && (
            <button className="qrow__btn" onClick={onRemove} aria-label="Remove from queue">
              <X size={14} />
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function QueueList() {
  const {
    currentTrack,
    queue,
    index,
    userQueue,
    playUpNext,
    removeFromQueue,
    moveInQueue,
    clearQueue,
  } = usePlayer()
  const dragIdx = useRef<number | null>(null)
  const { playSource, autoplay, shuffle } = usePlayer()
  // Shuffle picks each next song only when the time comes, from the whole list.
  const contextNext = queue
    .map((track, i) => ({ track, i }))
    .filter(({ i }) => (shuffle ? i !== index : i > index))

  if (!currentTrack && !userQueue.length && !contextNext.length)
    return <div className="queuepanel__empty">Your queue is empty. Play something to begin.</div>

  return (
    <>
      {currentTrack && playSource && (playSource.kind === 'radio' || playSource.label) && (
        <div className={`queuepanel__source ${playSource.kind === 'radio' ? 'is-radio' : ''}`}>
          {playSource.kind === 'radio' ? <Radio size={14} /> : <ListMusic size={14} />}
          <span>
            {playSource.kind === 'radio' ? (
              <>
                Radio based on <b>{playSource.label}</b>
                {!autoplay && <i> · autoplay is off</i>}
              </>
            ) : (
              <>
                Playing from <b>{playSource.label}</b>
              </>
            )}
          </span>
        </div>
      )}
      {currentTrack && (
        <>
          <div className="queuepanel__label">Now playing</div>
          <QueueRow track={currentTrack} playing />
        </>
      )}
      {userQueue.length > 0 && (
        <>
          <div className="queuepanel__label">
            <span>Next in queue</span>
            <button className="link" onClick={clearQueue}>
              <ListX size={13} /> Clear
            </button>
          </div>
          {userQueue.map((t, i) => (
            <QueueRow
              key={`u-${t.id}-${i}`}
              track={t}
              draggable
              onPlay={() => playUpNext('user', i)}
              onRemove={() => removeFromQueue(i)}
              onDragStart={() => (dragIdx.current = i)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragIdx.current !== null && dragIdx.current !== i)
                  moveInQueue(dragIdx.current, i)
                dragIdx.current = null
              }}
              onDragEnd={() => (dragIdx.current = null)}
            />
          ))}
        </>
      )}
      {contextNext.length > 0 && (
        <>
          <div className="queuepanel__label">
            <span>{shuffle ? 'Up next, in random order' : 'Next up'}</span>
          </div>
          {contextNext.map(({ track, i }) => (
            <QueueRow
              key={`c-${track.id}-${i}`}
              track={track}
              onPlay={() => playUpNext('context', i)}
            />
          ))}
        </>
      )}
    </>
  )
}

/**
 * Lyrics and Up next. During a song, wide windows have it beside the page, but not on
 * Home (Shell); otherwise a button opens it on top (`onClose`).
 */
function SidePanel({ onClose }: { onClose?: () => void }) {
  const { panelTab, setPanelTab, setFullscreen } = useUI()
  return (
    <aside className="panel" aria-label="Lyrics and up next">
      {!onClose && (
        <button
          className="panel__still"
          onClick={() => setFullscreen(true)}
          aria-label="Open the full-screen player"
        >
          <SongStill />
        </button>
      )}
      <div className="panel__tabs">
        <button className={panelTab === 'lyrics' ? 'on' : ''} onClick={() => setPanelTab('lyrics')}>
          Lyrics
        </button>
        <button className={panelTab === 'queue' ? 'on' : ''} onClick={() => setPanelTab('queue')}>
          Up next
        </button>
        {onClose && (
          <button className="panel__close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        )}
      </div>
      <div className="panel__body">{panelTab === 'lyrics' ? <LyricsPanel /> : <QueueList />}</div>
    </aside>
  )
}

/* ------------------------------------------------- playback extras menu */

function ExtrasMenu({ onClose }: { onClose: () => void }) {
  const {
    rate,
    setRate,
    crossfade,
    setCrossfade,
    sleep,
    setSleepMinutes,
    setSleepEndOfTrack,
    clearSleep,
    canTuneAudio,
    autoplay,
    setAutoplay,
  } = usePlayer()
  const ref = useRef<HTMLDivElement>(null)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!sleep.endsAt) return
    const iv = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(iv)
  }, [sleep.endsAt])

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      // Ignore clicks anywhere in the .extras wrapper (which holds BOTH this menu
      // and its toggle button) — otherwise clicking the toggle to close would
      // fire this close, then the button's onClick would re-open it.
      const wrap = ref.current?.parentElement ?? ref.current
      if (wrap && !wrap.contains(e.target as Node)) onClose()
    }
    // defer so the opening click doesn't immediately close it
    const id = setTimeout(() => window.addEventListener('mousedown', onDown), 0)
    return () => {
      clearTimeout(id)
      window.removeEventListener('mousedown', onDown)
    }
  }, [onClose])

  const sleepActive = !!sleep.endsAt || sleep.endOfTrack
  const remain = sleep.endsAt ? Math.max(0, Math.round((sleep.endsAt - now) / 1000)) : 0
  const speeds = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]

  return (
    <div className="exmenu" ref={ref}>
      <div className="exmenu__sec">
        <div className="exmenu__title">
          <span>
            <Radio size={14} /> Autoplay radio
          </span>
          <label className="switch">
            <input
              type="checkbox"
              checked={autoplay}
              onChange={(e) => setAutoplay(e.target.checked)}
            />
            <span className="switch__sl" />
          </label>
        </div>
        <div className="exmenu__note">
          Follow a song with similar ones, and keep playing when a playlist ends.
        </div>
      </div>

      <div className="exmenu__sec">
        <div className="exmenu__title">
          <span>
            <Moon size={14} /> Sleep timer
          </span>
          {sleepActive && (
            <button className="link" onClick={clearSleep}>
              Turn off
            </button>
          )}
        </div>
        {sleep.endsAt ? (
          <div className="exmenu__note">Pausing in {fmtTime(remain)}</div>
        ) : sleep.endOfTrack ? (
          <div className="exmenu__note">Pausing at end of track</div>
        ) : (
          <div className="chips">
            {[5, 10, 15, 30, 45, 60].map((m) => (
              <button key={m} className="exchip" onClick={() => setSleepMinutes(m)}>
                {m} min
              </button>
            ))}
            <button className="exchip" onClick={setSleepEndOfTrack}>
              End of track
            </button>
          </div>
        )}
      </div>

      <div className="exmenu__sec">
        <div className="exmenu__title">
          <span>
            <Gauge size={14} /> Playback speed
          </span>
          <span className="exmenu__val">{rate}×</span>
        </div>
        <div className="chips">
          {speeds.map((s) => (
            <button
              key={s}
              className={`exchip ${rate === s ? 'on' : ''}`}
              onClick={() => setRate(s)}
            >
              {s}×
            </button>
          ))}
        </div>
      </div>

      <div className={`exmenu__sec ${!canTuneAudio ? 'exmenu__sec--locked' : ''}`}>
        <div className="exmenu__title">
          <span>Crossfade</span>
          <span className="exmenu__val">{crossfade ? `${crossfade}s` : 'Off'}</span>
        </div>
        <input
          className="range range--ex"
          type="range"
          min={0}
          max={12}
          step={1}
          value={crossfade}
          disabled={!canTuneAudio}
          onChange={(e) => setCrossfade(Number(e.target.value))}
          style={fill((crossfade / 12) * 100)}
          aria-label="Crossfade seconds"
        />
      </div>

      <MiniPlayerRow onOpen={onClose} />

      {!canTuneAudio && (
        <div className="exmenu__locked">
          <Lock size={13} />
          <span>
            Crossfade works on <b>Audius</b> tracks. YouTube songs (Bollywood, podcasts, radio
            &amp; most search results) play through YouTube&rsquo;s own player, which doesn&rsquo;t
            let apps adjust the sound.
          </span>
        </div>
      )}
    </div>
  )
}

/* ------------------------------------------------ full-screen now playing */

function Transport({ big }: { big?: boolean }) {
  const {
    currentTrack,
    isPlaying,
    isBuffering,
    togglePlay,
    next,
    prev,
    shuffle,
    repeat,
    toggleShuffle,
    cycleRepeat,
    queue,
    userQueue,
    playRadio,
  } = usePlayer()
  const nothing = !currentTrack && !userQueue.length && !queue.length
  const size = big ? 24 : 20
  return (
    <div className={`transport ${big ? 'transport--big' : ''}`}>
      <button
        className={`pbtn ${shuffle ? 'on' : ''}`}
        onClick={toggleShuffle}
        aria-label="Shuffle"
        aria-pressed={shuffle}
      >
        <Shuffle size={size - 2} />
      </button>
      <button className="pbtn" onClick={prev} aria-label="Previous">
        <SkipBack size={size} fill="currentColor" />
      </button>
      <button
        className="pplay"
        onClick={() => (nothing ? playRadio(picksFor().pick.track) : togglePlay())}
        aria-label={isPlaying ? 'Pause' : 'Play'}
      >
        {isBuffering ? (
          <span className="spinner spinner--sm" />
        ) : isPlaying ? (
          <Pause size={size + 2} fill="currentColor" />
        ) : (
          <Play size={size + 2} fill="currentColor" style={{ marginLeft: 2 }} />
        )}
      </button>
      <button className="pbtn" onClick={next} aria-label="Next">
        <SkipForward size={size} fill="currentColor" />
      </button>
      <button
        className={`pbtn ${repeat !== 'off' ? 'on' : ''}`}
        onClick={cycleRepeat}
        aria-label={`Repeat: ${repeat}`}
      >
        {repeat === 'one' ? <Repeat1 size={size - 2} /> : <Repeat size={size - 2} />}
      </button>
    </div>
  )
}

function SeekBar() {
  const { currentTrack, progress, duration, seek, live } = usePlayer()
  // A live station has no end to show and can't be seeked.
  const dur = live ? 0 : duration || currentTrack?.duration || 0
  return (
    <input
      className="range range--seek"
      type="range"
      min={0}
      max={dur || 0}
      step={0.5}
      value={Math.min(progress, dur || 0)}
      disabled={live || !currentTrack}
      onChange={(e) => seek(Number(e.target.value))}
      style={fill(dur ? (progress / dur) * 100 : 0)}
      aria-label="Seek"
      aria-valuetext={live ? 'Live' : `${fmtTime(progress)} of ${fmtTime(dur)}`}
    />
  )
}

function VolumeControl() {
  const { volume, muted, setVolume, toggleMute } = usePlayer()
  return (
    <div className="volume">
      <button className="pbtn" onClick={toggleMute} aria-label="Mute" aria-pressed={muted}>
        <VolumeIcon volume={volume} muted={muted} />
      </button>
      <input
        className="range range--vol"
        type="range"
        min={0}
        max={100}
        value={muted ? 0 : volume}
        onChange={(e) => setVolume(Number(e.target.value))}
        style={fill(muted ? 0 : volume)}
        aria-label="Volume"
      />
    </div>
  )
}

function ExtrasButton() {
  const [open, setOpen] = useState(false)
  return (
    <div className="extras">
      <button
        className={`pbtn ${open ? 'on' : ''}`}
        onClick={() => setOpen((o) => !o)}
        aria-label="Playback settings"
        aria-expanded={open}
        title="Sleep timer, speed & crossfade"
      >
        <Ellipsis size={20} />
      </button>
      {open && <ExtrasMenu onClose={() => setOpen(false)} />}
    </div>
  )
}

function LikeButton({ track }: { track: Track | null }) {
  const { toggleLike, isLiked } = usePlayer()
  const liked = !!track && isLiked(track.id)
  return (
    <button
      className={`pbtn ${liked ? 'on' : ''}`}
      disabled={!track}
      onClick={() => track && toggleLike(track)}
      aria-label={liked ? 'Unlike' : 'Like'}
    >
      <Heart size={20} fill={liked ? 'currentColor' : 'none'} />
    </button>
  )
}

/** The song's own frames along its timeline, each where it is from, to jump to. */
function Scenes() {
  const { currentTrack, progress, duration, seek, live } = usePlayer()
  const { scene } = useShownSong()
  const dur = live ? 0 : duration || currentTrack?.duration || 0
  const film = !!dur && !!frameUrl(currentTrack?.artwork, 1, 'mq')
  return (
    <div className={`scenes ${film ? '' : 'scenes--plain'}`}>
      {film &&
        [1, 2, 3].map((n) => (
          <button
            key={n}
            className={`scenes__cue ${n === scene ? 'on' : ''}`}
            style={{ left: `${n * 25}%` }}
            onClick={() => seek((dur * n) / 4)}
            aria-label={`Go to ${fmtTime((dur * n) / 4)}`}
          >
            <Cover src={currentTrack!.artwork} alt="" frame={n} />
          </button>
        ))}
      <SeekBar />
      <time>{fmtTime(progress)}</time>
      <time>{live ? 'Live' : fmtTime(dur)}</time>
    </div>
  )
}

function NowPlaying() {
  const { fullscreen, setFullscreen, panelOpen, setPanelOpen, setPanelTab } = useUI()
  // Not mounted while closed, so nothing here runs behind the app. This outlives it.
  const [subtitles, setSubtitles] = useState(true)

  useEffect(() => {
    if (!fullscreen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (panelOpen) setPanelOpen(false)
      else setFullscreen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [fullscreen, setFullscreen, panelOpen, setPanelOpen])

  if (!fullscreen) return null
  return (
    <NowPlayingScreen
      subtitles={subtitles}
      onSubtitles={() => setSubtitles((s) => !s)}
      onQueue={() => {
        setPanelTab('queue')
        setPanelOpen(!panelOpen)
      }}
    />
  )
}

function NowPlayingScreen({
  subtitles,
  onSubtitles,
  onQueue,
}: {
  subtitles: boolean
  onSubtitles: () => void
  onQueue: () => void
}) {
  const { setFullscreen, panelOpen, setPanelOpen } = useUI()
  const { currentTrack: t } = usePlayer()
  const { lyrics, activeIdx } = useLyrics()
  const line = lyrics?.synced?.[activeIdx]?.text
  const { title, by } = t ? songName(t) : { title: 'Nothing playing', by: '' }

  return (
    <div className="nowfs" role="dialog" aria-label="Now playing">
      <div className="nowfs__glow">
        <SongStill small />
      </div>
      <div className="nowfs__screen">
        <SongStill />
        {subtitles && line && (
          <p className="nowfs__line">
            <LyricText text={line} />
          </p>
        )}
      </div>
      <div className="nowfs__top">
        <button
          className="nowfs__subs"
          onClick={onSubtitles}
          disabled={!lyrics?.synced}
          aria-pressed={subtitles && !!lyrics?.synced}
          title={lyrics?.synced ? undefined : 'This song has no timed lyrics'}
        >
          <Captions size={20} /> Lyrics on screen
        </button>
        <button onClick={onQueue} aria-pressed={panelOpen}>
          <ListMusic size={20} /> <span>Up next</span>
        </button>
        <button
          className="nowfs__close"
          onClick={() => setFullscreen(false)}
          aria-label="Exit full screen"
        >
          <Minimize2 size={20} />
          <ChevronDown size={26} />
        </button>
      </div>
      {/* Phones: the words scroll under the picture instead of lying on it. */}
      <div className="nowfs__verse">
        <LyricsPanel />
      </div>
      <Scenes />
      <div className="nowfs__under">
        <div className="nowfs__name">
          <h1 title={t?.title}>{title}</h1>
          <p>{by}</p>
        </div>
        <Transport big />
        <div className="nowfs__end">
          <LikeButton track={t} />
          {t && <AddToPlaylistButton track={t} className="pbtn" iconSize={20} />}
          <ListenAlongButton />
          <ExtrasButton />
          <VolumeControl />
        </div>
      </div>
      {panelOpen && <SidePanel onClose={() => setPanelOpen(false)} />}
    </div>
  )
}

function Player() {
  const { currentTrack, userQueue, progress, duration, live } = usePlayer()
  const { setFullscreen, panelOpen, setPanelOpen } = useUI()

  // Desktop app: this bar *is* the taskbar hover preview — the shell crops the
  // thumbnail to these bounds. No-op in the browser.
  const barRef = useRef<HTMLDivElement>(null)
  useEffect(() => watchPlayerRect(barRef.current), [])

  const dur = duration || currentTrack?.duration || 0
  const name = currentTrack && songName(currentTrack)

  return (
    <div className="player" ref={barRef}>
      <ListenBar />
      <div className="player__bar">
        <SeekBar />
        <div className="player__now">
          {currentTrack && name && (
            <>
              <button
                className="player__open"
                onClick={() => setFullscreen(true)}
                aria-label="Open the full-screen player"
              >
                <Cover src={currentTrack.artwork} alt="" className="player__art" />
                <span className="player__meta">
                  <b title={currentTrack.title}>{name.title}</b>
                  <i title={currentTrack.artist}>{name.by}</i>
                </span>
              </button>
              <LikeButton track={currentTrack} />
              <AddToPlaylistButton track={currentTrack} className="pbtn" iconSize={20} />
            </>
          )}
        </div>
        <Transport />
        <div className="player__end">
          {currentTrack && (
            <span className="player__time">
              {live ? 'Live' : `${fmtTime(progress)} / ${fmtTime(dur)}`}
            </span>
          )}
          <ListenAlongButton />
          {/* Not where the panel is beside the page already. */}
          <button
            className={`listenbtn player__panelbtn ${panelOpen ? 'on' : ''}`}
            onClick={() => setPanelOpen(!panelOpen)}
            disabled={!currentTrack && !userQueue.length}
            aria-label="Lyrics and up next"
            aria-expanded={panelOpen}
            title="Lyrics and up next"
          >
            <ListMusic size={20} /> <span>Lyrics</span>
          </button>
          <ExtrasButton />
          <VolumeControl />
          <button
            className="pbtn"
            disabled={!currentTrack}
            onClick={() => setFullscreen(true)}
            aria-label="Full screen"
            title="Full screen"
          >
            <Maximize2 size={18} />
          </button>
        </div>
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- center */

// Which pages are collections (play in their own order) and what to call them.
// Any view not listed here is a discovery page, where picking a song starts a
// radio. Podcasts are a collection: an episode is followed by the next episode.
function collectionLabel(view: View, playlistName: (id: string) => string): string | null {
  switch (view.type) {
    case 'library':
      return 'Liked Songs'
    case 'myplaylist':
      return playlistName(view.id) || 'Your playlist'
    case 'shared':
      return 'Shared playlist'
    case 'playlist':
      return 'Playlist'
    case 'artist':
      return view.name
    case 'mix':
      return 'Made for you'
    case 'local':
      return 'Local files'
    case 'podcasts':
      return 'Podcasts'
    case 'recap':
      return 'Your top songs'
    default:
      return null
  }
}

// Names for the discovery pages, used when their "play all" button is pressed.
function discoveryLabel(view: View): string {
  switch (view.type) {
    case 'genre':
    case 'station':
      return view.name
    case 'hindi':
      return 'Bollywood'
    case 'hollywood':
      return 'Hollywood'
    case 'search':
      return 'Search results'
    default:
      return ''
  }
}

function greeting(name = ''): string {
  const h = new Date().getHours()
  const time = h < 5 || h >= 17 ? 'evening' : h < 12 ? 'morning' : 'afternoon'
  return [`Good ${time}`, name.trim().split(/\s+/)[0]].filter(Boolean).join(', ')
}

function CenterColumn() {
  const { view, back, forward, canBack, canForward } = useNav()
  const { user } = useAuth()
  const { playlists } = usePlaylists()
  const scrollRef = useRef<HTMLDivElement>(null)

  const playMode = useMemo<PlayMode>(() => {
    const label = collectionLabel(view, (id) => playlists.find((p) => p.id === id)?.name || '')
    return label === null
      ? { mode: 'radio', label: discoveryLabel(view) }
      : { mode: 'collection', label }
  }, [view, playlists])

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 })
  }, [view])

  let body: ReactNode
  switch (view.type) {
    case 'home':
      body = <HomeView />
      break
    case 'search':
      body = <SearchView />
      break
    case 'library':
      body = <LibraryView />
      break
    case 'playlist':
      body = <PlaylistView id={view.id} />
      break
    case 'myplaylist':
      body = <MyPlaylistView id={view.id} />
      break
    case 'shared':
      body = <SharedPlaylistView id={view.id} />
      break
    case 'genre':
      body = <GenreView genre={view.genre} name={view.name} />
      break
    case 'station':
      body = <StationView q={view.q} name={view.name} />
      break
    case 'hindi':
      body = <HindiView />
      break
    case 'hollywood':
      body = <HollywoodView />
      break
    case 'artists':
      body = <ArtistsView />
      break
    case 'artist':
      body = <ArtistView name={view.name} />
      break
    case 'podcasts':
      body = <PodcastsView />
      break
    case 'radio':
      body = <RadioView />
      break
    case 'account':
      body = <AccountView />
      break
    case 'recap':
      body = <RecapView />
      break
    case 'mix':
      body = <MixView id={view.id} />
      break
    case 'friends':
      body = <FriendsView />
      break
    case 'local':
      body = <LocalFilesView />
      break
  }

  return (
    <section className={`center ${view.type === 'home' ? 'center--home' : ''}`}>
      <div className="center__bar">
        <button className="histbtn" disabled={!canBack} onClick={back} aria-label="Back">
          <ChevronLeft size={20} />
        </button>
        <button className="histbtn" disabled={!canForward} onClick={forward} aria-label="Forward">
          <ChevronRight size={20} />
        </button>
        {view.type === 'home' && <h1>{greeting(user?.name)}</h1>}
      </div>
      <div className="center__scroll" ref={scrollRef}>
        <PlayModeContext.Provider value={playMode}>
          <ErrorBoundary resetKey={view}>{body}</ErrorBoundary>
        </PlayModeContext.Provider>
      </div>
    </section>
  )
}

/* -------------------------------------------------------------- login */

// Sign in / sign up popup, rendered INSIDE the app window (not a separate page
// or tab). Opened from the sidebar's "Log in / Sign up" buttons; auto-closes the
// moment a session exists (handled in AuthProvider).
function AuthModal() {
  const { authOpen, authMode, authError, closeAuth, loginWithGoogle, googleEnabled } = useAuth()
  const [authErr, setAuthErr] = useState('')
  const [busy, setBusy] = useState(false)

  // This stays mounted while closed, so each opening starts clean.
  useEffect(() => {
    setAuthErr('')
    setBusy(false)
  }, [authOpen])

  // Esc closes the popup.
  useEffect(() => {
    if (!authOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeAuth()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [authOpen, closeAuth])

  if (!authOpen) return null
  const signup = authMode === 'signup'

  const doGoogle = async () => {
    setAuthErr('')
    setBusy(true)
    try {
      await loginWithGoogle()
      // Desktop signs in through the browser and never hears if that was abandoned.
      if (isDesktop()) setBusy(false)
    } catch (e: any) {
      // e.g. provider not enabled in Supabase, or a network error before redirect.
      setAuthErr(e?.message || 'Sign-in failed. Please try again.')
      setBusy(false)
    }
  }

  return (
    <div className="authmodal" onClick={closeAuth}>
      <div className="authmodal__card" onClick={(e) => e.stopPropagation()}>
        <button className="modal__close" onClick={closeAuth} aria-label="Close">
          <X size={18} />
        </button>
        <div className="login__brand">
          <svg viewBox="0 0 64 64" width="44" height="44" aria-hidden>
            <defs>
              <linearGradient id="login-g" x1="8" y1="6" x2="56" y2="60" gradientUnits="userSpaceOnUse">
                <stop offset="0" stopColor="#ff3b4e" />
                <stop offset="1" stopColor="#b00d22" />
              </linearGradient>
            </defs>
            <circle cx="32" cy="32" r="32" fill="url(#login-g)" />
            <g stroke="#0f1115" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" fill="#0f1115">
              <path d="M14 41 L24 26 L33 35 L42 24 L50 31" fill="none" />
              <circle cx="14" cy="41" r="3.6" />
              <circle cx="24" cy="26" r="4" />
              <circle cx="33" cy="35" r="3.4" />
              <circle cx="42" cy="24" r="4" />
              <circle cx="50" cy="31" r="3.6" />
            </g>
          </svg>
          <h1>{signup ? 'Create your account' : 'Welcome back'}</h1>
          <p>Sign in with Google to save your likes, playlists &amp; listening stats across devices.</p>
        </div>

        {googleEnabled ? (
          <>
            <button className="gbtn" onClick={doGoogle} disabled={busy}>
              <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
                <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z" />
                <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.81.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z" />
                <path fill="#FBBC05" d="M3.97 10.72a5.4 5.4 0 0 1 0-3.44V4.95H.96a9 9 0 0 0 0 8.1l3.01-2.33z" />
                <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z" />
              </svg>
              {busy ? 'Connecting…' : 'Continue with Google'}
            </button>
            {(authErr || authError) && (
              <p className="login__err" role="alert">
                {authErr || authError}
              </p>
            )}
          </>
        ) : (
          <p className="login__note">
            Sign-in isn’t configured yet. Set <code>VITE_SUPABASE_URL</code> &amp;{' '}
            <code>VITE_SUPABASE_ANON_KEY</code> to enable it.
          </p>
        )}
      </div>
    </div>
  )
}

/* ----------------------------------------------------------- mobile chrome */

// Compact bottom mini-player (phones). Tap the artwork/title to open the
// full-screen Now Playing; play/pause + next stay inline.
function MobileMiniPlayer() {
  const { currentTrack, userQueue, isPlaying, isBuffering, togglePlay, next, progress, duration } =
    usePlayer()
  const { setFullscreen } = useUI()
  // Songs can be queued before anything has played; show the one Play will start.
  const track = currentTrack ?? userQueue[0]
  if (!track) return null
  const dur = duration || track.duration || 0
  const { title, by } = songName(track)
  return (
    <div className="mini">
      <div className="mini__prog">
        <span style={{ width: dur ? `${Math.min(100, (progress / dur) * 100)}%` : '0%' }} />
      </div>
      <button className="mini__open" onClick={() => setFullscreen(true)} aria-label="Open player">
        <Cover src={track.artwork} alt="" className="mini__art" />
        <span className="mini__meta">
          <b title={track.title}>{title}</b>
          <i title={track.artist}>{by}</i>
        </span>
      </button>
      <button className="mini__btn mini__play" onClick={togglePlay} aria-label={isPlaying ? 'Pause' : 'Play'}>
        {isBuffering ? (
          <span className="spinner spinner--sm" />
        ) : isPlaying ? (
          <Pause size={20} fill="currentColor" />
        ) : (
          <Play size={20} fill="currentColor" />
        )}
      </button>
      <button className="mini__btn" onClick={next} aria-label="Next">
        <SkipForward size={20} fill="currentColor" />
      </button>
    </div>
  )
}

// Bottom tab bar (phones) — primary navigation.
function MobileNav() {
  const { section, navigate, browse } = useNav()
  return (
    <nav className="mnav">
      <button
        className={`mnav__tab ${section === 'home' ? 'on' : ''}`}
        onClick={() => navigate({ type: 'home' }, 'home')}
      >
        <Home size={22} />
        <span>Home</span>
      </button>
      <button className={`mnav__tab ${section === 'browse' ? 'on' : ''}`} onClick={browse}>
        <SearchIcon size={22} />
        <span>Search</span>
      </button>
      <button
        className={`mnav__tab ${section === 'song' ? 'on' : ''}`}
        onClick={() => navigate({ type: 'library' }, 'song')}
      >
        <LibraryIcon size={22} />
        <span>Library</span>
      </button>
      <button
        className={`mnav__tab ${section === 'friends' ? 'on' : ''}`}
        onClick={() => navigate({ type: 'friends' }, 'friends')}
      >
        <Users size={22} />
        <span>Friends</span>
      </button>
    </nav>
  )
}

/* -------------------------------------------------------- shared tracks */

// Handles a "Play on Synapz" link — from a Discord profile button, a shared
// URL, or a synapz://play deep link. Plays straight away rather than asking:
// the person clicked a play button, so a confirmation step would be friction.
// Renders nothing; it is behaviour, not UI.
function TrackLinkHandler() {
  const { playRadio } = usePlayer()
  const playRef = useRef(playRadio)
  playRef.current = playRadio

  useEffect(
    () =>
      watchTrackLinks((ref) => {
        void resolveTrackRef(ref).then((t) => {
          if (t) playRef.current(t)
          clearTrackRefFromUrl()
        })
      }),
    [],
  )
  return null
}

/* ---------------------------------------------------------- listen along */

// Start/stop hosting, from the player bar. While a session is live this is the
// visible handle on it — the room bar below carries the detail.
function ListenAlongButton() {
  const { room, startHosting, leave, busy } = useListen()
  const { user, openAuth } = useAuth()

  const click = () => {
    if (room) return void leave()
    if (!user) return openAuth('login')
    void startHosting()
  }

  return (
    <button
      className={`listenbtn ${room ? 'on' : ''}`}
      onClick={click}
      disabled={busy}
      title={room ? undefined : 'Invite friends to hear this with you'}
    >
      <Radio size={18} />
      <span>{room ? 'Leave Listen Along' : 'Listen Along'}</span>
    </button>
  )
}

// The live-session strip above the player: who's here, the invite link, and the
// way out. Hosts get a copyable link; guests get told whose session they're in.
function ListenBar() {
  const { room, members, shareUrl, leave, hostState } = useListen()
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const t = window.setTimeout(() => setCopied(false), 1600)
    return () => window.clearTimeout(t)
  }, [copied])

  if (!room) return null
  const listeners = members.filter((m) => !m.isHost).length

  const copy = async () => {
    if (!shareUrl) return
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopied(true)
    } catch {
      /* clipboard blocked — the link is still visible in the bar */
    }
  }

  return (
    <div className="listenbar">
      <span className="listenbar__dot" aria-hidden />
      <span className="listenbar__label">
        {room.isHost ? (
          <>
            Listen Along is live ·{' '}
            <b>
              {listeners} {listeners === 1 ? 'listener' : 'listeners'}
            </b>
          </>
        ) : hostState?.isPlaying && !hostState.track ? (
          <>
            <b>{room.hostName}</b> is playing something that can’t be shared
          </>
        ) : (
          <>
            Listening along with <b>{room.hostName}</b>
          </>
        )}
      </span>

      {room.isHost && shareUrl && (
        <button className="listenbar__link" onClick={copy} title={shareUrl}>
          <Link2 size={14} />
          {copied ? 'Link copied' : 'Copy invite link'}
        </button>
      )}

      <RoomPanelButton />

      <button className="listenbar__leave" onClick={() => void leave()}>
        {room.isHost ? 'End session' : 'Leave'}
      </button>
    </div>
  )
}

// The invite popup. On the desktop app it's a join prompt; on the web it's the
// download hand-off, which is the only thing the web build can offer — playback
// sync lives in the desktop player.
function ListenInvite() {
  const [code, setCode] = useState<string | null>(null)
  // Kept with its code: a second invite can arrive while the first is still open.
  const [found, setFound] = useState<{ code: string; preview: RoomPreview | null } | null>(null)
  const { user, openAuth } = useAuth()
  const { join, busy } = useListen()

  useEffect(() => watchInvites(setCode), [])

  useEffect(() => {
    if (!code) return
    let live = true
    peekRoom(code).then((preview) => live && setFound({ code, preview }))
    return () => {
      live = false
    }
  }, [code])

  const dismiss = () => {
    setCode(null)
    setFound(null)
    clearInviteFromUrl()
  }

  if (!code) return null

  const desktop = isDesktopApp()
  const checked = found?.code === code
  const preview = checked ? found.preview : null
  const gone = checked && !preview

  // Joining succeeds -> the room bar takes over, so the popup has no more to say.
  const joinRoom = async () => {
    if (await join(code)) dismiss()
  }

  return (
    <div className="authmodal" onClick={dismiss}>
      <div className="authmodal__card listeninvite" onClick={(e) => e.stopPropagation()}>
        <button className="modal__close" onClick={dismiss} aria-label="Close">
          <X size={18} />
        </button>

        <div className="listeninvite__head">
          <span className="listeninvite__badge">
            <Radio size={20} />
          </span>
          <h1>{gone ? 'Session not found' : 'Listen Along'}</h1>
          {gone ? (
            <p>That session has ended, or the link is no longer valid.</p>
          ) : preview ? (
            <p>
              <b>{preview.hostName}</b> is listening
              {preview.track ? (
                <>
                  {' '}
                  to <b>{songName(preview.track).title}</b>
                </>
              ) : null}
              . Join and you'll hear it together, in sync.
            </p>
          ) : (
            <p>Looking up the session…</p>
          )}
        </div>

        {!gone && preview && (
          <div className="listeninvite__actions">
            {desktop ? (
              user ? (
                <button className="btn-solid" disabled={busy} onClick={() => void joinRoom()}>
                  {busy ? 'Joining…' : 'Join session'}
                </button>
              ) : (
                <button className="btn-solid" onClick={() => openAuth('login')}>
                  Sign in to join
                </button>
              )
            ) : (
              <>
                {/* Already have the app? This launches it straight into the room. */}
                <button className="btn-solid" onClick={() => openInDesktopApp(code)}>
                  Open in Synapz Music
                </button>
                <a className="btn-ghost" href={downloadUrl()} target="_blank" rel="noreferrer">
                  <Download size={15} /> Download the app
                </a>
                <p className="listeninvite__note">
                  Listen Along runs in the app. Install it, sign in, and this link will
                  drop you straight into {preview.hostName}'s session.
                </p>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

/* --------------------------------------------------------------- updates */

// Desktop only. The update installs on quit regardless, so this is an offer to
// skip the wait rather than a demand — it stays quiet until a version is
// actually downloaded and ready, and can be dismissed.
function UpdateNotice() {
  const [status, setStatus] = useState<UpdateStatus>({ state: 'idle' })
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => watchUpdates(setStatus), [])
  useEffect(() => setDismissed(false), [status.version])

  if (status.state !== 'ready' || dismissed) return null
  return (
    <div className="toast toast--update">
      <span>Version {status.version} is ready — it installs when you close Synapz.</span>
      <button className="toast__cta" onClick={restartToUpdate}>
        Restart now
      </button>
      <button className="toast__x" onClick={() => setDismissed(true)} aria-label="Dismiss">
        <X size={15} />
      </button>
    </div>
  )
}

/* ------------------------------------------------------------------ shell */

function Shell() {
  const { currentTrack, error } = usePlayer()
  const { error: listenError, clearError } = useListen()
  const { fullscreen, panelOpen, setPanelOpen } = useUI()
  const { view } = useNav()
  const hasPanel = !!currentTrack && view.type !== 'home'

  // Unlike the player's errors, this one stays set until it is cleared.
  useEffect(() => {
    if (!listenError) return
    const id = setTimeout(clearError, 4500)
    return () => clearTimeout(id)
  }, [listenError, clearError])

  return (
    <div className="wallpaper">
      <SongLight />
      <VibeBackground />
      <div className="window">
        <div className={`app-grid ${hasPanel ? 'has-panel' : ''}`}>
          <CenterColumn />
          <Sidebar />
          {hasPanel && <SidePanel />}
          <Player />
        </div>
        <MobileMiniPlayer />
        <MobileNav />
        {panelOpen && !fullscreen && <SidePanel onClose={() => setPanelOpen(false)} />}
        <NowPlaying />
        <ListenInvite />
        {/* After the invite, whose "Sign in to join" opens it on top. */}
        <AuthModal />
        <TrackLinkHandler />
        <RoomPanel />
        <ReactionOverlay />
        <Scrobbler />
        <ActivityBeacon />
        <DesktopPrefsSync />
      </div>
      {(listenError || error) && (
        <div className="toast" role="alert">
          {listenError || error}
        </div>
      )}
      <UpdateNotice />
    </div>
  )
}

function Gate() {
  const { loading } = useAuth()
  if (loading) {
    return (
      <div className="wallpaper splash">
        <div className="spinner" />
      </div>
    )
  }
  // No login wall — anyone can listen immediately. Signing in is optional and
  // happens through the AuthModal popup (rendered inside the window by Shell).
  return (
    <VibeProvider>
      <PlayerProvider>
        {/* Inside PlayerProvider: as guest it drives the player, as host it reads it. */}
        <ListenProvider>
          <PlaylistsProvider>
            <NavProvider>
              <UIProvider>
                <Shell />
              </UIProvider>
            </NavProvider>
          </PlaylistsProvider>
        </ListenProvider>
      </PlayerProvider>
    </VibeProvider>
  )
}

// Cinematic intro on load: the brand mark draws itself, "Synapz" rises
// letter by letter, an underline sweeps in, then the veil lifts to reveal the
// app. Click anywhere to skip. Respects prefers-reduced-motion.
function SynapzIntro() {
  const [leaving, setLeaving] = useState(false)
  const [done, setDone] = useState(false)

  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const hold = reduce ? 500 : 2600
    const t1 = setTimeout(() => setLeaving(true), hold)
    const t2 = setTimeout(() => setDone(true), hold + 850)
    return () => {
      clearTimeout(t1)
      clearTimeout(t2)
    }
  }, [])

  if (done) return null

  const skip = () => {
    setLeaving(true)
    setTimeout(() => setDone(true), 850)
  }

  return (
    <div className={`intro ${leaving ? 'intro--leave' : ''}`} onClick={skip} role="presentation">
      <div className="intro__stage">
        <svg className="intro__mark" viewBox="0 0 64 64" width="76" height="76" aria-hidden>
          <defs>
            <linearGradient id="intro-g" x1="8" y1="6" x2="56" y2="60" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#ff3b4e" />
              <stop offset="1" stopColor="#b00d22" />
            </linearGradient>
          </defs>
          <circle className="intro__ring" cx="32" cy="32" r="30" />
          <path
            className="intro__wave"
            d="M14 41 L24 26 L33 35 L42 24 L50 31"
            fill="none"
            stroke="url(#intro-g)"
            strokeWidth="3.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <g className="intro__dots" fill="#ff5066">
            <circle cx="14" cy="41" r="3.4" />
            <circle cx="24" cy="26" r="3.9" />
            <circle cx="33" cy="35" r="3.3" />
            <circle cx="42" cy="24" r="3.9" />
            <circle cx="50" cy="31" r="3.4" />
          </g>
        </svg>

        <div className="intro__word" aria-label="Synapz">
          {'Synapz'.split('').map((c, i) => (
            <span key={i} style={{ animationDelay: `${0.6 + i * 0.06}s` }}>
              {c}
            </span>
          ))}
        </div>
        <div className="intro__sub">MUSIC</div>
        <div className="intro__line" />
      </div>
    </div>
  )
}

export default function App() {
  useEffect(() => {
    warmup()
    try {
      applyAccent(localStorage.getItem('synapz:accent') || 'crimson')
    } catch {
      /* noop */
    }
  }, [])
  return (
    <AuthProvider>
      <SynapzIntro />
      <Gate />
    </AuthProvider>
  )
}
