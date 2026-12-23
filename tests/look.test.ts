import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cropFor, frameUrl, lookFrom, readPixels, roomHue, sceneAt } from '../src/lib/look'

type Rgb = [number, number, number]

/** A 160x90 picture, painted point by point. */
function picture(at: (x: number, y: number) => Rgb): Uint8ClampedArray {
  const px = new Uint8ClampedArray(160 * 90 * 4)
  for (let y = 0; y < 90; y++) for (let x = 0; x < 160; x++) px.set([...at(x, y), 255], (y * 160 + x) * 4)
  return px
}
const BLACK: Rgb = [0, 0, 0]
const near = (a: number, b: number, by = 15) => Math.abs(((a - b + 540) % 360) - 180) <= by

test('finds the frames of a YouTube song only', () => {
  const art = 'https://i.ytimg.com/vi/VAdGW7QDJiU/hqdefault.jpg'
  assert.equal(frameUrl(art, 2, 'mq'), 'https://i.ytimg.com/vi/VAdGW7QDJiU/mq2.jpg')
  assert.equal(frameUrl('https://audius.example/480x480.jpg', 2, 'mq'), '')
  assert.equal(frameUrl(undefined, 2, 'mq'), '')
  assert.deepEqual([0, 0.3, 0.5, 0.7].map((f) => sceneAt(f * 200, 200)), [1, 1, 2, 3])
})

test('measures the black bars, logo in them or not', () => {
  const film = readPixels(
    picture((x, y) => (y < 12 || y >= 78 ? (y > 80 && y < 86 && x > 70 && x < 78 ? [255, 255, 255] : BLACK) : [30, 60, 160])),
  )
  assert.ok(Math.abs(film.y - 12 / 90) < 0.02)
  assert.equal(film.x, 0)
  const old = readPixels(picture((x) => (x < 20 || x >= 140 ? BLACK : [120, 80, 60])))
  assert.ok(Math.abs(old.x - 20 / 160) < 0.01)
  assert.ok(cropFor([old])['--zx'] > 1.3)
  assert.equal(cropFor([old])['--fy'], 0.12)
})

test('reads the strongest colour and the colour of the shadows', () => {
  // Deep blue room, one bright orange light.
  const r = readPixels(picture((x, y) => (x > 60 && x < 90 && y < 50 ? [255, 140, 0] : [8, 20, 70])))
  assert.ok(near(r.light, 60), `light ${r.light}`)
  assert.ok(near(r.room, 268), `room ${r.room}`)
})

test('keeps surfaces out of the mud', () => {
  assert.equal(roomHue({ room: 260, light: 80 }), 260)
  assert.equal(roomHue({ room: 80, light: 20 }), 20)
  assert.equal(roomHue({ room: 80, light: 70 }), 30)
  assert.equal(roomHue({ room: 80, light: 100 }), 138)
})

test('a colourless frame borrows from the others, and black and white gets a quiet default', () => {
  const blue = readPixels(picture(() => [20, 40, 160]))
  const grey = readPixels(picture(() => [90, 90, 90]))
  const dark = readPixels(picture(() => BLACK))
  assert.ok(dark.dull)
  const look = lookFrom([grey, blue, null])!
  assert.equal(look.hues.length, 3)
  assert.deepEqual(look.hues[0], look.hues[1])
  assert.deepEqual(look.hues[2], look.hues[1])
  assert.deepEqual(lookFrom([grey])!.hues, [{ room: 30, light: 60 }])
  assert.equal(lookFrom([null, null, null]), null)
})
