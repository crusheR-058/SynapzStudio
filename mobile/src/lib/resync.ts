import { AppState } from 'react-native'

/** Send a store's waiting edits when the app comes back to the front. */
export function resyncWhenBack(store: { sync: () => unknown; unsynced: () => number }): () => void {
  const sub = AppState.addEventListener('change', (state) => {
    if (state === 'active' && store.unsynced()) void store.sync()
  })
  return () => sub.remove()
}
