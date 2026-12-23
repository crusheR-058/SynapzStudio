import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
import { pushPresence, setDiscordEnabled, setListenRoom } from '../src/lib/discord'
import { song } from './fakeSupabase'

test('sending the current song again keeps its place', () => {
  mock.timers.enable({ apis: ['Date'], now: 1e12 })
  const sent: { positionSec: number; playUrl?: string; listenUrl?: string }[] = []
  Object.assign(globalThis, {
    window: { synapz: { isDesktop: true, setPresence: (p: never) => sent.push(p), clearPresence() {} } },
  })

  pushPresence(song('a'), { isPlaying: true, positionSec: 5 })
  mock.timers.tick(180_000)
  setListenRoom('abcd2345')
  assert.equal(sent[1].positionSec, 185)
  assert.match(sent[1].listenUrl!, /\/listen\/abcd2345$/)

  setDiscordEnabled(false)
  mock.timers.tick(10_000)
  setDiscordEnabled(true)
  assert.equal(sent[2].positionSec, 195)

  pushPresence({ ...song('a'), id: 'radio:groove' }, { isPlaying: false, positionSec: 0 })
  assert.equal(sent[3].playUrl, undefined)
  mock.timers.reset()
})
