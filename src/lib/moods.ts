// The songs of each mood (core/moods.ts), found in the catalogues of this bundle.

import { makeStations } from '../../core/moods'
import { BOLLYWOOD_TRACKS } from './bollywood'
import { HOLLYWOOD_TRACKS } from './hollywood'
import { STATION_TRACKS } from './stations'

export { moodsOf } from '../../core/moods'

export const stationSongs = makeStations({
  bollywood: BOLLYWOOD_TRACKS,
  hollywood: HOLLYWOOD_TRACKS,
  stations: STATION_TRACKS,
})
