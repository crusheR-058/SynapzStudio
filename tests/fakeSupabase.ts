import { setSupabase } from '../core/supabase'

/** One finished query: its table (or function), and every builder call made on it. */
export interface Query {
  table: string
  calls: Record<string, unknown[]>
}
export type Reply = { data?: unknown; error?: { code?: string; message?: string } | null; status?: number }

export const OFFLINE: Reply = { data: null, error: { message: 'Failed to fetch' }, status: 0 }

/** Stand in for the Supabase client: `answer` gets each query as it is awaited. */
export function fakeSupabase(uid: () => string | null, answer: (q: Query) => Reply | Promise<Reply>, extra = {}) {
  const query = (table: string, first: Record<string, unknown[]> = {}) => {
    const q: Query = { table, calls: first }
    const builder: unknown = new Proxy(
      {},
      {
        get: (_, name: string) =>
          name === 'then'
            ? (ok: (r: Reply) => unknown, fail: (e: unknown) => unknown) =>
                Promise.resolve(answer(q))
                  .then((r) => ({ data: null, error: null, status: 200, ...r }))
                  .then(ok, fail)
            : (...args: unknown[]) => {
                q.calls[name] = args
                return builder
              },
      },
    )
    return builder
  }
  setSupabase({
    auth: { getSession: async () => ({ data: { session: uid() ? { user: { id: uid() } } : null } }) },
    from: (table: string) => query(table),
    rpc: (name: string, args: unknown) => query(name, { rpc: [args] }),
    ...extra,
  } as never)
}

export const song = (id: string) => ({
  id: `song-${id}`,
  source: 'youtube' as const,
  title: `Song ${id}`,
  artist: 'Someone',
  artistHandle: '',
  artwork: '',
  artworkLarge: '',
  duration: 200,
  streamUrl: '',
})
