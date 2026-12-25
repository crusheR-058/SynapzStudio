// The recap's shareable card. Its numbers come from core/recap.ts, shared with the phone.

import type { Recap } from '../../core/recap'
import { webOrigin } from './listen'
import { songName } from './songname'

export * from '../../core/recap'

const CARD_W = 1080
const CARD_H = 1350

function ellipsize(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (ctx.measureText(text).width <= maxW) return text
  let s = text
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxW) s = s.slice(0, -1)
  return `${s.trimEnd()}…`
}

/**
 * Draw the recap as a 4:5 image. Text only, on purpose: album art comes from
 * YouTube and Audius CDNs that don't send CORS headers, and a single such image
 * taints the canvas so toBlob() throws — the card would fail for exactly the
 * users with the most to show.
 */
export function drawRecapCard(recap: Recap, title: string, name: string): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = CARD_W
  c.height = CARD_H
  const ctx = c.getContext('2d')!
  const theme = getComputedStyle(document.documentElement)
  const accent = theme.getPropertyValue('--primary').trim() || '#ffba6b'
  const font = (w: number, px: number) =>
    `${w} ${px}px 'Anek Latin', 'Anek Devanagari', system-ui, sans-serif`

  ctx.fillStyle = theme.getPropertyValue('--window').trim() || '#2f120f'
  ctx.fillRect(0, 0, CARD_W, CARD_H)
  const glow = ctx.createRadialGradient(CARD_W * 0.85, 60, 0, CARD_W * 0.85, 60, 900)
  glow.addColorStop(0, accent)
  glow.addColorStop(1, 'transparent')
  ctx.globalAlpha = 0.5
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, CARD_W, CARD_H)
  ctx.globalAlpha = 1

  const PAD = 84
  const W = CARD_W - PAD * 2
  ctx.textBaseline = 'alphabetic'

  ctx.fillStyle = accent
  ctx.font = font(800, 30)
  ctx.fillText('SYNAPZ MUSIC  ·  RECAP', PAD, 130)
  ctx.fillStyle = '#fff'
  ctx.font = font(900, 92)
  ctx.fillText(ellipsize(ctx, title, W), PAD, 236)
  ctx.fillStyle = '#a0a0a8'
  ctx.font = font(600, 34)
  ctx.fillText(ellipsize(ctx, name ? `${name}'s listening` : 'My listening', W), PAD, 292)

  // Headline numbers.
  const stats: [string, string][] = [
    [recap.minutes.toLocaleString(), 'minutes (about)'],
    [recap.plays.toLocaleString(), 'songs played'],
    [String(recap.longestStreak), 'day streak'],
  ]
  stats.forEach(([value, label], i) => {
    const x = PAD + (W / 3) * i
    ctx.fillStyle = '#fff'
    ctx.font = font(900, 68)
    ctx.fillText(value, x, 430)
    ctx.fillStyle = '#a0a0a8'
    ctx.font = font(600, 26)
    ctx.fillText(label, x, 472)
  })

  const list = (heading: string, rows: string[], x: number, y: number, w: number) => {
    ctx.fillStyle = accent
    ctx.font = font(800, 28)
    ctx.fillText(heading, x, y)
    rows.forEach((row, i) => {
      const ry = y + 62 + i * 66
      ctx.fillStyle = '#6b6b74'
      ctx.font = font(800, 34)
      ctx.fillText(String(i + 1), x, ry)
      ctx.fillStyle = '#fff'
      ctx.font = font(700, 34)
      ctx.fillText(ellipsize(ctx, row, w - 56), x + 56, ry)
    })
  }
  const colW = W / 2 - 24
  list('TOP ARTISTS', recap.topArtists.slice(0, 5).map((a) => a.artist), PAD, 600, colW)
  list('TOP SONGS', recap.topTracks.slice(0, 5).map((t) => songName(t.track).title), PAD + W / 2 + 24, 600, colW)

  // Persona strip.
  const py = 1040
  ctx.fillStyle = 'rgba(255,255,255,0.06)'
  ctx.beginPath()
  ctx.roundRect(PAD, py, W, 200, 28)
  ctx.fill()
  ctx.fillStyle = '#a0a0a8'
  ctx.font = font(700, 26)
  ctx.fillText('YOUR LISTENING STYLE', PAD + 40, py + 62)
  ctx.fillStyle = '#fff'
  ctx.font = font(900, 58)
  ctx.fillText(recap.persona.title, PAD + 40, py + 132)
  ctx.fillStyle = '#a0a0a8'
  ctx.font = font(500, 26)
  ctx.fillText(ellipsize(ctx, recap.persona.blurb, W - 80), PAD + 40, py + 172)

  ctx.fillStyle = '#6b6b74'
  ctx.font = font(600, 24)
  ctx.fillText(webOrigin().replace(/^https?:\/\//, ''), PAD, CARD_H - 56)
  return c
}

export function canvasToBlob(c: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => c.toBlob(resolve, 'image/png'))
}
