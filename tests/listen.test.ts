import test, { afterEach, beforeEach, mock } from 'node:test'
import assert from 'node:assert/strict'
import { hostRoom, joinRoom, parseChat, parseReaction, parseTick } from '../core/listen'
import { fakeSupabase, OFFLINE, song, type Query, type Reply } from './fakeSupabase'

const HOST = 'host-id'

beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1e12 }))
afterEach(() => mock.timers.reset())

function fakeChannel() {
  const on: Record<string, (m: { payload: unknown }) => void> = {}
  const channel = {
    sent: [] as { event: string; payload: Record<string, unknown> }[],
    presence: {} as Record<string, unknown[]>,
    on: (_: string, { event }: { event: string }, cb: (m: { payload: unknown }) => void) => {
      on[event] = cb
      return channel
    },
    status: (_: string) => {},
    subscribe: (cb: (s: string) => void) => {
      channel.status = cb
      cb('SUBSCRIBED')
    },
    track: async () => 'ok',
    presenceState: () => channel.presence,
    send: async (m: { event: string; payload: Record<string, unknown> }) => {
      channel.sent.push(m)
      return 'ok'
    },
    emit: (event: string, payload: unknown = {}) => on[event]({ payload }),
  }
  return channel
}

/** Join a room as a guest whose player just remembers what it was told. */
async function guest(snapshot: { track?: unknown; is_playing?: boolean; position_sec?: number }) {
  const channel = fakeChannel()
  const row = { host_id: HOST, host_name: 'Al', is_playing: true, position_sec: 0, ...snapshot }
  const room = { reply: { data: row } as Reply }
  fakeSupabase(() => 'me', () => room.reply, {
    channel: () => channel,
    removeChannel: async () => 'ok',
    realtime: { setAuth: async () => {} },
  })
  const p = { id: null as string | null, pos: 0, playing: false, loads: 0, seeks: [] as number[] }
  const session = await joinRoom(' ABCD2345 ', 'Me', {
    playTrack: (t) => void Object.assign(p, { id: t.id, pos: 0, playing: true, loads: p.loads + 1 }),
    seek: (s) => void (p.seeks.push(s), (p.pos = s)),
    setPlaying: (on) => void (p.playing = on),
    getPosition: () => p.pos,
    getTrackId: () => p.id,
    isPlaying: () => p.playing,
  })
  const tick = (id: string | null, positionSec: number, isPlaying = true) =>
    channel.emit('tick', { track: id && song(id), positionSec, isPlaying })
  return { channel, p, session: session!, tick, room }
}

test('a tick is only believed when it is well formed', () => {
  assert.equal(parseTick({ track: { ...song('a'), title: {} }, positionSec: 1, isPlaying: true }), null)
  assert.equal(parseTick('x'), null)
  const t = parseTick({ track: null, positionSec: '0);alert(1);(0', isPlaying: 'yes', rate: 99 })
  assert.deepEqual(t, { track: null, positionSec: 0, isPlaying: false, rate: 4 })
})

test('what people send is shown under the name they joined with, or not at all', () => {
  const here = [{ userId: 'a', name: 'Asha', isHost: true }]
  const chat = (p: unknown) => {
    const m = parseChat(p, here)
    return m && [m.name, m.text]
  }
  assert.deepEqual(chat({ userId: 'a', name: 'Someone else', text: ' hi ' }), ['Asha', 'hi'])
  assert.deepEqual(chat({ userId: 'b', name: 'B'.repeat(50), text: 'x'.repeat(400) }), [
    'B'.repeat(40),
    'x'.repeat(300),
  ])
  for (const bad of [null, {}, { userId: 'a', text: '  ' }, { text: 'hi' }]) assert.equal(chat(bad), null)

  assert.deepEqual(parseReaction({ userId: 'a', emoji: '🔥' }, here), {
    userId: 'a',
    name: 'Asha',
    emoji: '🔥',
  })
  assert.equal(parseReaction({ userId: 'a', emoji: 'a word' }, here), null)
})

test('the stale join position is corrected by the first live tick', async () => {
  const { p, tick } = await guest({ track: song('a'), position_sec: 0 })
  assert.equal(p.id, 'song-a')
  mock.timers.tick(800)
  assert.deepEqual(p.seeks, [0])
  mock.timers.tick(100)
  tick('a', 100)
  assert.deepEqual(p.seeks, [0, 100])
})

test('a paused room makes no sound, and neither does a file only the host has', async () => {
  const { p, tick } = await guest({ track: song('a'), is_playing: false })
  tick('a', 10, false)
  assert.equal(p.loads, 0)
  tick('a', 10)
  mock.timers.tick(800)
  assert.equal(p.playing, true)
  tick(null, 5)
  assert.equal(p.playing, false)
})

test('a host parked at the end of a song does not restart it for the guest', async () => {
  const { p, tick } = await guest({ track: song('a') })
  mock.timers.tick(800)
  p.playing = false
  tick('a', 200)
  assert.equal(p.playing, false)
  assert.equal(p.loads, 1)
})

test('guests are told once when the host vanishes, not on a brief drop', async () => {
  const { channel, session, tick } = await guest({})
  let ended = 0
  session.onEnded(() => ended++)
  channel.presence = { [HOST]: [{}] }
  channel.emit('sync')
  channel.presence = { someone: [{ host: true }] }
  channel.emit('sync')
  mock.timers.tick(10_000)
  tick('a', 1)
  mock.timers.tick(15_000)
  assert.equal(ended, 0)
  channel.emit('sync')
  mock.timers.tick(20_000)
  channel.emit('ended')
  assert.equal(ended, 1)
})

test('a guest whose connection dropped learns that the room closed meanwhile', async () => {
  const { channel, session, room } = await guest({})
  const settle = () => new Promise((r) => setImmediate(r))
  let ended = 0
  session.onEnded(() => ended++)
  room.reply = OFFLINE
  channel.status('CHANNEL_ERROR')
  mock.timers.tick(20_000)
  await settle()
  assert.equal(ended, 0)
  room.reply = { data: null }
  mock.timers.tick(20_000)
  await settle()
  assert.equal(ended, 1)
})

test('the host sends a pause at once and heartbeats at most every 800 ms', async () => {
  const channel = fakeChannel()
  const writes: string[] = []
  fakeSupabase(
    () => HOST,
    ({ calls }: Query) => {
      writes.push(['insert', 'update', 'delete'].find((k) => calls[k])!)
      return {}
    },
    { channel: () => channel, removeChannel: async () => 'ok', realtime: { setAuth: async () => {} } },
  )
  const room = (await hostRoom('Al'))!
  const at = (isPlaying: boolean) => room.publish({ track: song('a'), positionSec: 1, isPlaying })
  at(true)
  mock.timers.tick(300)
  at(true)
  at(false)
  assert.deepEqual(channel.sent.map((m) => m.payload.isPlaying), [true, false])
  mock.timers.tick(990)
  at(false)
  assert.equal(channel.sent.length, 3)
  await room.close()
  assert.equal(channel.sent.at(-1)?.event, 'ended')
  assert.equal(writes.at(-1), 'delete')
})
