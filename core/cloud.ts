import type { SupabaseClient } from '@supabase/supabase-js'
import { sb, currentUserId } from './supabase'
import { cleanTrack, cleanTracks } from './track'
import type { Track } from './types'

/**
 * Cloud data layer (Supabase). Nothing here throws except where noted, so a
 * network problem never breaks playback — but every call says whether it
 * worked. A failed read is `null`, never an empty list: callers replace what
 * they hold with what they get, and "could not ask" must not erase a library.
 *
 * All writes set user_id = the signed-in user; Row-Level Security enforces that
 * a user can only touch their own rows. It also answers a request made without a
 * session with "no rows", not an error — so reads check for one first.
 */

/**
 * - `ok`        stored
 * - `retry`     not stored, but may work later (offline, expired token, 5xx)
 * - `rejected`  not stored and never will be (not allowed, no longer exists)
 */
export type WriteResult = 'ok' | 'retry' | 'rejected'

type Reply = { error: { code?: string; message?: string } | null; status?: number }

function outcome({ error, status = 0 }: Reply): WriteResult {
  if (!error) return 'ok'
  // Status 0 is supabase-js reporting that the request never got an answer.
  return status === 0 || status === 401 || status === 408 || status === 429 || status >= 500
    ? 'retry'
    : 'rejected'
}

async function write(run: (c: SupabaseClient, uid: string) => PromiseLike<Reply>): Promise<WriteResult> {
  const c = sb()
  if (!c) return 'rejected'
  const id = await currentUserId()
  if (!id) return 'retry'
  try {
    return outcome(await run(c, id))
  } catch {
    return 'retry'
  }
}

// PostgREST's "no such function": the database hasn't had the current
// supabase/schema.sql run on it yet.
// shortcut: the callers fall back to the old direct queries; drop the fallbacks
// once every deployment has run the new schema.
const isMissingFunction = (e: Reply['error']) => e?.code === 'PGRST202'

const PAGE = 1000 // PostgREST's default max-rows; page rather than assume more

/** Every row of a query, or null if any page failed. */
async function allRows<T>(
  page: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>,
): Promise<T[] | null> {
  const out: T[] = []
  try {
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await page(from, from + PAGE - 1)
      if (error || !data) return null
      out.push(...(data as T[]))
      if (data.length < PAGE) return out
    }
  } catch {
    return null
  }
}

const chunks = <T>(list: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size))

/* --------------------------------------------------------------- likes --- */

/** Newest first. Null when the list could not be read. */
export async function cloudFetchLikes(): Promise<Track[] | null> {
  const c = sb()
  if (!c || !(await currentUserId())) return null
  const rows = await allRows<{ track: unknown }>((from, to) =>
    c
      .from('liked_tracks')
      .select('track')
      .order('added_at', { ascending: false })
      .order('track_id')
      .range(from, to),
  )
  return rows && cleanTracks(rows.map((r) => r.track))
}

/**
 * Add likes. The first track is the newest: rows are stamped a millisecond
 * apart so a batch comes back in the order it was given.
 */
export async function cloudAddLikes(tracks: Track[]): Promise<WriteResult> {
  if (!tracks.length) return 'ok'
  const now = Date.now()
  let result: WriteResult = 'ok'
  for (const [n, part] of chunks(tracks, 500).entries()) {
    result = await write((c, uid) =>
      c.from('liked_tracks').upsert(
        part.map((t, i) => ({
          user_id: uid,
          track_id: t.id,
          track: t,
          added_at: new Date(now - n * 500 - i).toISOString(),
        })),
        // Already liked elsewhere: keep that row and its place in the list.
        { onConflict: 'user_id,track_id', ignoreDuplicates: true },
      ),
    )
    if (result !== 'ok') return result
  }
  return result
}

export async function cloudRemoveLikes(trackIds: string[]): Promise<WriteResult> {
  for (const part of chunks(trackIds, 100)) {
    const r = await write((c, uid) =>
      c.from('liked_tracks').delete().eq('user_id', uid).in('track_id', part),
    )
    if (r !== 'ok') return r
  }
  return 'ok'
}

/* ------------------------------------------------------------- history --- */

/** Recent unique tracks from cloud play history, newest first. Null on failure. */
export async function cloudFetchHistory(limit = 40): Promise<Track[] | null> {
  const c = sb()
  if (!c || !(await currentUserId())) return null
  try {
    const { data, error } = await c
      .from('play_history')
      .select('track, played_at')
      .order('played_at', { ascending: false })
      .limit(250)
    if (error || !data) return null
    const byId = new Map<string, Track>()
    for (const t of cleanTracks(data.map((r) => r.track))) if (!byId.has(t.id)) byId.set(t.id, t)
    return [...byId.values()].slice(0, limit)
  } catch {
    return null
  }
}

/** One play, with when it happened — the raw material for the listening recap. */
export interface PlayEvent {
  track: Track
  at: number // epoch ms
}

/**
 * Raw play events since `sinceMs`, newest first. Unlike cloudFetchHistory this
 * keeps repeats — a recap needs to know a song was played forty times, not just
 * that it was played. Capped, because an all-time query on a heavy account
 * would otherwise pull tens of thousands of jsonb rows into the browser.
 *
 * `complete` is false when a page failed and `events` is only what arrived
 * before it — worth showing, not worth caching.
 */
export async function cloudFetchPlayEvents(
  sinceMs = 0,
  limit = 5000,
): Promise<{ events: PlayEvent[]; complete: boolean }> {
  const c = sb()
  const events: PlayEvent[] = []
  if (!c || !(await currentUserId())) return { events, complete: false }
  try {
    for (let from = 0; from < limit; from += PAGE) {
      let q = c
        .from('play_history')
        .select('track, played_at')
        .order('played_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, Math.min(limit, from + PAGE) - 1)
      if (sinceMs > 0) q = q.gte('played_at', new Date(sinceMs).toISOString())
      const { data, error } = await q
      if (error || !data) return { events, complete: false }
      for (const r of data as { track: unknown; played_at: string }[]) {
        const track = cleanTrack(r.track)
        if (track) events.push({ track, at: Date.parse(r.played_at) || 0 })
      }
      if (data.length < PAGE) break
    }
    return { events, complete: true }
  } catch {
    return { events, complete: false }
  }
}

export const cloudRecordPlay = (track: Track): Promise<WriteResult> =>
  write((c, uid) => c.from('play_history').insert({ user_id: uid, track_id: track.id, track }))

/* ----------------------------------------------------------- playlists --- */

export interface CloudPlaylist {
  id: string
  name: string
  description: string | null
  updated_at: string
  is_public: boolean
  is_collaborative: boolean
}

/**
 * The signed-in user's own playlists with their songs, most recently changed
 * first. Null when any part could not be read.
 *
 * The owner filter is not redundant with RLS: a policy decides what a query MAY
 * return, and "mine" is a narrower question than "readable by me".
 */
export async function cloudFetchPlaylists(): Promise<(CloudPlaylist & { tracks: Track[] })[] | null> {
  const c = sb()
  const uid = await currentUserId()
  if (!c || !uid) return null
  const lists = await allRows<CloudPlaylist>((from, to) =>
    c
      .from('playlists')
      .select('id,name,description,updated_at,is_public,is_collaborative')
      .eq('user_id', uid)
      .order('updated_at', { ascending: false })
      .order('id')
      .range(from, to),
  )
  if (!lists) return null

  const songs = new Map<string, unknown[]>(lists.map((p) => [p.id, []]))
  for (const ids of chunks([...songs.keys()], 80)) {
    const rows = await allRows<{ playlist_id: string; track: unknown }>((from, to) =>
      c
        .from('playlist_tracks')
        .select('playlist_id,track')
        .in('playlist_id', ids)
        .order('playlist_id')
        .order('position')
        .order('id')
        .range(from, to),
    )
    if (!rows) return null
    for (const r of rows) songs.get(r.playlist_id)?.push(r.track)
  }
  return lists.map((p) => ({ ...p, tracks: cleanTracks(songs.get(p.id)) }))
}

export interface SharedPlaylist {
  playlist: CloudPlaylist & { is_owner: boolean }
  tracks: Track[]
}

/**
 * Open a shared playlist by id — works for anyone, even signed out. Null means
 * it is private or gone; THROWS when the answer could not be fetched, so the
 * two can be told apart.
 */
export async function cloudFetchPublicPlaylist(playlistId: string): Promise<SharedPlaylist | null> {
  const c = sb()
  if (!c) return null
  const { data, error } = await c.rpc('get_shared_playlist', { p_id: playlistId })
  if (error) {
    if (isMissingFunction(error)) return legacyPublicPlaylist(c, playlistId)
    // 22P02: the id in the link isn't a uuid, so there is no such playlist.
    if (error.code === '22P02') return null
    throw new Error(error.message)
  }
  if (!data) return null
  const d = data as { playlist: SharedPlaylist['playlist']; tracks: unknown }
  return { playlist: d.playlist, tracks: cleanTracks(d.tracks) }
}

async function legacyPublicPlaylist(c: SupabaseClient, id: string): Promise<SharedPlaylist | null> {
  const { data: p, error } = await c
    .from('playlists')
    .select('id,name,description,updated_at,is_public,is_collaborative,user_id')
    .eq('id', id)
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!p) return null
  const rows = await allRows<{ track: unknown }>((from, to) =>
    c.from('playlist_tracks').select('track').eq('playlist_id', id).order('position').order('id').range(from, to),
  )
  if (!rows) throw new Error('Could not load the songs')
  const { user_id, ...playlist } = p
  return {
    playlist: { ...playlist, is_owner: user_id === (await currentUserId()) },
    tracks: cleanTracks(rows.map((r) => r.track)),
  }
}

/** The caller picks the id (see uuid()), so sending this twice is harmless. */
export const cloudCreatePlaylist = (id: string, name: string): Promise<WriteResult> =>
  write((c, uid) =>
    c
      .from('playlists')
      .upsert({ id, user_id: uid, name: cleanName(name) }, { onConflict: 'id', ignoreDuplicates: true }),
  )

export const cloudDeletePlaylist = (id: string): Promise<WriteResult> =>
  write((c, uid) => c.from('playlists').delete().eq('id', id).eq('user_id', uid))

export const cloudRenamePlaylist = (id: string, name: string): Promise<WriteResult> =>
  updatePlaylist(id, { name: cleanName(name) })

/** Toggle a playlist's share flags (owner only — enforced by RLS). */
export const cloudSetPlaylistShare = (
  id: string,
  patch: { is_public?: boolean; is_collaborative?: boolean },
): Promise<WriteResult> => updatePlaylist(id, patch)

const cleanName = (name: string) => name.trim().slice(0, 80) || 'New playlist'

const updatePlaylist = (id: string, patch: object): Promise<WriteResult> =>
  write((c, uid) =>
    c
      .from('playlists')
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('user_id', uid),
  )

/**
 * Append songs, in order, to a playlist you own or a collaborative one. Songs it
 * already holds are skipped. The database assigns the positions, so two people
 * adding at once can't collide.
 */
export async function cloudAddToPlaylist(playlistId: string, tracks: Track[]): Promise<WriteResult> {
  for (const part of chunks(tracks, 200)) {
    const r = await write(async (c, uid) => {
      const reply = await c.rpc('add_playlist_tracks', { p_id: playlistId, p_tracks: part })
      return isMissingFunction(reply.error) ? legacyAddTracks(c, uid, playlistId, part) : reply
    })
    if (r !== 'ok') return r
  }
  return 'ok'
}

async function legacyAddTracks(
  c: SupabaseClient,
  uid: string,
  playlistId: string,
  tracks: Track[],
): Promise<Reply> {
  const have = await allRows<{ track_id: string; position: number }>((from, to) =>
    c
      .from('playlist_tracks')
      .select('track_id,position')
      .eq('playlist_id', playlistId)
      .order('position', { ascending: false })
      .order('id')
      .range(from, to),
  )
  if (!have) return { error: { message: 'Could not read the playlist' }, status: 0 }
  const seen = new Set(have.map((r) => r.track_id))
  const start = have.length ? have[0].position + 1 : 0
  const rows = tracks
    .filter((t) => !seen.has(t.id) && seen.add(t.id))
    .map((t, i) => ({ playlist_id: playlistId, user_id: uid, track_id: t.id, track: t, position: start + i }))
  return rows.length ? c.from('playlist_tracks').insert(rows) : { error: null }
}

export const cloudRemoveFromPlaylist = (playlistId: string, trackId: string): Promise<WriteResult> =>
  write((c) => c.from('playlist_tracks').delete().eq('playlist_id', playlistId).eq('track_id', trackId))
