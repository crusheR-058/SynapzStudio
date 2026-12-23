import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { setSupabase, supabaseEnabled as coreEnabled } from '../../core/supabase'
import { configure } from '../../core/config'
import { setStorage } from '../../core/storage'

/**
 * Supabase client for the WEB and DESKTOP builds — the app's cloud backend
 * (auth + Postgres with Row-Level Security). Created only when the project is
 * configured via env vars, so the app keeps working (as a guest) until then.
 *
 *   VITE_SUPABASE_URL       e.g. https://abcd1234.supabase.co
 *   VITE_SUPABASE_ANON_KEY  the public "anon" key (safe to expose; RLS protects data)
 *
 * This file is the platform half of the split: core/ never reads env or builds
 * a client, because mobile needs different options (AsyncStorage persistence,
 * detectSessionInUrl: false). Each platform constructs its own and registers it.
 */
const url = ((import.meta as any).env?.VITE_SUPABASE_URL as string) || ''
const anon = ((import.meta as any).env?.VITE_SUPABASE_ANON_KEY as string) || ''

// The realtime client hangs up on pagehide, in a listener it adds when it is made.
// Announced here, ahead of that, a hosted room can still say it is over.
globalThis.window?.addEventListener('pagehide', () =>
  window.dispatchEvent(new Event('synapz:leaving')),
)

/** Supabase's own default name, spelled out because endSession() needs it. */
const SESSION_KEY = url && `sb-${new URL(url).hostname.split('.')[0]}-auth-token`

export const supabase: SupabaseClient | null =
  url && anon
    ? createClient(url, anon, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true, // completes the OAuth redirect on return
          // The default flow takes a session straight from the address, so a
          // crafted link could sign a visitor into someone else's account.
          flowType: 'pkce',
          storageKey: SESSION_KEY,
        },
      })
    : null

/**
 * Sign out on this device only, whatever the network does. signOut() by itself
 * keeps the stored session when its request fails, and the next person at this
 * computer would be signed back in. So it is dropped here before anything else.
 */
export async function endSession(): Promise<void> {
  if (!supabase) return
  let token = ''
  try {
    const saved = localStorage.getItem(SESSION_KEY)
    localStorage.removeItem(SESSION_KEY)
    token = JSON.parse(saved || '{}').access_token || ''
  } catch {
    /* storage blocked: the session was only ever in memory */
  }
  await Promise.allSettled([
    supabase.auth.signOut({ scope: 'local' }), // clears the rest, tells other tabs
    token && supabase.auth.admin.signOut(token, 'local'), // ends it on the server
  ])
}

// Hand core its dependencies. Both run at module scope, and every core consumer
// reads them inside a function, so anything imported later sees them set.
setSupabase(supabase)
configure({
  apiBase: ((import.meta as any).env?.VITE_API_BASE as string) || '',
  webOrigin: ((import.meta as any).env?.VITE_WEB_ORIGIN as string) || '',
  youtubeKey: ((import.meta as any).env?.VITE_YOUTUBE_API_KEY as string) || '',
  // The desktop app bundles the yt-dlp helper; hosted web has the serverless
  // proxy. Both answer /yt/search, so it is available either way.
  hasSearchProxy: true,
})

// Persistent KV for core — this is what keeps the YouTube search cache across
// reloads. Guarded because private mode and storage quotas make it throw.
setStorage({
  get: (k) => {
    try {
      return localStorage.getItem(k)
    } catch {
      return null
    }
  },
  set: (k, v) => {
    try {
      localStorage.setItem(k, v)
    } catch {
      /* quota or private mode — caching is best-effort */
    }
  },
  remove: (k) => {
    try {
      localStorage.removeItem(k)
    } catch {
      /* ignore */
    }
  },
})

export const supabaseEnabled = coreEnabled()
