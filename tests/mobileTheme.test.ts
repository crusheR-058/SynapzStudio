import test from 'node:test'
import assert from 'node:assert/strict'
import { colorsFor, oklch } from '../mobile/src/ui/theme'

test('writes OKLCH as the same colours a browser shows', () => {
  assert.equal(oklch(1, 0, 0), '#ffffff')
  assert.equal(oklch(0.628, 0.2577, 29.23), '#ff0000')
  assert.equal(oklch(0, 0, 0, 0.5), '#00000080')
})

/** WCAG contrast of two solid colours. */
function contrast(a: string, b: string) {
  const [x, y] = [a, b].map((hex) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl
  })
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

test('text can be read in the colours of any song', () => {
  for (let room = 0; room < 360; room += 15)
    for (let light = 0; light < 360; light += 15) {
      const c = colorsFor(room, light)
      for (const [on, under] of [[c.dim, c.ground], [c.dim, c.window], [c.accent, c.window], [c.accentFg, c.accent]])
        assert.ok(contrast(on, under) >= 4.5, `${on} on ${under} (${room}, ${light})`)
    }
})
