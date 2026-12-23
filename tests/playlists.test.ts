import test from 'node:test'
import assert from 'node:assert/strict'
import { createPlaylists, type PlaylistsState } from '../core/playlists'
import { isUuid } from '../core/id'
import { fakeSupabase, OFFLINE, song, type Query } from './fakeSupabase'

type Row = { id: string; user_id: string; name: string; tracks: string[]; is_public?: boolean }

function setup(rows: Row[] = []) {
  const net = { uid: null as string | null, online: true, rows }
  fakeSupabase(
    () => net.uid,
    ({ table, calls }: Query) => {
      if (!net.online) return OFFLINE
      const mine = () => net.rows.filter((r) => r.user_id === net.uid)
      if (table === 'add_playlist_tracks') {
        const { p_id, p_tracks } = calls.rpc[0] as { p_id: string; p_tracks: { id: string }[] }
        const row = net.rows.find((r) => r.id === p_id)
        if (!row) return { error: { code: '42501' }, status: 403 }
        row.tracks.push(...p_tracks.map((t) => t.id.slice(5)))
      } else if (table === 'playlist_tracks') {
        return {
          data: mine().flatMap((r) => r.tracks.map((id) => ({ playlist_id: r.id, track: song(id) }))),
        }
      } else if (calls.upsert) {
        net.rows.unshift({ ...(calls.upsert[0] as Row), tracks: [] })
      } else if (calls.update) {
        Object.assign(net.rows.find((r) => r.id === calls.eq[1]) ?? mine()[0], calls.update[0])
      } else {
        return { data: mine().map((r) => ({ ...r, updated_at: '2026-01-01' })) }
      }
      return {}
    },
  )
  let saved!: PlaylistsState
  const store = createPlaylists((s) => (saved = JSON.parse(JSON.stringify(s))))
  const show = () => store.get().map((p) => `${p.name}:${p.tracks.map((t) => t.id.slice(5)).join('')}`)
  const signIn = async (id: string | null) => {
    net.uid = id
    store.setUser(id)
    return store.sync()
  }
  return { net, store, show, signIn, saved: () => saved }
}

const U1 = '10000000-0000-4000-8000-000000000001'

test('playlists made signed out join an account that already has some', async () => {
  const s = setup([{ id: U1, user_id: 'A', name: 'Old', tracks: ['x'] }])
  const id = s.store.create('Mine', [song('a'), song('b')])
  assert.ok(isUuid(id))
  await s.signIn('A')
  assert.deepEqual(s.show(), ['Mine:ab', 'Old:x'])
  assert.equal(s.net.rows.length, 2)
})

test('a first run that starts with nothing saved keeps playlists made before sign-in', async () => {
  const s = setup()
  s.store.hydrate(null, null)
  s.store.create('Mine', [song('a')])
  await s.signIn('A')
  assert.deepEqual(s.show(), ['Mine:a'])
  assert.equal(s.net.rows.length, 1)
})

test('offline edits survive a restart and are sent once', async () => {
  const s = setup()
  await s.signIn('A')
  s.net.online = false
  const id = s.store.create('Trip', [song('a')])
  s.store.addTracks(id, [song('a'), song('b')])
  assert.equal(await s.store.sync(), false)

  const next = createPlaylists(() => {})
  next.hydrate(s.saved().lists, s.saved())
  next.setUser('A')
  assert.equal(await next.sync(), false)
  assert.equal(next.get()[0].tracks.length, 2)
  s.net.online = true
  assert.equal(await next.sync(), true)
  assert.deepEqual(s.net.rows.map((r) => r.tracks), [['a', 'b']])
  assert.equal(next.unsynced(), 0)
})

test('an edit made while the cloud copy is loading is not undone by it', async () => {
  const s = setup([{ id: U1, user_id: 'A', name: 'Old', tracks: ['x'] }])
  s.net.uid = 'A'
  s.store.setUser('A')
  const loading = s.store.sync()
  s.store.create('New')
  await loading
  await s.store.sync()
  assert.deepEqual(s.show(), ['New:', 'Old:x'])
})

test('a write the server refuses is dropped and the real state shown', async () => {
  const s = setup([{ id: U1, user_id: 'A', name: 'Old', tracks: ['x'] }])
  await s.signIn('A')
  s.net.rows = [] // deleted on another device
  s.store.addTracks(U1, [song('y')])
  await s.store.sync()
  assert.deepEqual(s.show(), [])
  assert.equal(s.store.unsynced(), 0)
})

test('a list saved by an older version is not uploaded into someone else\'s account', async () => {
  const s = setup()
  s.store.hydrate(
    [
      { id: U1, name: 'From an account', tracks: [song('a')] },
      { id: 'pl_1', name: 'Made as a guest', tracks: [song('b')] },
    ],
    null,
  )
  await s.signIn('B')
  assert.deepEqual(s.show(), ['Made as a guest:b'])
})
