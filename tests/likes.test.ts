import test from 'node:test'
import assert from 'node:assert/strict'
import { createLikes, type LikesState } from '../core/likes'
import { fakeSupabase, OFFLINE, song, type Query } from './fakeSupabase'

/** An account server holding likes per user, with a switch for the network. */
function setup(cloud: Record<string, string[]> = {}) {
  const net = { uid: null as string | null, online: true }
  fakeSupabase(
    () => net.uid,
    ({ calls }: Query) => {
      if (!net.online) return OFFLINE
      const mine = (cloud[net.uid!] ??= [])
      if (calls.upsert) {
        const ids = (calls.upsert[0] as { track_id: string }[]).map((r) => r.track_id.slice(5))
        cloud[net.uid!] = [...ids.filter((id) => !mine.includes(id)), ...mine]
      } else if (calls.delete) {
        const gone = (calls.in[1] as string[]).map((id) => id.slice(5))
        cloud[net.uid!] = mine.filter((id) => !gone.includes(id))
      } else return { data: mine.map((id) => ({ track: song(id) })) }
      return {}
    },
  )
  let saved!: LikesState
  const likes = createLikes((s) => (saved = JSON.parse(JSON.stringify(s))))
  const ids = () => likes.get().map((t) => t.id.slice(5)).join('')
  const signIn = async (id: string | null) => {
    net.uid = id
    likes.setUser(id)
    await likes.sync()
  }
  return { cloud, net, likes, ids, signIn, saved: () => saved }
}

test('likes made signed out join the account, in order', async () => {
  const s = setup({ A: ['x'] })
  s.likes.add([song('b'), song('a')])
  await s.signIn('A')
  assert.equal(s.ids(), 'bax')
  assert.deepEqual(s.cloud.A, ['b', 'a', 'x'])
})

test('one account never receives another account\'s likes', async () => {
  const s = setup({ A: ['a'], B: ['b'] })
  await s.signIn('A')
  // The session died while the app was closed, so nobody signed out first.
  const next = createLikes(() => {})
  next.hydrate(s.saved().tracks, s.saved())
  s.net.uid = 'B'
  next.setUser('B')
  await next.sync()
  assert.deepEqual(next.get().map((t) => t.id), ['song-b'])
  assert.deepEqual(s.cloud.B, ['b'])
})

test('no session is not an empty account, and a certain sign-out clears', async () => {
  const s = setup({ A: ['a'] })
  await s.signIn('A')
  s.net.uid = null // expired: the server now answers "no rows"
  await s.likes.sync()
  assert.equal(s.ids(), 'a')

  const next = createLikes(() => {})
  next.hydrate(s.saved().tracks, s.saved())
  assert.equal(next.get().length, 1)
  next.setUser(null)
  assert.equal(next.get().length, 0)
})

test('a failed read keeps what is there; an edit made offline is sent later', async () => {
  const s = setup({ A: ['a', 'b'] })
  await s.signIn('A')
  s.net.online = false
  s.likes.toggle(song('c'))
  s.likes.toggle(song('a'))
  await s.likes.sync()
  assert.equal(s.ids(), 'cb')
  s.net.online = true
  await s.likes.sync()
  assert.equal(s.ids(), 'cb')
  assert.deepEqual(s.cloud.A, ['c', 'b'])
})

test('a song unliked on another device stays unliked', async () => {
  const s = setup({ A: ['a', 'b'] })
  await s.signIn('A')
  s.cloud.A = ['b']
  await s.likes.sync()
  assert.equal(s.ids(), 'b')
  assert.deepEqual(s.cloud.A, ['b'])
})

test('signing out clears the account\'s likes and keeps local files', async () => {
  const s = setup({ A: ['a'] })
  await s.signIn('A')
  s.likes.toggle({ ...song('f'), source: 'local', streamUrl: 'synapz-file://f' })
  await s.likes.sync()
  assert.deepEqual(s.cloud.A, ['a'])
  await s.signIn(null)
  assert.equal(s.ids(), 'f')
})
