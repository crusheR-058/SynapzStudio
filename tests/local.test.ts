import test from 'node:test'
import assert from 'node:assert/strict'
import { loadBrowserFiles, parseFileName, playableNow } from '../src/lib/local'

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
