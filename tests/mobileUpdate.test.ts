import assert from 'node:assert/strict'
import { test } from 'node:test'
import { newerThan } from '../mobile/src/lib/update'

test('the phone app only offers a version that is newer', async (t) => {
  let release = {}
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify(release)))
  const offers = (android: string | undefined, mine?: string) => {
    release = { version: '9.9.9', android }
    return newerThan(mine)
  }
  assert.equal(await offers('1.7.1', '1.7.0'), '1.7.1')
  assert.equal(await offers('1.7.10', '1.7.9'), '1.7.10')
  assert.equal(await offers('2.0.0', '1.7.99'), '2.0.0')
  assert.equal(await offers('1.7.0', '1.7.0'), null)
  assert.equal(await offers('1.7.0', '1.8.0'), null)
  // Releases up to 1.6.0 don't say.
  assert.equal(await offers(undefined, '1.6.0'), null)
})
