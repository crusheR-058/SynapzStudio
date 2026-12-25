import test from 'node:test'
import assert from 'node:assert/strict'
import { picksFor } from '../src/lib/picks'

const DAY = 86_400_000
const start = new Date(2026, 0, 1, 12).getTime()

test('Home shows three different songs, the same ones all day', () => {
  for (let d = 0; d < 730; d++) {
    const { pick, bollywood, hollywood } = picksFor(start + d * DAY)
    assert.equal(new Set([pick, bollywood, hollywood].map((p) => p.track.id)).size, 3)
  }
  assert.deepEqual(
    picksFor(new Date(2026, 4, 20, 0, 1).getTime()),
    picksFor(new Date(2026, 4, 20, 23, 59).getTime()),
  )
})

test('every song on the lists gets its day, and is still in the catalogue', () => {
  const days = Array.from({ length: 730 }, (_, d) => picksFor(start + d * DAY))
  const count = (pick: (p: (typeof days)[0]) => string) => new Set(days.map(pick)).size
  assert.equal(count((p) => p.bollywood.track.id), 23)
  assert.equal(count((p) => p.hollywood.track.id), 29)
  assert.equal(count((p) => p.pick.track.id), 23 + 29)
})
