import test from 'node:test'
import assert from 'node:assert/strict'
import { recommendFor } from '../src/lib/recommend'
import { BOLLYWOOD_TRACKS } from '../src/lib/bollywood'

test('a radio skips songs already heard, whichever upload they were', async () => {
  // No desktop helper and no network: what is left is the built-in catalog.
  Object.assign(globalThis, { window: {}, fetch: async () => Promise.reject(new Error('offline')) })
  const seed = BOLLYWOOD_TRACKS[0]
  const first = await recommendFor(seed, [])
  assert.ok(first.length > 5)
  const uploads = first.map((t, i) => ({ ...t, id: `other-upload-${i}`, title: `${t.title} (Lyrics)` }))
  const titles = new Set(first.map((t) => t.title))
  const more = await recommendFor(seed, uploads)
  assert.deepEqual(more.filter((t) => titles.has(t.title)), [])
})
