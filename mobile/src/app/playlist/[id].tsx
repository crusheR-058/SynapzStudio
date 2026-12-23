// One of the user's playlists. The name also arrives as a query param, so the
// header has a title even when the playlist itself isn't on this phone.

import { useCallback, useState } from 'react'
import { Alert, Pressable, StyleSheet } from 'react-native'
import { useFocusEffect, useLocalSearchParams } from 'expo-router'
import { Trash2 } from 'lucide-react-native'
import type { Track } from '@core/types'
import { goBack } from '../../lib/nav'
import { usePlaylists } from '../../lib/playlists'
import { TrackMenu } from '../../ui/TrackMenu'
import { Txt } from '../../ui/Txt'
import { TrackListScreen } from '../../ui/TrackListScreen'
import { color, radius, space } from '../../ui/theme'

export default function PlaylistScreen() {
  const params = useLocalSearchParams<{ id: string; name?: string }>()
  const { id } = params
  const { playlists, remove, sync } = usePlaylists()
  const playlist = playlists.find((p) => p.id === id)
  const name = playlist?.name ?? params.name
  const [menuFor, setMenuFor] = useState<Track | null>(null)

  useFocusEffect(
    useCallback(() => {
      void sync()
    }, [sync]),
  )

  const confirmDelete = () => {
    Alert.alert('Delete playlist?', `"${name ?? 'This playlist'}" will be removed from every device.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          remove(id)
          goBack()
        },
      },
    ])
  }

  return (
    <>
    <TrackListScreen
      title={name ?? 'Playlist'}
      tracks={playlist?.tracks ?? []}
      emptyText="This playlist is empty. Add songs from the ⋮ menu on any track."
      headerRight={
        <Pressable
          onPress={confirmDelete}
          style={styles.delete}
          accessibilityRole="button"
          accessibilityLabel="Delete playlist"
        >
          <Trash2 size={16} color={color.dim} />
          <Txt variant="label" tone="dim">
            Delete
          </Txt>
        </Pressable>
      }
      onTrackMore={setMenuFor}
    />
    <TrackMenu
      track={menuFor}
      onClose={() => setMenuFor(null)}
      removeFrom={{ id, name: name ?? 'this playlist' }}
    />
    </>
  )
}

const styles = StyleSheet.create({
  delete: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 11,
    paddingHorizontal: 16,
    borderRadius: radius.pill,
    backgroundColor: color.panel,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.hairline,
    marginLeft: 'auto',
  },
})
