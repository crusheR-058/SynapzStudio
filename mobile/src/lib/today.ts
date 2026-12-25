// What Home shows today: the same songs as the website (core/picks.ts), looked up in the
// two catalogues. So it is there once those are.

import { useMemo, useSyncExternalStore } from 'react'
import { AppState } from 'react-native'
import { discoveryMix, type Catalogue, type Mix } from '@core/mixes'
import { makePicks, type Picks } from '@core/picks'
import { dayNum } from '@core/recap'
import { loadTracks } from './catalog'
import { useHistory } from './history'

interface Today extends Picks, Pick<ReturnType<typeof makePicks>, 'playFrom'> {
  day: number
  catalogue: Catalogue
}

let today: Today | null = null
const listeners = new Set<() => void>()

/** Find today's songs, unless that is done. Fails without a connection the first time. */
export async function loadToday(): Promise<void> {
  const day = dayNum(Date.now())
  if (today?.day === day) return
  const [bollywood, hollywood] = await Promise.all([
    loadTracks('bollywood'),
    loadTracks('hollywood'),
  ])
  const catalogue = { bollywood, hollywood }
  const { picksFor, playFrom } = makePicks(catalogue)
  today = { day, catalogue, playFrom, ...picksFor() }
  for (const tell of listeners) tell()
}

// A phone can keep the app in the background for days.
AppState.addEventListener('change', (state) => {
  if (state === 'active') void loadToday().catch(() => {})
})

function subscribe(tell: () => void): () => void {
  listeners.add(tell)
  return () => void listeners.delete(tell)
}

/** Null until the catalogues are loaded. */
export const useToday = (): Today | null =>
  useSyncExternalStore(
    subscribe,
    () => today,
    () => null,
  )

/** Songs this listener hasn't played yet, others every day. Null until they are known. */
export function useDiscovery(): Mix | null {
  const today = useToday()
  const { plays } = useHistory()
  return useMemo(() => today && plays && discoveryMix(today.catalogue, plays), [today, plays])
}
