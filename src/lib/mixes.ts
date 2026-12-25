// "Made for you" (core/mixes.ts), from the catalogues of this bundle.

import * as mixes from '../../core/mixes'
import type { PlayEvent } from './cloud'
import { BOLLYWOOD_TRACKS } from './bollywood'
import { HOLLYWOOD_TRACKS } from './hollywood'
import type { Track } from './types'

export type { Mix } from '../../core/mixes'

const CATALOGUE = { bollywood: BOLLYWOOD_TRACKS, hollywood: HOLLYWOOD_TRACKS }

export const buildMixes = (events: PlayEvent[], liked: Track[], now?: Date) =>
  mixes.buildMixes(CATALOGUE, events, liked, now)
export const catalogBy = (artist: string) => mixes.catalogBy(CATALOGUE, artist)
