// The Discovery Mix, behind its tile on Home.

import { useDiscovery } from '../lib/today'
import { TrackListScreen } from '../ui/TrackListScreen'

export default function MixScreen() {
  const mix = useDiscovery()
  return (
    <TrackListScreen title="Discovery Mix" subtitle={mix?.blurb} tracks={mix?.tracks ?? null} />
  )
}
