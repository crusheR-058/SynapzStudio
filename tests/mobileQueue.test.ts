import test from 'node:test'
import assert from 'node:assert/strict'
import { insertNext } from '../mobile/src/lib/queue'
import { song } from './fakeSupabase'

/** Queue letters, with the current one in capitals. */
function after(queue: string, index: number, pick: string) {
  const next = insertNext([...queue].map((c) => song(c)), index, song(pick))
  return next.queue
    .map((t) => t.id.slice(5))
    .map((c, i) => (i === next.index ? c.toUpperCase() : c))
    .join('')
}

test('play next goes right behind the current song', () => {
  assert.equal(after('abc', 0, 'x'), 'Axbc')
  assert.equal(after('abc', 2, 'x'), 'abCx')
})

test('play next moves a song that is already in the queue', () => {
  assert.equal(after('abcd', 1, 'd'), 'aBdc')
  // Taken out from above, so the current song moves up with it.
  assert.equal(after('abcd', 2, 'a'), 'bCad')
})
