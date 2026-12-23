import test from 'node:test'
import assert from 'node:assert/strict'
import { isSameSong } from '../src/lib/songmatch'

const same = (title: string, artist: string, upload: string, channel: string) =>
  isSameSong({ title, artist }, { title: upload, artist: channel })

test('K-pop and J-pop uploads are recognised', () => {
  assert.ok(same('How You Like That', 'BLACKPINK', "BLACKPINK - 'How You Like That' M/V", 'BLACKPINK'))
  assert.ok(same('夜に駆ける', 'YOASOBI', 'YOASOBI「夜に駆ける」 Official Music Video', 'Ayase / YOASOBI'))
  assert.ok(same('FANCY', 'TWICE', 'TWICE "FANCY" M/V', 'JYP Entertainment'))
})

test('a film named in quotes is not the song', () => {
  assert.ok(same('Bekhayali', 'Sachet Tandon', 'Bekhayali (From "Kabir Singh")', 'Sachet Tandon'))
  assert.ok(!same('Kabir Singh', 'Sachet Tandon', 'Bekhayali (From "Kabir Singh")', 'Sachet Tandon'))
})
