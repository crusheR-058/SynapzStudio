/** Reload a store when another tab saves it, or this one would save over that. */
export function followOtherTabs(key: string, reload: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === key) reload()
  }
  window.addEventListener('storage', onStorage)
  return () => window.removeEventListener('storage', onStorage)
}

/**
 * Sync a store when the connection comes back, and when the user returns to the
 * window while edits are still waiting to be sent. Returns an unsubscribe.
 */
export function resyncWhenBack(store: { sync: () => unknown; unsynced: () => number }): () => void {
  const online = () => void store.sync()
  const visible = () => {
    if (document.visibilityState === 'visible' && store.unsynced()) void store.sync()
  }
  window.addEventListener('online', online)
  document.addEventListener('visibilitychange', visible)
  return () => {
    window.removeEventListener('online', online)
    document.removeEventListener('visibilitychange', visible)
  }
}
