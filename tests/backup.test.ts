import test from 'node:test'
import assert from 'node:assert/strict'
import { createLikes } from '../core/likes'
import { createPlaylists } from '../core/playlists'
import { importLibrary } from '../src/lib/backup'
import { song } from './fakeSupabase'

function library() {
  const likes = createLikes(() => {})
  const lists = createPlaylists(() => {})
  const load = (data: unknown) =>
    importLibrary(
      data,
      {
        playlists: lists.get(),
        likeAll: likes.add,
        createPlaylist: lists.create,
        addToPlaylist: lists.addTracks,
      },
      false,
    )
  const short = (ts: { id: string }[]) => ts.map((t) => t.id.slice(5)).join('')
  return {
    lists,
    load,
    liked: () => short(likes.get()),
    show: () => lists.get().map((p) => `${p.name}:${short(p.tracks)}`),
  }
}

const backup = {
  liked: [song('a'), song('b'), song('c')],
  playlists: [
    { name: 'Gym', tracks: [song('a')] },
    { name: 'Chill', tracks: [song('b'), song('c')] },
    { name: 'Chill', tracks: [song('d')] },
  ],
}

test('a backup restores in its own order, and importing it again changes nothing', () => {
  const l = library()
  assert.deepEqual(l.load(backup), { songs: 3, playlists: 3 })
  assert.equal(l.liked(), 'abc')
  assert.deepEqual(l.show(), ['Gym:a', 'Chill:bc', 'Chill:d'])
  assert.deepEqual(l.load(backup), { songs: 0, playlists: 0 })
  assert.deepEqual(l.show(), ['Gym:a', 'Chill:bc', 'Chill:d'])
})

test('a playlist with the same name only gets the songs it lacks', () => {
  const l = library()
  l.lists.create('Gym', [song('x'), song('a')])
  assert.deepEqual(l.load({ playlists: [{ name: ' Gym ', tracks: [song('a'), song('b')] }] }), {
    songs: 0,
    playlists: 1,
  })
  assert.deepEqual(l.show(), ['Gym:xab'])
})

test('damaged entries are skipped and repeated songs count once', () => {
  const l = library()
  const bad = { ...song('z'), title: { a: 1 } }
  const result = l.load({
    liked: [song('a'), bad, null, song('a'), { id: 'b' }],
    playlists: [null, 'x', { name: { a: 1 }, tracks: [] }, { name: 'No list' }, { name: 'Ok', tracks: [bad, song('a')] }],
  })
  assert.deepEqual(result, { songs: 1, playlists: 1 })
  assert.equal(l.liked(), 'a')
  assert.deepEqual(l.show(), ['Ok:a'])
})
