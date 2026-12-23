import test from 'node:test'
import assert from 'node:assert/strict'
import { buildMixes, catalogBy } from '../src/lib/mixes'
import { BOLLYWOOD_TRACKS } from '../src/lib/bollywood'
import { HOLLYWOOD_TRACKS } from '../src/lib/hollywood'
import type { Track } from '../src/lib/types'
import { song } from './fakeSupabase'

const at = (day: number, hour: number) => new Date(2026, 4, day, hour).getTime()
const play = (track: Track, day: number, hour = 12) => ({ track, at: at(day, hour) })
const by = (artist: string, n: number) =>
  HOLLYWOOD_TRACKS.filter((t) => t.artist === artist).slice(0, n)
const ids = (list: Track[]) => list.map((t) => t.id)

const history = [...by('Adele', 8), ...by('Drake', 8)].flatMap((t, i) => [
  play(t, 1 + (i % 5)),
  play(t, 6 + (i % 5)),
])
const liked = BOLLYWOOD_TRACKS.slice(0, 60)

test('mixes stay the same all day and change at local midnight', () => {
  const morning = buildMixes(history, liked, new Date(2026, 4, 20, 0, 5))
  assert.deepEqual(
    morning.map((m) => m.id),
    ['daily-1', 'on-repeat', 'rediscover', 'discover'],
  )
  // Plays from the mixes, and a new song that is then liked.
  const mine = song('new')
  const later = [
    ...[...morning.flatMap((m) => m.tracks.slice(0, 3)), mine, mine].map((t) => play(t, 20, 9)),
    ...history,
  ]
  assert.deepEqual(buildMixes(later, [mine, ...liked], new Date(2026, 4, 20, 23, 55)), morning)

  const next = buildMixes(later, [mine, ...liked], new Date(2026, 4, 21, 0, 5))
  for (const id of ['daily-1', 'rediscover', 'discover'])
    assert.notDeepEqual(
      ids(next.find((m) => m.id === id)!.tracks),
      ids(morning.find((m) => m.id === id)!.tracks),
      id,
    )
})

test('artists are compared by whole names', () => {
  assert.equal(catalogBy('Alessia Cara').length, 0)
  assert.equal(catalogBy('Nick Drake').length, 0)
  assert.ok(catalogBy('Sia').every((t) => t.artist === 'Sia'))
  assert.ok(catalogBy('Sia').length > 20)
  assert.ok(catalogBy('EminemVEVO').length > 20)
  assert.ok(catalogBy('Queen, David Bowie').length > 20)
})

test('live stations stay out of the mixes', () => {
  const station = { ...song('x'), id: 'radio:groovesalad', source: 'audius' as const }
  const events = [1, 2, 3, 4].map((d) => play(station, d))
  for (const m of buildMixes([...events, ...history], [station, ...liked], new Date(2026, 4, 28)))
    assert.ok(!ids(m.tracks).includes(station.id), m.id)
})
