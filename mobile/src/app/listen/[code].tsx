// Landing point for a shared room link: synapz://listen/<code>, and the same
// path on the web origin.
//
// Routed by expo-router from the file tree rather than intercepted with a
// Linking listener. That means it works identically whether the app was already
// running or the link cold-started it — the case a manual listener is most
// likely to miss, because the URL arrives before any listener has mounted.

import { useEffect, useState } from 'react'
import { ActivityIndicator, Alert, Pressable, View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Headphones } from 'lucide-react-native'
import type { RoomPreview } from '@core/listen'
import { useAuth } from '../../lib/auth'
import { useListenAlong } from '../../lib/listenAlong'
import { themed, useColor } from '../../lib/songLight'
import { Screen } from '../../ui/Room'
import { Txt } from '../../ui/Txt'
import { radius, space } from '../../ui/theme'

export default function JoinRoomScreen() {
  const styles = useStyles()
  const color = useColor()
  const params = useLocalSearchParams<{ code: string }>()
  const room = (params.code ?? '').trim().toLowerCase()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const { user, loading, signIn } = useAuth()
  const { code, join, peek, busy } = useListenAlong()
  const [preview, setPreview] = useState<RoomPreview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const userId = user?.id

  // In the room — just joined, or the link of the one they were already in.
  const here = code === room
  useEffect(() => {
    if (here) router.dismissTo('/listen')
  }, [here, router])

  // Show who is hosting before asking anyone to sign in — a bare "sign in to
  // continue" on an unexplained screen is what makes shared links get closed.
  useEffect(() => {
    if (!room || here) return
    let live = true
    setPreview(null)
    setError(null)
    void peek(room)
      .then((p) => {
        if (!live) return
        if (!p) setError('That room has ended or the link is wrong.')
        else setPreview(p)
      })
      .catch(() => live && setError('Could not reach the room.'))
    return () => {
      live = false
    }
  }, [room, here, peek, attempt])

  // Join once, automatically, as soon as there is a session. Keyed by the user's
  // id because auth state can settle in more than one tick and a second joinRoom
  // would register a duplicate presence. Leaving this screen calls the join off.
  useEffect(() => {
    if (!userId || !preview || here) return
    const call = new AbortController()
    void join(room, call.signal).catch((e) => {
      if (!call.signal.aborted) setError(String((e as Error)?.message ?? e))
    })
    return () => call.abort()
  }, [userId, preview, room, here, join])

  const onSignIn = async () => {
    try {
      await signIn()
    } catch (err) {
      Alert.alert('Sign-in failed', String((err as Error)?.message ?? err))
    }
  }

  return (
    <Screen style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.badge}>
        <Headphones size={26} color={color.accent} />
      </View>

      {error ? (
        <>
          <Txt variant="section">Can't join</Txt>
          <Txt variant="caption" tone="dim" style={styles.copy}>
            {error}
          </Txt>
          <Pressable
            style={styles.cta}
            onPress={() => setAttempt((n) => n + 1)}
            accessibilityRole="button"
          >
            <Txt variant="label" tone="accentFg">
              Try again
            </Txt>
          </Pressable>
          <Pressable
            style={styles.plain}
            onPress={() => router.dismissTo('/')}
            accessibilityRole="button"
          >
            <Txt variant="label" tone="dim">
              Go to Home
            </Txt>
          </Pressable>
        </>
      ) : !preview ? (
        <>
          <ActivityIndicator color={color.accent} />
          <Txt variant="caption" tone="dim">
            Finding room {room}…
          </Txt>
        </>
      ) : !user && !loading ? (
        <>
          <Txt variant="section">{preview.hostName} is listening</Txt>
          <Txt variant="caption" tone="dim" style={styles.copy}>
            Sign in to join and hear it in sync.
          </Txt>
          <Pressable
            style={styles.cta}
            onPress={onSignIn}
            accessibilityRole="button"
          >
            <Txt variant="label" tone="accentFg">
              Continue with Google
            </Txt>
          </Pressable>
        </>
      ) : (
        <>
          <ActivityIndicator color={color.accent} />
          <Txt variant="caption" tone="dim">
            {busy ? `Joining ${preview.hostName}'s room…` : 'Connecting…'}
          </Txt>
        </>
      )}
    </Screen>
  )
}

const useStyles = themed((color) => ({
  screen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    padding: space.xl,
  },
  badge: {
    width: 58,
    height: 58,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.accentWash,
    marginBottom: space.xs,
  },
  copy: { textAlign: 'center' },
  cta: {
    marginTop: space.md,
    paddingVertical: 13,
    paddingHorizontal: 26,
    borderRadius: radius.pill,
    backgroundColor: color.accent,
    minWidth: 220,
    alignItems: 'center',
  },
  plain: { paddingVertical: 13, paddingHorizontal: 26 },
}))
