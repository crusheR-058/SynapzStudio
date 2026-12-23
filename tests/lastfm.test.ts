import test from 'node:test'
import assert from 'node:assert/strict'
import { scrobbleMeta } from '../src/lib/lastfm'
import { song } from './fakeSupabase'

const meta = (title: string, artist: string) => {
  const m = scrobbleMeta({ ...song('a'), title, artist })
  return `${m.artist} / ${m.track}`
}

test('a song named Video, Audio or Song keeps its name', () => {
  assert.equal(meta('Lana Del Rey - Video Games', 'LanaDelReyVEVO'), 'Lana Del Rey / Video Games')
  assert.equal(meta('Blur - Song 2 (Official Video)', 'Blur'), 'Blur / Song 2')
  assert.equal(meta('Elton John - Song For Guy', 'Elton John'), 'Elton John / Song For Guy')
  assert.equal(meta('LSD - Audio', 'LSDVEVO'), 'LSD / Audio')
})

test('what an upload adds after the title is cut off', () => {
  const cut = (title: string) => meta(title, 'T-Series')
  assert.equal(cut('Tum Hi Ho - Official Video | Aashiqui 2 | Arijit Singh'), 'T-Series / Tum Hi Ho')
  assert.equal(cut('Gerua - Video Song | Dilwale'), 'T-Series / Gerua')
  assert.equal(cut('Kesariya | Full Video Song'), 'T-Series / Kesariya')
  assert.equal(cut('Lana Del Rey - Video Games - Official Music Video'), 'Lana Del Rey / Video Games')
  assert.equal(cut('Adele - Hello - Audio'), 'Adele / Hello')
})
