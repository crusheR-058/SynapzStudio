// One of the user's playlists. The name also arrives as a query param, so the
// header has a title even when the playlist itself isn't on this phone.

import { useCallback } from 'react'
import { Alert, Pressable } from 'react-native'
import { useFocusEffect, useLocalSearchParams } from 'expo-router'
import { Trash2 } from 'lucide-react-native'
import { goBack } from '../../lib/nav'
import { usePlaylists } from '../../lib/playlists'
import { themed, useColor } from '../../lib/songLight'
import { TrackListScreen } from '../../ui/TrackListScreen'
import { radius } from '../../ui/theme'

export default function PlaylistScreen() {
  const styles = useStyles()
  const color = useColor()
  const params = useLocalSearchParams<{ id: string; name?: string }>()
  const { id } = params
  const { playlists, remove, sync } = usePlaylists()
  const playlist = playlists.find((p) => p.id === id)
  const name = playlist?.name ?? params.name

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
    <TrackListScreen
      title={name ?? 'Playlist'}
      tracks={playlist?.tracks ?? []}
      emptyText="This playlist is empty. Add songs from the ⋮ menu on any song."
      headerRight={
        <Pressable
          onPress={confirmDelete}
          style={styles.delete}
          accessibilityRole="button"
          accessibilityLabel="Delete playlist"
        >
          <Trash2 size={18} color={color.dim} />
        </Pressable>
      }
      removeFrom={{ id, name: name ?? 'this playlist' }}
    />
  )
}

const useStyles = themed((color) => ({
  delete: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: color.panelStrong,
    marginLeft: 'auto',
  },
}))
