// The month in music, behind its tile on Home: the numbers, and the songs played most.

import { useMemo } from 'react'
import { buildRecap, monthLine, periodStart } from '@core/recap'
import { useHistory } from '../lib/history'
import { TrackListScreen } from '../ui/TrackListScreen'

export default function RecapScreen() {
  const { plays } = useHistory()
  const recap = useMemo(() => buildRecap(plays ?? [], periodStart('month')), [plays])
  const top = useMemo(() => recap.topTracks.map((t) => t.track), [recap])
  return (
    <TrackListScreen
      title="Your Recap"
      subtitle={`${monthLine(recap)}.${top.length ? ' The ones you played most:' : ''}`}
      tracks={plays && top}
      emptyText="Play a few songs and your recap fills in."
    />
  )
}
