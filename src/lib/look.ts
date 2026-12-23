// The pictures the app is built around, and the colours it takes from them.
//
// YouTube's cover images are adverts ("600 MILLION+ VIEWS"), but it also serves
// three plain frames of every video, from a quarter, a half and three quarters
// of the way in. Those are what the app shows. Reading their pixels gives the
// app its colours, and finds the black bars around a film so they can be cut off.

import { useEffect, useState } from 'react'

/** The frame at a quarter (1), half (2) or three quarters (3) of a YouTube song; '' for others. */
export function frameUrl(artwork: string | undefined, frame: number, size: 'maxres' | 'sd' | 'mq') {
  const id = artwork?.match(/ytimg\.com\/vi\/([\w-]{11})\//)?.[1]
  return id ? `https://i.ytimg.com/vi/${id}/${size}${frame}.jpg` : ''
}

/** Which frame belongs to this moment of the song. */
export const sceneAt = (progress: number, duration: number) =>
  progress < duration * 0.375 ? 1 : progress < duration * 0.625 ? 2 : 3

export interface Reading {
  /** Black bars, as the share of the picture that each side takes. */
  x: number
  y: number
  /** Nothing much on it: a black screen, or a line of text on one. */
  dull: boolean
  /** Hue of the shadows, for surfaces; and of the strongest colour, for accents. */
  room: number
  light: number
  /** How much colour there was to go by. */
  strength: number
}

const W = 160
const H = 90
const RAD = Math.PI / 180
const angle = (x: number, y: number) => (Math.atan2(y, x) / RAD + 360) % 360

const linear = Array.from({ length: 256 }, (_, i) =>
  i <= 10 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4,
)

/** sRGB to OKLCH: lightness, chroma, hue. */
function lch(r8: number, g8: number, b8: number): [number, number, number] {
  const [r, g, b] = [linear[r8], linear[g8], linear[b8]]
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(A, B), angle(A, B)]
}

/** Read a picture that has been drawn at 160 by 90 (RGBA). */
export function readPixels(px: Uint8ClampedArray): Reading {
  const lit = (x: number, y: number) => {
    const i = (y * W + x) * 4
    return Math.max(px[i], px[i + 1], px[i + 2]) > 26
  }
  // A bar can carry a small logo, so a line is picture only when 12% of it is lit.
  const row = (y: number) => {
    let n = 0
    for (let x = 30; x < 130; x++) n += +lit(x, y)
    return n > 12
  }
  const col = (x: number) => {
    let n = 0
    for (let y = 15; y < 75; y++) n += +lit(x, y)
    return n > 7
  }
  let t = 0
  while (t < 30 && !row(t) && !row(H - 1 - t)) t++
  let l = 0
  while (l < 50 && !col(l) && !col(W - 1 - l)) l++
  const dull = t === 30 || l === 50
  if (dull) t = l = 0

  const bins = new Array<number>(24).fill(0)
  let [dx, dy] = [0, 0]
  for (let y = t; y < H - t; y++)
    for (let x = l; x < W - l; x++) {
      const i = (y * W + x) * 4
      const [L, C, hue] = lch(px[i], px[i + 1], px[i + 2])
      const skin = hue > 28 && hue < 72 && C < 0.13
      bins[Math.floor(hue / 15) % 24] += C * C * (L > 0.3 && L < 0.9 ? 1 : 0.3) * (skin ? 0.12 : 1)
      if (L < 0.45) {
        dx += Math.cos(hue * RAD) * C
        dy += Math.sin(hue * RAD) * C
      }
    }
  const near = (i: number) => bins[i] + 0.5 * (bins[(i + 1) % 24] + bins[(i + 23) % 24])
  let top = 0
  for (let i = 1; i < 24; i++) if (near(i) > near(top)) top = i
  let [sx, sy] = [0, 0]
  for (const d of [-1, 0, 1]) {
    const i = (top + d + 24) % 24
    sx += Math.cos((i * 15 + 7.5) * RAD) * bins[i]
    sy += Math.sin((i * 15 + 7.5) * RAD) * bins[i]
  }
  return {
    x: l / W,
    y: t / H,
    dull,
    light: angle(sx, sy),
    room: angle(dx, dy),
    strength: near(top) / (W * H),
  }
}

/** Surfaces in dark yellow look like mud: lean on the brighter colour, or go to ember or moss. */
export function roomHue({ room, light }: Pick<Reading, 'room' | 'light'>): number {
  const mud = (h: number) => h > 40 && h < 112
  if (!mud(room)) return room
  if (!mud(light)) return light
  return light < 76 ? 30 : 138
}

/** Styles that put a frame's black bars outside its box. */
export function cropFor(readings: Pick<Reading, 'x' | 'y'>[]): Record<string, number> {
  // A sliver at the side is a dark scene, not an old film's pillar.
  const x = Math.max(0, ...readings.map((r) => (r.x > 0.1 ? r.x : 0)))
  const y = Math.max(0, ...readings.map((r) => r.y))
  return {
    '--zx': x ? 1.06 / (1 - 2 * x) : 1.06,
    '--zy': 1.01 / (1 - 2 * y),
    // Old films are framed for 4:3, with heads near the top.
    '--fy': x ? 0.12 : 0.5,
  }
}

let ctx: CanvasRenderingContext2D | null | undefined
const read = new Map<string, Reading>()

/** Read a loaded picture; null when the browser won't allow it. */
export function readImage(img: HTMLImageElement): Reading | null {
  const known = read.get(img.src)
  if (known) return known
  if (ctx === undefined) {
    const canvas = document.createElement('canvas')
    canvas.width = W
    canvas.height = H
    ctx = canvas.getContext('2d', { willReadFrequently: true })
  }
  if (!ctx) return null
  try {
    ctx.clearRect(0, 0, W, H)
    ctx.drawImage(img, 0, 0, W, H)
    const r = readPixels(ctx.getImageData(0, 0, W, H).data)
    read.set(img.src, r)
    return r
  } catch {
    return null // drawn from a server that doesn't share its pictures
  }
}

/** YouTube's 404 for a missing frame carries a grey 120x90 picture, which counts as loaded. */
export const isMissing = (img: HTMLImageElement) =>
  img.naturalWidth === 120 && img.src.includes('ytimg.com')

const load = (url: string) =>
  new Promise<Reading | null>((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(isMissing(img) ? null : readImage(img))
    img.onerror = () => resolve(null)
    img.src = url
  })

export interface Look {
  crop: Record<string, number>
  /** The frame to show for each scene, which is another one where its own is black; 0 for the cover. */
  frames: number[]
  /** Surface and accent hue for each frame; one entry for a song with a single cover. */
  hues: { room: number; light: number }[]
}

/** Colours and crop from whatever could be read. */
export function lookFrom(found: (Reading | null)[]): Look | null {
  const best = found.reduce<Reading | null>((a, b) => (b && (!a || b.strength > a.strength) ? b : a), null)
  if (!best) return null
  const usable = found.map((r, i) => (r && !r.dull ? i + 1 : 0))
  return {
    crop: cropFor(found.filter((r) => r && !r.dull) as Reading[]),
    frames: usable.map((n) => n || usable.find(Boolean) || 0),
    hues: found.map((r) => {
      // A frame without colour of its own takes the song's. Black and white has none at all.
      const from = r && r.strength > 0.0004 ? r : best
      return from.strength > 0.0004
        ? { room: roomHue(from), light: from.light }
        : { room: 30, light: 60 }
    }),
  }
}

const looks = new Map<string, Promise<Look | null>>()

/** The look of the song with this cover: undefined until it is known, null if it can't be read. */
export function useLook(artwork: string): Look | null | undefined {
  const [found, setFound] = useState<{ artwork: string; look: Look | null }>()
  useEffect(() => {
    let live = true
    let job = looks.get(artwork)
    if (!job) {
      const frames = [1, 2, 3].map((n) => frameUrl(artwork, n, 'mq')).filter(Boolean)
      job = Promise.all((frames.length ? frames : [artwork]).map(load)).then(lookFrom)
      looks.set(artwork, job)
      // Offline is not an answer worth keeping.
      void job.then((l) => l ?? looks.delete(artwork))
    }
    void job.then((look) => live && setFound({ artwork, look }))
    return () => {
      live = false
    }
  }, [artwork])
  return found?.artwork === artwork ? found.look : undefined
}
