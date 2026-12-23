import test from 'node:test'
import assert from 'node:assert/strict'
import { sourceUrl } from '../src/lib/desktop'
import { loadBrowserFiles, parseFileName, playableNow, tracksFromScan } from '../src/lib/local'

test('only real track numbers are dropped from a file name', () => {
  const read = (name: string) => {
    const { artist, title } = parseFileName(name, 'Album')
    return `${artist} / ${title}`
  }
  assert.equal(read('50 Cent - In Da Club.mp3'), '50 Cent / In Da Club')
  assert.equal(read('3 Doors Down - Kryptonite.mp3'), '3 Doors Down / Kryptonite')
  assert.equal(read('99 Luftballons.mp3'), 'Album / 99 Luftballons')
  assert.equal(read('1-800-273-8255.mp3'), 'Album / 1-800-273-8255')
  assert.equal(read('03 - Queen - Innuendo.mp3'), 'Queen / Innuendo')
  assert.equal(read('01_Halo.mp3'), 'Album / Halo')
  assert.equal(read('07-Halo.flac'), 'Album / Halo')
  assert.equal(read('12. 50 Cent - Candy Shop.mp3'), '50 Cent / Candy Shop')
})

test('a second folder joins the first, whose songs keep playing', () => {
  const file = (path: string) => {
    const f = new File(['x'], path.split('/').pop()!)
    return Object.assign(f, { webkitRelativePath: path })
  }
  const [a] = loadBrowserFiles([file('A/one.mp3')])
  const both = loadBrowserFiles([file('B/two.mp3'), file('B/cover.jpg')])
  assert.deepEqual(both.map((t) => t.title), ['one', 'two'])
  assert.equal(both[0].streamUrl, a.streamUrl)
  assert.equal(loadBrowserFiles([file('C/notes.txt')]).length, 2)
  assert.equal(loadBrowserFiles([file('A/one.mp3')]).length, 2)

  // Saved in an earlier session: found again by id, or not playable.
  assert.equal(playableNow({ ...a, streamUrl: 'blob:dead' })?.streamUrl, a.streamUrl)
  assert.equal(playableNow({ ...a, id: 'local-gone', streamUrl: 'blob:dead' }), null)
})

test('a scanned song plays from the app’s own server', () => {
  Object.assign(globalThis, { window: { synapz: { isDesktop: true } } })
  const [song] = tracksFromScan([{ path: 'C:\\Music\\a b.mp3', name: 'a b.mp3', dir: 'Music', size: 1 }])
  assert.equal(sourceUrl(song.streamUrl), '/api/local/C%3A%5CMusic%5Ca%20b.mp3')
  assert.equal(sourceUrl('https://example.com/x.mp3'), 'https://example.com/x.mp3')
})
