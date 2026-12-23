import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
import { sendUnsent, watchUnsent } from '../core/unsent'

test('signing out sends what is waiting, and does not wait forever', async () => {
  let left = 2
  watchUnsent({ sync: async () => void left--, unsynced: () => left })
  assert.equal(await sendUnsent(), 1)
  assert.equal(await sendUnsent(), 0)

  mock.timers.enable({ apis: ['setTimeout'] })
  watchUnsent({ sync: () => new Promise(() => {}), unsynced: () => 3 })
  const result = sendUnsent()
  mock.timers.tick(5000)
  assert.equal(await result, 3)
  mock.timers.reset()
})
