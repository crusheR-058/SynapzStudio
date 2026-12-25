import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hear } from '../mobile/src/lib/youtube.ts'

// As YouTube's player reported them on 2026-12-26.
const after = (...states: string[]) => {
  const { started, waiting } = states.reduce(hear, { state: '', started: false, waiting: 'load' })
  return { started, waiting }
}

test('an ad before a song is told apart from the song', () => {
  const loads = { started: false, waiting: 'load' }
  const ad = { started: false, waiting: 'ad' }
  const plays = { started: true, waiting: null }
  // The first song of a session, without an ad and with one.
  assert.deepEqual(after('unstarted', 'buffering'), loads)
  assert.deepEqual(after('unstarted', 'buffering', 'playing'), plays)
  assert.deepEqual(after('unstarted', 'buffering', 'unstarted'), ad)
  // The next one: the song before it is paused to make way.
  const next = ['playing', 'paused', 'unstarted', 'buffering']
  assert.deepEqual(after(...next), loads)
  assert.deepEqual(after(...next, 'unstarted'), ad)
  assert.deepEqual(after(...next, 'unstarted', 'buffering'), loads)
  assert.deepEqual(after(...next, 'unstarted', 'buffering', 'playing'), plays)
  // Paused, at its end or waiting for data, a song is still a song.
  const song = ['unstarted', 'buffering', 'playing']
  assert.deepEqual(after(...song, 'paused'), plays)
  assert.deepEqual(after(...song, 'ended'), plays)
  assert.deepEqual(after(...song, 'buffering'), { started: true, waiting: 'load' })
})
