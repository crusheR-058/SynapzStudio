// Design tokens, the same as the web app's (src/styles/theme.css): if they change
// there, change them here too.
//
// The app takes its colours from the picture of the song on show: a deep hue for
// surfaces (room) and a bright one for accents (light). lib/songLight.tsx finds
// them; screens read the result with useColor(). Always dark.

/** OKLCH as React Native writes a colour. What a screen can't show is clipped. */
export function oklch(L: number, C: number, hue: number, alpha = 1): string {
  const a = C * Math.cos((hue * Math.PI) / 180)
  const b = C * Math.sin((hue * Math.PI) / 180)
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  const linear = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055))
  const hex = [...linear, alpha].map((v) =>
    Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0'),
  )
  return `#${hex.slice(0, alpha === 1 ? 3 : 4).join('')}`
}

export const colorsFor = (room: number, light: number) => ({
  /** Behind everything. */
  ground: oklch(0.235, 0.052, room),
  /** Solid and lifted off it: the tab bar, the mini player, menus. */
  window: oklch(0.305, 0.06, room),
  panel: oklch(0.8, 0.05, room, 0.09),
  panelStrong: oklch(0.8, 0.05, room, 0.16),
  panelHover: oklch(0.8, 0.05, room, 0.22),
  hairline: oklch(0.8, 0.05, room, 0.16),

  text: oklch(0.97, 0.012, light),
  dim: oklch(0.78, 0.035, light),

  /** Play buttons, the current song, progress; accentFg is what stands on it. */
  accent: oklch(0.84, 0.125, light),
  accentFg: oklch(0.2, 0.04, room),
  accentWash: oklch(0.84, 0.125, light, 0.16),

  /** Behind words that stand on a picture. */
  shade: oklch(0.15, 0.045, room),
  /** The recap's own background, from its top to its foot. */
  dusk: oklch(0.64, 0.14, light),
  night: oklch(0.36, 0.12, room),
})

export type Colors = ReturnType<typeof colorsFor>

export const radius = {
  sm: 6,
  md: 10,
  lg: 12,
  xl: 18,
  pill: 999,
} as const

export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const

/**
 * Anek, the web app's typeface, in the four cuts used here (assets/fonts). The
 * Devanagari family, because it also has the Latin letters: Hindi titles and lyrics
 * match. "Title" is the narrow, heavy cut that song names are set in.
 */
export const font = {
  regular: 'Anek-Regular',
  semibold: 'Anek-SemiBold',
  bold: 'Anek-Bold',
  title: 'Anek-Title',
} as const

export const typo = {
  display: { fontFamily: font.title, fontSize: 40, lineHeight: 48 },
  title: { fontFamily: font.title, fontSize: 34, lineHeight: 41 },
  tile: { fontFamily: font.title, fontSize: 27, lineHeight: 33 },
  tileSmall: { fontFamily: font.title, fontSize: 21, lineHeight: 26 },
  section: { fontFamily: font.bold, fontSize: 20, lineHeight: 26 },
  card: { fontFamily: font.title, fontSize: 18, lineHeight: 23 },
  body: { fontFamily: font.regular, fontSize: 16, lineHeight: 22 },
  bodyMed: { fontFamily: font.semibold, fontSize: 16, lineHeight: 21 },
  label: { fontFamily: font.semibold, fontSize: 15, lineHeight: 20 },
  caption: { fontFamily: font.regular, fontSize: 14, lineHeight: 18 },
} as const

/** Height of the mini player; screens pad their scroll content by this. */
export const MINI_PLAYER_HEIGHT = 74
export const TAB_BAR_HEIGHT = 58
/** The buttons above the picture in Now Playing. VideoHost lays an ad over the picture. */
export const PLAYER_BAR_HEIGHT = 56
/** The shape of a film: how much wider than high the player's three scenes are. */
export const WIDE = 2.39
