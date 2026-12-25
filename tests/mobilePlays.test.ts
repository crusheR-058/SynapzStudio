import test from 'node:test'
import assert from 'node:assert/strict'
import { readPlays, songsOf } from '../mobile/src/lib/plays'
import { song } from './fakeSupabase'

test('the phone keeps the songs an older version saved without their times', () => {
  const saved = JSON.stringify([song('a'), { track: song('b'), at: 5 }, { track: null }, 'junk', null])
  assert.deepEqual(
    readPlays(saved).map((p) => [p.track.id, p.at]),
    [
      [song('a').id, 0],
      [song('b').id, 5],
    ],
  )
  assert.deepEqual(readPlays(null), [])
  assert.deepEqual(readPlays('{}'), [])
})

test('"Played recently" has each song once, the latest first', () => {
  const plays = ['c', 'a', 'c', 'b', 'a'].map((id, i) => ({ track: song(id), at: 10 - i }))
  const ids = (most: number) => songsOf(plays, most).map((t) => t.id)
  assert.deepEqual(ids(9), ['c', 'a', 'b'].map((id) => song(id).id))
  assert.equal(ids(2).length, 2)
})
