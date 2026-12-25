// Listen Along on mobile, driving the SAME protocol as web and desktop from
// core/listen.ts. Nothing about the wire format is redefined here — that is the
// whole reason core is shared rather than copied, since a field of drift between
// clients desyncs playback silently.
//
// Chat and reactions come over the same channel. They are kept in memory for as long
// as the session lasts, and no longer.
//
// The host publishes its player state on a heartbeat; a guest hands the engine a
// GuestControls object and lets it drive the local player. Refs mirror the
// player state because the engine calls these from timers that would otherwise
// capture a stale render.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { Alert } from 'react-native'
import { uuid } from '@core/id'
import {
  MAX_CHAT,
  MAX_TEXT,
  hostRoom,
  joinRoom,
  parseChat,
  parseReaction,
  peekRoom,
  roomUrl,
  type ChatMessage,
  type GuestSession,
  type HostSession,
  type Reaction,
  type RoomEvents,
  type RoomMember,
  type RoomPreview,
} from '@core/listen'
import type { Track } from '@core/types'
import { useAuth } from './auth'
import { usePlayer, usePosition } from './player'

type Mode = 'idle' | 'hosting' | 'guest'

/** How long an emoji floats, and how long a message shows over other screens. */
export const REACTION_MS = 2600
const NEWS_MS = 5000

export type LiveReaction = Reaction & { key: number }

interface ListenApi {
  mode: Mode
  code: string | null
  hostName: string | null
  members: RoomMember[]
  shareUrl: string | null
  busy: boolean
  /** The host is playing something that only exists on their device. */
  unshared: boolean
  host: () => Promise<void>
  /** Abort the signal to call the join off while it is still under way. */
  join: (code: string, signal?: AbortSignal) => Promise<void>
  peek: (code: string) => Promise<RoomPreview | null>
  leave: () => Promise<void>
  messages: ChatMessage[]
  /** Someone else's message, for the moment after it came in. */
  news: ChatMessage | null
  /** False when it could not be delivered. */
  sendChat: (text: string) => Promise<boolean>
  reactions: LiveReaction[]
  sendReaction: (emoji: string) => void
}

const Ctx = createContext<ListenApi | null>(null)

export function useListenAlong(): ListenApi {
  const v = useContext(Ctx)
  if (!v) throw new Error('useListenAlong must be used inside <ListenProvider>')
  return v
}

export function ListenProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const player = usePlayer()
  const positionSec = usePosition()
  const [mode, setMode] = useState<Mode>('idle')
  const [code, setCode] = useState<string | null>(null)
  const [hostName, setHostName] = useState<string | null>(null)
  const [members, setMembers] = useState<RoomMember[]>([])
  const [unshared, setUnshared] = useState(false)
  const [busy, setBusy] = useState(false)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [news, setNews] = useState<ChatMessage | null>(null)
  const [reactions, setReactions] = useState<LiveReaction[]>([])
  const reactionKey = useRef(0)

  const hostRef = useRef<HostSession | null>(null)
  const guestRef = useRef<GuestSession | null>(null)
  /** Goes up whenever a session starts or stops, so a slower one knows it lost. */
  const turn = useRef(0)

  // The engine reads these from timers, so they must not be render-captured.
  const state = useRef({ track: null as Track | null, positionSec: 0, isPlaying: false })
  state.current = {
    track: player.track,
    positionSec,
    isPlaying: player.isPlaying,
  }
  const api = useRef(player)
  api.current = player
  const me = useRef(user)
  me.current = user

  // Host heartbeat: publish once a second. publish() throttles internally, so
  // calling it on every tick is cheap and keeps late joiners close to the host.
  useEffect(() => {
    if (mode !== 'hosting') return
    const id = setInterval(() => {
      hostRef.current?.publish({
        track: state.current.track,
        positionSec: state.current.positionSec,
        // Guests wait while the host does, for an ad or for the song to load. Or they
        // would hear its first seconds over and over.
        isPlaying: state.current.isPlaying && !api.current.waiting,
      })
    }, 1000)
    return () => clearInterval(id)
  }, [mode])

  const addMessage = useCallback(
    (m: ChatMessage) => setMessages((list) => [...list, m].slice(-MAX_CHAT)),
    [],
  )

  const showReaction = useCallback((r: Reaction) => {
    const key = ++reactionKey.current
    setReactions((list) => [...list.slice(-11), { ...r, key }])
    setTimeout(() => setReactions((list) => list.filter((x) => x.key !== key)), REACTION_MS)
  }, [])

  /** Follow who is in a session, and what they say. */
  const attend = useCallback(
    (session: RoomEvents & Pick<HostSession, 'onMembers'>) => {
      let here: RoomMember[] = []
      session.onMembers((list) => setMembers((here = list)))
      session.onEvent((event, payload) => {
        if (event === 'chat') {
          const message = parseChat(payload, here)
          if (!message) return
          addMessage(message)
          setNews(message)
          setTimeout(() => setNews((now) => (now === message ? null : now)), NEWS_MS)
        } else if (event === 'react') {
          const reaction = parseReaction(payload, here)
          if (reaction) showReaction(reaction)
        }
      })
    },
    [addMessage, showReaction],
  )

  // The screen lets go at once; the goodbye to the server can take its time.
  const leave = useCallback(async () => {
    turn.current++
    const sessions = [hostRef.current?.close(), guestRef.current?.leave()]
    hostRef.current = null
    guestRef.current = null
    api.current.setFollowing(false)
    setMode('idle')
    setCode(null)
    setHostName(null)
    setMembers([])
    setUnshared(false)
    setMessages([])
    setNews(null)
    setReactions([])
    await Promise.allSettled(sessions)
  }, [])

  const host = useCallback(async () => {
    const name = me.current?.name
    if (!name) throw new Error('Sign in to host a room')
    setBusy(true)
    try {
      const left = leave()
      const mine = turn.current
      await left
      const session = await hostRoom(name)
      if (mine !== turn.current) return void session?.close()
      if (!session) throw new Error('Could not create the room')
      hostRef.current = session
      attend(session)
      setMode('hosting')
      setCode(session.room.code)
      setHostName(name)
    } finally {
      setBusy(false)
    }
  }, [leave, attend])

  const join = useCallback(
    async (roomCode: string, signal?: AbortSignal) => {
      const name = me.current?.name
      if (!name) throw new Error('Sign in to join a room')
      const target = roomCode.trim().toLowerCase()
      if (target === (hostRef.current ?? guestRef.current)?.room.code) return
      setBusy(true)
      try {
        // Ask first: a dead link must not cost the room they are in.
        if (!(await peekRoom(target))) throw new Error('That room could not be found')
        if (signal?.aborted) return
        const left = leave()
        const mine = turn.current
        await left
        let joined = false
        const live = () => mine === turn.current && (joined || !signal?.aborted)

        if (live()) api.current.setFollowing(true)
        const session = await joinRoom(target, name, {
          playTrack: (t) => live() && api.current.playTrack(t, [t]),
          seek: (s) => live() && api.current.seek(s),
          setPlaying: (p) => {
            // Only act on a real change — the engine calls this every tick, and
            // toggling an already-correct state would stutter playback.
            if (live() && api.current.isPlaying !== p) api.current.toggle()
          },
          getPosition: () => state.current.positionSec,
          getTrackId: () => state.current.track?.id ?? null,
          isPlaying: () => state.current.isPlaying,
        }).catch(() => null)
        const wanted = live()
        if (!session || !wanted) {
          void session?.leave()
          if (mine === turn.current) await leave()
          if (wanted) throw new Error('Could not join the room')
          return
        }
        joined = true
        guestRef.current = session
        attend(session)
        session.onHostState((s) => setUnshared(!s.track && s.isPlaying))
        session.onEnded(() => {
          void leave()
          Alert.alert('Listen Along', 'The room has ended.')
        })
        setMode('guest')
        setCode(session.room.code)
        setHostName(session.room.hostName)
      } finally {
        setBusy(false)
      }
    },
    [leave, attend],
  )

  // Nothing sent comes back to its sender, so both are shown here at once.
  const sendChat = useCallback(
    async (raw: string) => {
      const session = hostRef.current ?? guestRef.current
      const text = raw.trim().slice(0, MAX_TEXT)
      if (!session || !text) return false
      const name = me.current?.name ?? ''
      const mine = { id: uuid(), userId: session.userId, name, text, at: Date.now() }
      addMessage(mine)
      const sent = await session.send('chat', mine)
      if (!sent) setMessages((list) => list.filter((m) => m !== mine))
      return sent
    },
    [addMessage],
  )

  const sendReaction = useCallback(
    (emoji: string) => {
      const session = hostRef.current ?? guestRef.current
      if (!session) return
      const mine = { userId: session.userId, name: me.current?.name ?? '', emoji }
      void session.send('react', mine)
      showReaction(mine)
    },
    [showReaction],
  )

  // On sign-out there is nobody left in the room, and no button to leave it. The
  // same goes for the app unmounting, which would leave a host's ghost room
  // behind for guests to sit in.
  const userId = user?.id
  useEffect(() => () => void leave(), [userId, leave])

  const peek = useCallback((c: string) => peekRoom(c.trim().toLowerCase()), [])

  const value = useMemo<ListenApi>(
    () => ({
      mode,
      code,
      hostName,
      members,
      shareUrl: code ? roomUrl(code) : null,
      busy,
      unshared,
      host,
      join,
      peek,
      leave,
      messages,
      news,
      sendChat,
      reactions,
      sendReaction,
    }),
    [
      mode,
      code,
      hostName,
      members,
      busy,
      unshared,
      host,
      join,
      peek,
      leave,
      messages,
      news,
      sendChat,
      reactions,
      sendReaction,
    ],
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
