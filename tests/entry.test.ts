import { test } from 'node:test'
import assert from 'node:assert/strict'
import { showsLanding } from '../src/lib/entry'

test('a first visit gets the landing page, also from a link with tracking on it', () => {
  assert.equal(showsLanding('/', '', []), true)
  assert.equal(showsLanding('/', '?fbclid=x&utm_source=y', ['ally-supports-cache']), true)
})

test('someone who has used the player gets the player', () => {
  assert.equal(showsLanding('/', '', ['synapz:recent']), false)
})

test('links into the player never stop at the landing page', () => {
  for (const [path, query] of [
    ['/app', ''],
    ['/play/youtube/VAdGW7QDJiU', '?t=Chaleya'],
    ['/listen/abcd1234', ''],
    ['/', '?pl=1'],
    ['/', '?friend=1&n=A'],
    ['/', '?code=1'], // back from signing in
  ])
    assert.equal(showsLanding(path, query, []), false, path + query)
})

test('/welcome is always the landing page', () => {
  assert.equal(showsLanding('/welcome', '', ['synapz:recent']), true)
})
