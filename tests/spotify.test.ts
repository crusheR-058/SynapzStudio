import test from 'node:test'
import assert from 'node:assert/strict'
import { fetchSpotifyImport, looksLikeMatch, resolveTrack } from '../src/lib/spotify'
import type { Track } from '../src/lib/types'

const ref = (title: string, artist: string, sec = 262) => ({ title, artist, durationMs: sec * 1000 })
const upload = (title: string, artist: string, duration = 262) => ({ title, artist, duration }) as Track

test('an upload of the song matches, however it is titled', () => {
  const tum = ref('Tum Hi Ho (From "Aashiqui 2")', 'Mithoon, Arijit Singh')
  for (const u of [
    upload('Tum Hi Ho', 'Arijit Singh - Topic'),
    upload('Tum Hi Ho Aashiqui 2 Full Video Song | Arijit Singh | Aditya Roy Kapur', 'T-Series'),
    upload('Arijit Singh: Tum Hi Ho (Lyrics)', 'Some Uploads'),
  ])
    assert.ok(looksLikeMatch(tum, u), u.title)
  assert.ok(looksLikeMatch(ref('Halo', 'Beyoncé'), upload('Beyonce - Halo (Official Video)', 'beyonceVEVO')))
  assert.ok(looksLikeMatch(ref('तुम ही हो', 'अरिजीत सिंह'), upload('तुम ही हो | अरिजीत सिंह', 'T-Series')))
})

test('another song is refused', () => {
  const tum = ref('Tum Hi Ho', 'Arijit Singh')
  for (const u of [
    upload('Tum Hi Ho', 'Some Singer'), // someone else's
    upload('Arijit Singh - Tum Hi Ho (Slowed + Reverb)', 'Lofi Uploads'),
    upload('Arijit Singh: Raabta Full Song | Tum Hi Ho', 'T-Series'),
    upload('Arijit Singh Jukebox', 'T-Series'),
    upload('Tum Hi Ho | Arijit Singh', 'T-Series', 1790),
  ])
    assert.ok(!looksLikeMatch(tum, u), u.title)
  assert.ok(!looksLikeMatch(ref('Love', 'Selena Gomez'), upload('Selena Gomez - Love On (Official Video)', 'Selena Gomez')))
  assert.ok(!looksLikeMatch(ref('Pink Moon', 'Nick Drake'), upload('Pink Moon', 'Drake')))
})

test('titles in other scripts are compared, not skipped', () => {
  const hindi = ref('तुम ही हो', 'अरिजीत सिंह')
  assert.ok(!looksLikeMatch(hindi, upload('हिंदी गाने जूकबॉक्स', 'अरिजीत सिंह')))
  assert.ok(!looksLikeMatch(ref('夜に駆ける', 'YOASOBI'), upload('YOASOBI - アイドル', 'YOASOBI')))
  assert.ok(!looksLikeMatch(ref('???', 'Someone'), upload('Anything', 'Someone')))
})

test('an import looks in the catalogues first and stops searching at the cap', async () => {
  const g = globalThis as { window?: unknown }
  g.window = {}
  let searches = 0
  globalThis.fetch = (async (url: string) => {
    if (String(url).includes('/yt/search')) searches++
    // Every search answers with something, as YouTube does.
    const found = [{ id: 'abcdefghijk', title: 'Unrelated', uploader: 'Nobody', duration: 200 }]
    return new Response(JSON.stringify(String(url).includes('/yt/search') ? found : { data: [] }))
  }) as typeof fetch

  await fetchSpotifyImport('x')
  assert.equal((await resolveTrack(ref('Hello', 'Adele', 295)))?.artist, 'Adele')
  assert.equal(searches, 0)

  for (let i = 0; i < 60; i++) assert.equal(await resolveTrack(ref(`No Such Song ${i}`, 'Nobody Known')), null)
  const cap = searches
  assert.ok(cap > 0 && cap < 60)

  await fetchSpotifyImport('y') // the next import gets its own share
  await resolveTrack(ref('Still No Such Song', 'Nobody Known'))
  assert.equal(searches, cap + 1)

  g.window = { synapz: { isDesktop: true } } // the bundled helper costs nothing
  await fetchSpotifyImport('z')
  searches = 0
  for (let i = 0; i < 60; i++) await resolveTrack(ref(`No Such Song ${i}`, 'Nobody Known'))
  assert.equal(searches, 60)
})
