/** Edits the cloud doesn't have yet, across every synced store. */
export interface Unsent {
  sync: () => Promise<unknown>
  unsynced: () => number
}

const stores = new Set<Unsent>()

export function watchUnsent<T extends Unsent>(store: T): T {
  stores.add(store)
  return store
}

/**
 * Before signing out, which forgets them: send what is still waiting, for a few
 * seconds at most. Returns how many edits could not be sent.
 */
export async function sendUnsent(): Promise<number> {
  const waiting = [...stores].filter((s) => s.unsynced())
  if (!waiting.length) return 0
  await Promise.race([
    Promise.allSettled(waiting.map((s) => s.sync())),
    new Promise((done) => setTimeout(done, 5000)),
  ])
  return waiting.reduce((n, s) => n + s.unsynced(), 0)
}
