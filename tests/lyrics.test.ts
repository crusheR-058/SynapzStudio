import test from 'node:test'
import assert from 'node:assert/strict'
import { fetchLyrics, lyricsCredits, pickRow, romanize } from '../src/lib/lyrics'
import type { Track } from '../src/lib/types'

const track = (title: string, artist: string, duration = 200) =>
  ({ id: `${title}/${artist}`, source: 'youtube', title, artist, duration }) as Track

const row = (trackName: string, artistName: string, duration = 200, synced = true) => ({
  trackName,
  artistName,
  duration,
  instrumental: false,
  syncedLyrics: synced ? '[00:01.00] la' : null,
  plainLyrics: 'la',
})

/** Answer lrclib with a status, or null for no connection. Returns what was asked. */
function lrclib(answer: (path: string) => [number, unknown?] | null): string[] {
  const asked: string[] = []
  globalThis.fetch = (async (url: string) => {
    const path = decodeURIComponent(String(url)).replace(/^.*\/api\//, '').replace(/\+/g, ' ')
    asked.push(path)
    const a = answer(path)
    if (!a) throw new TypeError('Failed to fetch')
    return new Response(JSON.stringify(a[1] ?? null), { status: a[0] })
  }) as typeof fetch
  return asked
}

test('the song is found on either side of a dash', () => {
  const credits = (title: string, artist: string) =>
    lyricsCredits(track(title, artist)).map((c) => `${c.title} / ${c.artist}`)
  assert.deepEqual(credits('Queen – Bohemian Rhapsody', 'Queen Official'), ['Bohemian Rhapsody / Queen'])
  assert.deepEqual(credits('Bohemian Rhapsody - Queen', 'Queen'), ['Bohemian Rhapsody / Queen'])
  assert.deepEqual(credits('Kesariya – Brahmastra (Full Video) | Pritam', 'T-Series'), [
    'Brahmastra / Kesariya',
    'Kesariya / T-Series',
  ])
  assert.deepEqual(credits('Daft Punk ft. Pharrell Williams - Get Lucky (Official Audio)', 'DaftPunkVEVO'), [
    'Get Lucky / Daft Punk',
  ])
})

test('real words stay in the title, upload noise goes', () => {
  const title = (t: string) => lyricsCredits(track(t, 'Someone'))[0].title
  assert.equal(title('Live Forever'), 'Live Forever')
  assert.equal(title('Video'), 'Video')
  assert.equal(title('Swan Song [Official Audio]'), 'Swan Song')
  assert.equal(title('Tum Hi Ho Full Video Song | Aashiqui 2'), 'Tum Hi Ho')
  assert.equal(title('Lyrical | Ghungroo Full Song | WAR'), 'Ghungroo')
})

test('a search result needs the right title and artist', () => {
  const home = track('Home', 'Indie Person')
  assert.equal(pickRow([row('Home', 'Michael Bublé')], home), null)
  assert.equal(pickRow([row('Home Again', 'Indie Person')], home), null)
  assert.equal(pickRow([row('Home', 'Michael Bublé'), row('Home', 'Indie Person', 200, false)], home)?.artistName, 'Indie Person')
  // On a label's channel the artist is only in the title.
  assert.ok(pickRow([row('Tum Hi Ho', 'Arijit Singh')], track('Tum Hi Ho Full Video Song | Arijit Singh', 'T-Series')))
})

test('lines are only synced to a recording of the same length', () => {
  const t = track('Home', 'Indie Person', 200)
  assert.ok(pickRow([row('Home', 'Indie Person', 206)], t)?.syncedLyrics)
  const other = pickRow([row('Home', 'Indie Person', 260)], t)
  assert.equal(other?.syncedLyrics, null)
  assert.equal(other?.plainLyrics, 'la')
})

test('a failed request is not remembered as "no lyrics"', async () => {
  const t = track('Home', 'Indie Person')
  lrclib(() => null)
  assert.equal(await fetchLyrics(t), null)
  lrclib(() => [429])
  assert.equal(await fetchLyrics(t), null)
  lrclib((path) => (path.startsWith('get') ? [200, row('Home', 'Indie Person')] : [200, []]))
  assert.equal((await fetchLyrics(t))?.plain, 'la')
})

test('a real "not found" is remembered', async () => {
  const t = track('Unknown', 'Indie Person')
  const asked = lrclib((path) => (path.startsWith('get') ? [404] : [200, []]))
  assert.equal(await fetchLyrics(t), null)
  const n = asked.length
  assert.equal(await fetchLyrics(t), null)
  assert.equal(asked.length, n)
})

test('romanize keeps the lines and the words that were never Hindi', () => {
  assert.equal(romanize('तुम ही हो\n\nअब तुम ही हो\nज़िन्दगी').split('\n').length, 4)
  assert.equal(romanize('ओ Maria drama la la la'), 'o Maria drama la la la')
  assert.equal(romanize('राम। baby'), 'raam। baby')
  assert.equal(romanize('no Hindi here'), 'no Hindi here')
})

test('romanize reads nukta letters however they are stored', () => {
  for (const [one, two, latin] of [
    ['ब\u095cा', 'बड\u093cा', 'baraa'],
    ['\u095bरा', 'ज\u093cरा', 'zaraa'],
    ['\u095eिर', 'फ\u093cिर', 'fir'],
    ['\u095fाद', 'य\u093cाद', 'yaad'],
  ]) {
    assert.equal(romanize(one), latin)
    assert.equal(romanize(two), latin)
  }
})
