// Browse one catalogue — Bollywood, Hollywood, Podcasts or Stations — or the songs of
// a mood. These are slices of the same library, so they share a screen rather than
// each getting a near-identical one.

import { useEffect, useState } from 'react'
import { useLocalSearchParams } from 'expo-router'
import { MOODS } from '@core/moods'
import type { Track } from '@core/types'
import { loadMood, loadTracks, type CatalogName } from '../../lib/catalog'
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
  const name = slug ?? 'bollywood'
  const isMood = MOODS.includes(name)
  const [tracks, setTracks] = useState<Track[] | null>(null)

  useEffect(() => {
    setTracks(null)
    void (isMood ? loadMood(name) : loadTracks(name as CatalogName))
      .then(setTracks)
      .catch(() => setTracks([]))
  }, [name, isMood])

  return (
    <TrackListScreen
      title={isMood ? name : (TITLES[name] ?? 'Browse')}
      tracks={tracks}
      emptyText="Couldn't load these. Check your connection, then come back."
    />
  )
}
