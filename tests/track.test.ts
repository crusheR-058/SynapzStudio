import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanTrack } from '../core/track'
import { song } from './fakeSupabase'

test('a track from someone else is rebuilt from safe fields only', () => {
  const t = cleanTrack({ ...song('a'), streamUrl: 'https://evil.example/x', artwork: 'javascript:1', playCount: {} })
  assert.equal(t?.streamUrl, '')
  assert.equal(t?.artwork, 'https://i.ytimg.com/vi/song-a/hqdefault.jpg')
  assert.equal(t?.playCount, undefined)
  const audius = cleanTrack({ ...song('b'), source: 'audius', streamUrl: 'https://evil.example/x' })
  assert.match(audius!.streamUrl, /audius\.co\/v1\/tracks\/song-b\/stream/)
})

test('a track that would crash the page or load any address is refused', () => {
  assert.equal(cleanTrack({ ...song('a'), title: {} }), null)
  assert.equal(cleanTrack({ ...song('a'), id: '../../x' }), null)
  assert.equal(cleanTrack({ ...song('a'), source: 'audius', id: 'radio:x', streamUrl: 'https://evil.example' }), null)
  assert.equal(cleanTrack({ ...song('a'), source: 'local', streamUrl: 'synapz-file://x' }), null)
  assert.equal(cleanTrack(null), null)
})

test('files on this machine survive only in data this device saved itself', () => {
  const file = { ...song('a'), source: 'local', streamUrl: 'synapz-file://local/x.mp3' }
  assert.equal(cleanTrack(file, { local: true })?.streamUrl, file.streamUrl)
  assert.equal(cleanTrack({ ...file, streamUrl: 'blob:https://x/1' }, { local: true }), null)
})
