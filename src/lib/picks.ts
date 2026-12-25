// The songs in Home's pictures (core/picks.ts), found in the catalogues of this bundle.

import { makePicks } from '../../core/picks'
import { BOLLYWOOD_TRACKS } from './bollywood'
import { HOLLYWOOD_TRACKS } from './hollywood'

export type { SongFrame } from '../../core/picks'

export const { picksFor } = makePicks({ bollywood: BOLLYWOOD_TRACKS, hollywood: HOLLYWOOD_TRACKS })
