/** What YouTube's player has told about the song it was given last. */
export interface Heard {
  state: string
  /** The song itself has begun. Until then the time YouTube reports is not the song's. */
  started: boolean
  /** What there is to wait for: an ad before the song, or the song to load. */
  waiting: 'ad' | 'load' | null
}

/**
 * Takes in the next state YouTube's player reports. It has none for an ad, but the order gives
 * it away: a song goes from "unstarted" over "buffering" to "playing", and while an ad plays
 * first, it is "unstarted" once more after "buffering".
 */
export function hear(was: Heard, state: string): Heard {
  const ad = state === 'unstarted' && was.state === 'buffering'
  const started = state === 'playing' || (was.started && state !== 'unstarted')
  return { state, started, waiting: ad ? 'ad' : started && state !== 'buffering' ? null : 'load' }
}
