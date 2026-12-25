// Listen Along — synchronised playback between users.
//
// One person HOSTS: their player is the source of truth. Everyone else is a
// GUEST whose player is slaved to the host's state. Transport is Supabase
// Realtime, which is already in the stack.
//
// Two channels of state, deliberately:
//
//   • The `listen_rooms` row is a SNAPSHOT, written only when something
//     meaningful changes (track, play/pause, seek). It exists so a guest who
//     joins mid-song starts in sync immediately rather than waiting for the
//     next tick, and so a link can be validated before the UI commits to it.
//   • The Realtime broadcast carries a TICK every second or so. Far too chatty
//     to put through Postgres, and it doesn't need durability — a dropped tick
//     is corrected by the next one.
//
// On clock skew: ticks carry no timestamp, and drift is measured by comparing
// the host's reported position against the guest's own at the moment the tick
// lands. Comparing wall clocks across machines would need offset estimation and
// get it wrong when someone's clock is minutes off; this way the only error is
// network transit (tens of ms), which is inaudible.
//
// On correction: by seeking, not by trimming playback rate. Rate-trimming is
// gentler, but YouTube's setPlaybackRate only accepts discrete steps
// (0.25/0.5/…/2), so a 2% nudge silently snaps back to 1.0 — and YouTube is the
// bulk of the catalog. Seeking works identically on every source.
//
// On trust: the channel is PRIVATE, and the policies in supabase/schema.sql let
// only the room's host broadcast on it. That is what makes a tick or an 'ended'
// believable. Guests speak through listen_room_send(), a database function that
// stamps the caller's real user id on the message before relaying it.

import type { Track } from './types'
import { sb, currentUserId } from './supabase'
import { env } from './config'
import { cleanTrack } from './track'
import { randomBytes, uuid } from './id'
import type { RealtimeChannel } from '@supabase/supabase-js'

/** Where a shared room link points. Set per platform via configure(). */
export const webOrigin = () => env().webOrigin

export const roomUrl = (code: string) => `${webOrigin()}/listen/${code}`

/**
 * Ticks per second is overkill; once a second is plenty to hold sub-second sync.
 * Under the callers' 1s heartbeat on purpose: with the two equal, a timer firing
 * a hair early was throttled away and the next tick came two seconds later.
 */
const TICK_MS = 800
/**
 * How often the host re-stamps the room row. get_listen_room() treats a row
 * untouched for three minutes as ended, which is how a room whose host crashed
 * stops being offered.
 */
const SNAPSHOT_MS = 60_000
/** How long the host may be missing before guests are told it is over. */
const HOST_GONE_MS = 20_000
/**
 * Correct only past this much drift. Small enough to stay imperceptible
 * (a listener can't hear a shared song being ~1s apart), large enough that
 * normal jitter and YouTube's rebuffering don't trigger a seek storm.
 */
const DRIFT_TOLERANCE_SEC = 1.5
/** Never re-seek faster than this, however bad the drift looks. */
const MIN_SEEK_INTERVAL_MS = 3000

export interface RoomState {
  track: Track | null
  positionSec: number
  isPlaying: boolean
  /** Playback speed, 1 when the platform has no speed control. */
  rate?: number
}

export interface RoomMember {
  userId: string
  name: string
  isHost: boolean
}

export interface Room {
  code: string
  hostId: string
  hostName: string
  isHost: boolean
}

/** What a guest's player must expose for the engine to drive it. */
export interface GuestControls {
  playTrack: (track: Track) => void
  seek: (seconds: number) => void
  setPlaying: (playing: boolean) => void
  getPosition: () => number
  getTrackId: () => string | null
  isPlaying: () => boolean
  /** Match the host's speed. Without it a sped-up host is chased by seeking. */
  setRate?: (rate: number) => void
}

type TickPayload = Required<RoomState>

/**
 * Host state as it came off the wire, or null when it can't be trusted.
 *
 * The numbers matter as much as the track: a position goes on into a player's
 * seek(), which on mobile is a string injected into a WebView.
 */
export function parseTick(raw: unknown): TickPayload | null {
  const p = raw as Partial<Record<keyof TickPayload, unknown>> | null
  if (!p || typeof p !== 'object') return null
  const track = p.track == null ? null : cleanTrack(p.track)
  if (p.track != null && !track) return null
  const num = (v: unknown, fallback: number) =>
    typeof v === 'number' && Number.isFinite(v) ? v : fallback
  return {
    track,
    positionSec: Math.max(0, num(p.positionSec, 0)),
    isPlaying: p.isPlaying === true,
    rate: Math.min(4, Math.max(0.25, num(p.rate, 1))),
  }
}

// ----------------------------------------------------------- room events ---
//
// Everything social about a room — chat, reactions, song requests and votes —
// rides the same Realtime channel as the ticks, as extra broadcast events. None
// of it is kept: a room is ephemeral, and so is what is said in it.
//
// Requests are host-authoritative. A guest sends `request` / `vote` as an ask;
// the host folds it into its list and broadcasts the whole list back as
// `requests`. Guests render only what the host says, so two guests voting at
// once can't leave the room disagreeing about the order.

export type RoomEventName = 'chat' | 'react' | 'request' | 'vote' | 'requests'

const ROOM_EVENTS: RoomEventName[] = ['chat', 'react', 'request', 'vote', 'requests']

export interface ChatMessage {
  id: string
  userId: string
  name: string
  text: string
  at: number
}

export interface Reaction {
  userId: string
  name: string
  emoji: string
}

export interface SongRequest {
  id: string
  track: Track
  /** Who asked for it. */
  userId: string
  name: string
  /** User ids that voted for it — the requester counts as the first vote. */
  votes: string[]
}

/** The reactions a room offers. Incoming ones outside this set are dropped. */
export const REACTIONS = ['🔥', '❤️', '😂', '👏', '🎉', '😮']
/** The longest message, in characters. */
export const MAX_TEXT = 300
/** How many messages a listener keeps. */
export const MAX_CHAT = 200

/** Who sent this. A member is shown under the name they joined with, whatever a message says. */
export function senderOf(p: Record<string, unknown>, members: RoomMember[]) {
  const userId = String(p.userId || '')
  const name = members.find((m) => m.userId === userId)?.name
  return { userId, name: name ?? String(p.name || 'Listener').slice(0, 40) }
}

/** A chat message as it came off the wire, or null when there is nothing in it to show. */
export function parseChat(raw: unknown, members: RoomMember[]): ChatMessage | null {
  const p = (raw ?? {}) as Record<string, unknown>
  const from = senderOf(p, members)
  const text = String(p.text || '').trim().slice(0, MAX_TEXT)
  return text && from.userId ? { ...from, id: uuid(), text, at: Date.now() } : null
}

/** A reaction as it came off the wire, or null when it isn't one of ours. */
export function parseReaction(raw: unknown, members: RoomMember[]): Reaction | null {
  const p = (raw ?? {}) as Record<string, unknown>
  const emoji = String(p.emoji || '')
  return REACTIONS.includes(emoji) ? { ...senderOf(p, members), emoji } : null
}

type RoomEventHandler = (event: RoomEventName, payload: unknown) => void

/** The social half of a session, identical for host and guest. */
export interface RoomEvents {
  /** This user's id in the room, for attributing what they send. */
  userId: string
  /**
   * Send to everyone else. The sender does NOT receive its own event. Resolves
   * false when it could not be delivered.
   */
  send: (event: RoomEventName, payload: unknown) => Promise<boolean>
  /** For everything but 'requests', payload.userId is the verified sender. */
  onEvent: (cb: RoomEventHandler) => void
}

/** Wire the broadcast events on a channel. Must run before channel.subscribe(). */
function bindRoomEvents(channel: RealtimeChannel, code: string, userId: string): RoomEvents {
  let handler: RoomEventHandler | null = null
  for (const event of ROOM_EVENTS) {
    channel.on('broadcast', { event }, ({ payload }) => {
      // Relayed messages come back to their sender too, who has shown them already.
      if (event !== 'requests' && payload?.userId === userId) return
      handler?.(event, payload)
    })
  }
  return {
    userId,
    send: async (event, payload) => {
      try {
        // The request list is the host's own word, so it goes out like a tick.
        if (event === 'requests') return (await channel.send({ type: 'broadcast', event, payload })) === 'ok'
        const { error } = await sb()!.rpc('listen_room_send', {
          p_code: code,
          p_event: event,
          p_payload: payload,
        })
        return !error
      } catch {
        return false
      }
    },
    onEvent: (cb) => {
      handler = cb
    },
  }
}

/** The members of a room, host first known by id rather than by their own claim. */
function membersOf(channel: RealtimeChannel, hostId: string): RoomMember[] {
  const raw = channel.presenceState() as Record<string, Array<Record<string, unknown>>>
  return Object.entries(raw).map(([userId, metas]) => ({
    userId,
    name: String(metas?.[0]?.name || 'Listener').slice(0, 40),
    isHost: userId === hostId,
  }))
}

/** Subscribe, and announce this user every time the channel (re)joins. */
function enter(channel: RealtimeChannel, name: string, onDrop?: () => void): Promise<boolean> {
  return new Promise((resolve) => {
    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') void channel.track({ name })
      else onDrop?.()
      resolve(status === 'SUBSCRIBED')
    })
  })
}

async function openChannel(code: string, uid: string): Promise<RealtimeChannel> {
  // A private channel is authorised by the user's token, which the socket only
  // carries once it has been told to fetch it.
  await sb()!.realtime.setAuth()
  return sb()!.channel(`listen:${code}`, {
    config: { private: true, presence: { key: uid } },
  })
}

const rand = (n: number) => {
  // Link codes are the capability that guards a room, so they come from the
  // CSPRNG rather than Math.random. Ambiguous glyphs (0/O, 1/I/l) are omitted
  // so a code stays readable if someone reads one aloud.
  const alphabet = '23456789abcdefghjkmnpqrstuvwxyz'
  return Array.from(randomBytes(n), (b) => alphabet[b % alphabet.length]).join('')
}

export const newRoomCode = () => rand(8)

const cleanCode = (code: string) => code.trim().toLowerCase()

// ---------------------------------------------------------------- hosting ---

export interface HostSession extends RoomEvents {
  room: Room
  /**
   * Push the current player state. Cheap to call often: heartbeats are
   * throttled, while a new track or a play/pause goes out at once.
   */
  publish: (state: RoomState) => void
  /** Tear the room down and tell guests it's over. */
  close: () => Promise<void>
  /** Fires when the guest list changes. */
  onMembers: (cb: (members: RoomMember[]) => void) => void
}

export async function hostRoom(hostName: string): Promise<HostSession | null> {
  if (!sb()) return null
  const uid = await currentUserId()
  if (!uid) return null

  const code = newRoomCode()
  const room: Room = { code, hostId: uid, hostName, isHost: true }
  const rooms = () => sb()!.from('listen_rooms')

  // Sweep up rooms this user left behind by crashing or closing the app. Only
  // stale ones: another of their devices may be hosting right now.
  void rooms()
    .delete()
    .eq('host_id', uid)
    .lt('updated_at', new Date(Date.now() - 10 * 60_000).toISOString())
    .then(() => {})

  const { error } = await rooms().insert({
    code,
    host_id: uid,
    host_name: hostName,
    position_sec: 0,
    is_playing: false,
  })
  if (error) return null

  const channel = await openChannel(code, uid)

  let membersCb: ((m: RoomMember[]) => void) | null = null
  const readMembers = () => membersCb?.(membersOf(channel, uid))
  channel.on('presence', { event: 'sync' }, readMembers)
  const events = bindRoomEvents(channel, code, uid)

  // A link to a room nobody can be heard in is worse than no link.
  if (!(await enter(channel, hostName))) {
    void sb()!.removeChannel(channel)
    void rooms().delete().eq('code', code).then(() => {})
    return null
  }

  // Snapshot writes are debounced and only fire on meaningful change; ticks are
  // throttled. Together they keep a 1s heartbeat from becoming 1 write/sec.
  let lastTick = 0
  let lastSnapshot = 0
  let lastKey = ''
  let closed = false

  const publish = (state: RoomState) => {
    if (closed) return
    const now = Date.now()
    const payload: TickPayload = {
      track: state.track,
      positionSec: state.positionSec,
      isPlaying: state.isPlaying,
      rate: state.rate ?? 1,
    }
    const key = `${state.track?.id ?? ''}|${state.isPlaying}`
    const changed = key !== lastKey
    lastKey = key

    if (changed || now - lastTick >= TICK_MS) {
      lastTick = now
      channel.send({ type: 'broadcast', event: 'tick', payload }).catch(() => {})
    }

    // Only the things a late joiner needs go to Postgres, on change — and once a
    // minute, which is what marks the room as still alive.
    if (changed || now - lastSnapshot >= SNAPSHOT_MS) {
      lastSnapshot = now
      void rooms()
        .update({
          track: state.track,
          position_sec: state.positionSec,
          is_playing: state.isPlaying,
          // Postgres reads this as its own clock. The room's age is judged by
          // that one, and this device's may be minutes off.
          updated_at: 'now',
        })
        .eq('code', code)
        .then(() => {})
    }
  }

  // Everything goes out before anything is waited on: when the app is closing,
  // whatever comes after the first await never runs. A row that survives anyway
  // is swept up by the next hostRoom(), and reads as ended until then.
  const close = async () => {
    if (closed) return
    closed = true
    await Promise.allSettled([
      channel.send({ type: 'broadcast', event: 'ended', payload: {} }),
      rooms().delete().eq('code', code),
      sb()!.removeChannel(channel),
    ])
  }

  return {
    ...events,
    room,
    publish,
    close,
    onMembers: (cb) => {
      membersCb = cb
      readMembers()
    },
  }
}

// --------------------------------------------------------------- joining ---

export interface RoomPreview {
  code: string
  hostId: string
  hostName: string
  track: Track | null
  isPlaying: boolean
  /** Stale by design — see the join path. Only a starting point. */
  positionSec: number
}

/**
 * Look a room up by code without joining — this is what the web landing page
 * shows ("Alice is listening to X") before asking the visitor to open the app.
 * Readable signed-out, by design: the code is the capability. The table itself
 * is not readable, or every code in it would be there for the taking.
 */
export async function peekRoom(roomCode: string): Promise<RoomPreview | null> {
  const code = cleanCode(roomCode)
  if (!sb() || !code) return null
  try {
    const { data, error } = await sb()!.rpc('get_listen_room', { p_code: code })
    if (error || !data) return null
    const r = data as Record<string, unknown>
    return {
      code,
      hostId: String(r.host_id),
      hostName: String(r.host_name || 'Someone').slice(0, 40),
      track: cleanTrack(r.track),
      isPlaying: !!r.is_playing,
      positionSec: Number(r.position_sec) || 0,
    }
  } catch {
    return null
  }
}

/** True only when the answer is certain, not when it couldn't be asked. */
async function roomClosed(code: string): Promise<boolean> {
  try {
    const { data, error } = await sb()!.rpc('get_listen_room', { p_code: code })
    return !error && !data
  } catch {
    return false
  }
}

export interface GuestSession extends RoomEvents {
  room: Room
  leave: () => Promise<void>
  onMembers: (cb: (members: RoomMember[]) => void) => void
  /** Host closed the room, or it vanished. Fires once. */
  onEnded: (cb: () => void) => void
  /**
   * What the host is on, whenever the track or play state changes. A null track
   * while playing means a file on the host's own machine, which can't be shared.
   */
  onHostState: (cb: (state: RoomState) => void) => void
}

export async function joinRoom(
  roomCode: string,
  guestName: string,
  controls: GuestControls,
): Promise<GuestSession | null> {
  if (!sb()) return null
  const uid = await currentUserId()
  if (!uid) return null

  const snapshot = await peekRoom(roomCode)
  if (!snapshot) return null
  const { code, hostId, hostName } = snapshot
  const room: Room = { code, hostId, hostName, isHost: false }

  let lastSeekAt = 0
  let live = true
  /** Nothing but the stale snapshot has been heard until this is true. */
  let heardHost = false
  let hostGone: ReturnType<typeof setTimeout> | null = null
  let endedCb: (() => void) | null = null
  let hostStateCb: ((state: RoomState) => void) | null = null
  let hostStateKey = ''
  let membersCb: ((m: RoomMember[]) => void) | null = null
  /** Most recent host state, so a delayed seek lands on a fresh position. */
  let latest: TickPayload | null = null
  /** Armed while a newly-loaded track is still being seeked into place. */
  // ReturnType, not number: the DOM's setTimeout returns a number but React
  // Native's returns a Timeout object, and this file is shared by both.
  let loadSeek: ReturnType<typeof setTimeout> | null = null

  /**
   * The whole sync loop. Called per tick, and once with the snapshot on join.
   *
   * Order matters: load the track before correcting position, because a track
   * change resets position to 0 and any seek issued first would be discarded.
   */
  const apply = (state: TickPayload) => {
    if (!live) return
    latest = state
    const key = `${state.track?.id ?? ''}|${state.isPlaying}`
    if (key !== hostStateKey) {
      hostStateKey = key
      hostStateCb?.(state)
    }

    // Nothing here to follow: silence, not whatever was playing before.
    if (!state.track) {
      if (controls.isPlaying()) controls.setPlaying(false)
      return
    }

    // A host parked on a finished song still reports it as playing. Starting it
    // here would only run into the end again, over and over.
    const { duration } = state.track
    const over = duration > 0 && state.positionSec > duration - 2
    const loaded = controls.getTrackId() === state.track.id
    if (over && !(loaded && controls.isPlaying())) return

    if (!loaded) {
      // Loading always starts playback, so while the host is paused there is
      // nothing to load yet — just stop what is playing here.
      if (!state.isPlaying) {
        if (controls.isPlaying()) controls.setPlaying(false)
        return
      }
      controls.playTrack(state.track)
      controls.setRate?.(state.rate)
      // Sources need a beat before they'll accept a seek — YouTube silently
      // drops seekTo() issued before the video is cued. Seek against `latest`
      // rather than this tick's position: loading can outlast a tick or two,
      // and jumping to where the host was a second ago just starts us behind.
      if (loadSeek) clearTimeout(loadSeek)
      loadSeek = setTimeout(() => {
        loadSeek = null
        if (!live) return
        const now = latest ?? state
        controls.seek(now.positionSec)
        if (!now.isPlaying) controls.setPlaying(false)
        // The snapshot's position can be minutes old. Leave the seek limit
        // unarmed after using it, so the first real tick corrects at once.
        if (heardHost) lastSeekAt = Date.now()
      }, 800)
      return
    }

    // Don't fight the load-seek that's still pending.
    if (loadSeek) return

    controls.setRate?.(state.rate)
    if (controls.isPlaying() !== state.isPlaying) controls.setPlaying(state.isPlaying)

    // Only chase position while playing — a paused host isn't moving, and
    // correcting against a frozen clock just fights the listener.
    if (!state.isPlaying) return

    const drift = state.positionSec - controls.getPosition()
    const now = Date.now()
    if (Math.abs(drift) > DRIFT_TOLERANCE_SEC && now - lastSeekAt > MIN_SEEK_INTERVAL_MS) {
      lastSeekAt = now
      controls.seek(state.positionSec)
    }
  }

  const channel = await openChannel(code, uid)

  const stop = () => {
    live = false
    if (loadSeek) clearTimeout(loadSeek)
    if (hostGone) clearTimeout(hostGone)
  }
  const ended = () => {
    if (!live) return
    stop()
    endedCb?.()
  }
  // This device lost the channel. The room may have been closed meanwhile, and
  // then nobody is left to say so: a closed room can't be joined again.
  const dropped = () => {
    if (live) hostGone ??= setTimeout(async () => {
      hostGone = null
      if (await roomClosed(code)) ended()
      else dropped()
    }, HOST_GONE_MS)
  }
  const hostHere = () => {
    if (hostGone) clearTimeout(hostGone)
    hostGone = null
  }

  channel.on('broadcast', { event: 'tick' }, ({ payload }) => {
    const state = parseTick(payload)
    if (!state) return
    heardHost = true
    hostHere()
    apply(state)
  })
  channel.on('broadcast', { event: 'ended' }, ended)
  channel.on('presence', { event: 'sync' }, () => {
    const members = membersOf(channel, hostId)
    membersCb?.(members)
    if (members.some((m) => m.isHost)) hostHere()
    // A dropped connection usually comes back, so give it a moment.
    else if (live) hostGone ??= setTimeout(ended, HOST_GONE_MS)
  })

  const events = bindRoomEvents(channel, code, uid)

  if (!(await enter(channel, guestName, dropped))) {
    stop()
    void sb()!.removeChannel(channel)
    return null
  }

  // Start from the snapshot so there's no silent gap until the first tick. Its
  // position is stale by design (the row is only rewritten on track/play
  // changes, not every second) — it just gets the right track loading. The
  // 800ms load-seek above then reads `latest`, which by then is the first real
  // tick, so playback lands on the host's true position rather than this one.
  if (snapshot.track && !heardHost) {
    apply({
      track: snapshot.track,
      positionSec: snapshot.positionSec,
      isPlaying: snapshot.isPlaying,
      rate: 1,
    })
  }

  return {
    ...events,
    room,
    leave: async () => {
      stop()
      try {
        await sb()!.removeChannel(channel)
      } catch {
        /* noop */
      }
    },
    onMembers: (cb) => {
      membersCb = cb
      cb(membersOf(channel, hostId))
    },
    onEnded: (cb) => {
      endedCb = cb
    },
    onHostState: (cb) => {
      hostStateCb = cb
      if (latest) cb(latest)
    },
  }
}
