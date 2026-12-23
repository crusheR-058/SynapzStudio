// Reading pictures in the browser. What the readings mean, and the colours that come
// out of them, is in core/, shared with the phone app.

import { useEffect, useState } from 'react'
import { H, W, lookOf, readPixels, type Look, type Reading } from '../../core/look'

export * from '../../core/look'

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

/** The look of the song with this cover: undefined until it is known, null if it can't be read. */
export function useLook(artwork: string): Look | null | undefined {
  const [found, setFound] = useState<{ artwork: string; look: Look | null }>()
  useEffect(() => {
    let live = true
    void lookOf(artwork, load).then((look) => live && setFound({ artwork, look }))
    return () => {
      live = false
    }
  }, [artwork])
  return found?.artwork === artwork ? found.look : undefined
}

/** Turn the page to these surface and accent hues. */
export function setHues(room: number, light: number) {
  const { style } = document.documentElement
  for (const [name, to] of [['--room-h', room], ['--light-h', light]] as const) {
    // The short way round, or a turn from red to pink would pass through green.
    const from = Number(style.getPropertyValue(name)) || to
    const turn = ((((to - from) % 360) + 540) % 360) - 180
    style.setProperty(name, String(from + turn))
  }
}
