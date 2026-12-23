import type { Track } from '@core/types'

/**
 * Slot a track in directly after the one at `index`, taking any other copy of it
 * out. The new index comes back too: a copy removed above it shifts everything.
 */
export function insertNext(
  queue: Track[],
  index: number,
  track: Track,
): { queue: Track[]; index: number } {
  const others = (list: Track[]) => list.filter((t) => t.id !== track.id)
  const before = others(queue.slice(0, index))
  return {
    queue: [...before, queue[index], track, ...others(queue.slice(index + 1))],
    index: before.length,
  }
}
