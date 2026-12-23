// Browse one catalogue — Bollywood, Hollywood, Podcasts or Stations. These are
// slices of the same library, so they share a screen rather than each getting a
// near-identical one.

import { useEffect, useState } from 'react'
import { useLocalSearchParams } from 'expo-router'
import type { Track } from '@core/types'
import { loadTracks, type CatalogName } from '../../lib/catalog'
import { TrackListScreen } from '../../ui/TrackListScreen'

const TITLES: Record<string, string> = {
  bollywood: 'Bollywood',
  hollywood: 'Hollywood',
  podcasts: 'Podcasts',
  stations: 'Stations',
  indian: 'Indian',
}

export default function BrowseScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>()
  const name = (slug ?? 'bollywood') as CatalogName
  const [tracks, setTracks] = useState<Track[] | null>(null)

  useEffect(() => {
    setTracks(null)
    void loadTracks(name)
      .then(setTracks)
      .catch(() => setTracks([]))
  }, [name])

  return (
    <TrackListScreen
      title={TITLES[name] ?? 'Browse'}
      tracks={tracks}
      emptyText="Couldn't load these. Check your connection, then come back."
    />
  )
}
