// Liked songs. Reads straight from the likes store, so a tap on any heart shows
// up here immediately without a refetch.

import { useLikes } from '../lib/likes'
import { useAuth } from '../lib/auth'
import { TrackListScreen } from '../ui/TrackListScreen'

export default function LikedScreen() {
  const { likes } = useLikes()
  const { user } = useAuth()

  return (
    <TrackListScreen
      title="Liked songs"
      subtitle={
        likes.length
          ? `${likes.length} ${likes.length === 1 ? 'song' : 'songs'} · ${user ? 'synced' : 'on this device'}`
          : undefined
      }
      tracks={likes}
      emptyText="Tap the heart on any song and it lands here."
    />
  )
}
