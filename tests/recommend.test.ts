import test from 'node:test'
import assert from 'node:assert/strict'
import { recommendFor } from '../src/lib/recommend'
import { BOLLYWOOD_TRACKS } from '../src/lib/bollywood'
import { MOODS } from '../core/moods'
import { stationSongs, moodsOf } from '../src/lib/moods'

Object.assign(globalThis, { window: {}, fetch: async () => Promise.reject(new Error('offline')) })

test('a radio skips songs already heard, whichever upload they were', async () => {
  // No desktop helper and no network: what is left is the built-in catalog.
  const seed = BOLLYWOOD_TRACKS[0]
  const first = await recommendFor(seed, [])
  assert.ok(first.length > 5)
  const uploads = first.map((t, i) => ({ ...t, id: `other-upload-${i}`, title: `${t.title} (Lyrics)` }))
  const titles = new Set(first.map((t) => t.title))
  const more = await recommendFor(seed, uploads)
  assert.deepEqual(more.filter((t) => titles.has(t.title)), [])
})

test('a radio keeps to the mood and the catalogue of its song', async () => {
  const seed = BOLLYWOOD_TRACKS.find((t) => t.id === 'RemShT6JAHw')! // Tum Hi Aana
  const next = await recommendFor(seed, [])
  assert.deepEqual(next.filter((t) => !BOLLYWOOD_TRACKS.some((b) => b.id === t.id)), [])
  assert.ok(next.slice(0, 10).every((t) => moodsOf(t.id).includes('Sad')))
})

test('every mood on the phone has songs to open', () => {
  for (const mood of MOODS) assert.ok(stationSongs(mood).length > 5, mood)
})

test('every song picked for a mood is still in a catalogue, once', () => {
  for (const mood of ['Workout', 'Chill', 'Party', 'Romance', 'Sad', 'Happy', 'Drive', 'Throwback']) {
    const ids = stationSongs(mood).map((t) => t.id)
    assert.ok(ids.length >= 30, `${mood}: ${ids.length}`)
    assert.equal(new Set(ids).size, ids.length)
  }
  // The other stations are what the harvest found.
  assert.ok(stationSongs('Tamil').length > 20)
})
