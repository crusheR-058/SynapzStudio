import test from 'node:test'
import assert from 'node:assert/strict'
import { countPlay, readTotals } from '../src/lib/playlog'
import { song } from './fakeSupabase'

test('new songs keep counting after the per-song list is full', () => {
  const s = readTotals(null)
  for (let i = 0; i < 400; i++) for (let n = 0; n < 2; n++) countPlay(s, song(`old${i}`))
  for (let i = 0; i < 50; i++) countPlay(s, song(`new${i}`))
  for (let n = 0; n < 5; n++) countPlay(s, song('new0'))
  assert.equal(s.totalPlays, 855)
  assert.equal(s.uniqueTracks, 450)
  assert.equal(s.plays['song-new0'], 6)
  assert.equal(Object.keys(s.tracks).length, 400)
  assert.deepEqual(Object.keys(s.plays).sort(), Object.keys(s.tracks).sort())
})

test('a favourite outlives the songs played after it', () => {
  const s = readTotals(null)
  for (let n = 0; n < 9; n++) countPlay(s, song('fav'))
  for (let i = 0; i < 900; i++) countPlay(s, song(`x${i}`))
  assert.equal(s.plays['song-fav'], 9)
})

test('totals saved by an older version are carried over, without broken tracks', () => {
  const s = readTotals({
    listenedSec: 60,
    plays: { 'song-a': 3, bad: 2 },
    daily: {},
    tracks: { 'song-a': song('a'), bad: { id: 'bad', title: {} } },
  })
  assert.equal(s.totalPlays, 5)
  assert.equal(s.uniqueTracks, 2)
  assert.deepEqual(Object.keys(s.tracks), ['song-a'])
})
