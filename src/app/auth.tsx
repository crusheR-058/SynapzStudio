import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { endSession, supabase, supabaseEnabled } from '../lib/supabase'
import { clearActivity } from '../../core/social'
import { sendUnsent } from '../../core/unsent'
import type { User } from '../lib/api'

type AuthMode = 'login' | 'signup'

interface AuthValue {
  user: User | null
  /**
   * Certain that nobody is signed in. No user alone can also mean the saved
   * session is waiting for a connection to renew it.
   */
  signedOut: boolean
  loading: boolean
  loginWithGoogle: () => Promise<void>
  logout: () => Promise<void>
  /** Throws when the name could not be saved. */
  rename: (name: string) => Promise<void>
  googleEnabled: boolean
  // Auth modal (sign-in / sign-up popup rendered inside the window)
  authOpen: boolean
  authMode: AuthMode
  /** Why the sign-in just returned from failed. The modal opens to show it. */
  authError: string | null
  openAuth: (mode?: AuthMode) => void
  closeAuth: () => void
}

const AuthContext = createContext<AuthValue | null>(null)

// Desktop shell bridge (present only inside the Electron app).
interface DesktopBridge {
  isDesktop?: boolean
  openOAuth?: (url: string) => void
  consumePendingOAuth?: () => Promise<string | null>
  onOAuthCallback?: (cb: (url: string) => void) => () => void
}
const desktop = (): DesktopBridge | undefined =>
  (window as unknown as { synapz?: DesktopBridge }).synapz

// Complete a Supabase session from an OAuth deep-link callback URL (?code=).
// Used by the desktop (Electron) synapz:// deep-link flow. Any page can open such
// a link, so tokens in one are never taken: a code only works with the verifier
// this window stored when it started the sign-in.
async function completeOAuth(sb: SupabaseClient, callbackUrl: string) {
  const q = new URL(callbackUrl).searchParams
  const code = q.get('code')
  if (code) {
    const { error } = await sb.auth.exchangeCodeForSession(code)
    if (error) throw error
  } else if (q.has('error')) {
    throw new Error(q.get('error_description') || q.get('error')!)
  }
}

const RETURN_KEY = 'synapz:signInReturn'

// Google only ever sends people back to the bare origin, so the shared playlist,
// friend invite or session link they had open is put back here. It runs as this
// module loads, before anything reads the address. The sign-in code stays for the
// Supabase client, which removes it once used; a reported error is dropped.
function restoreLink() {
  try {
    const saved = sessionStorage.getItem(RETURN_KEY)
    sessionStorage.removeItem(RETURN_KEY)
    const here = new URL(window.location.href)
    const code = here.searchParams.get('code')
    if (!code && !here.searchParams.has('error')) return
    const link = new URL(saved || '/', here.origin)
    link.searchParams.delete('code')
    if (code) link.searchParams.set('code', code)
    window.history.replaceState(null, '', link)
  } catch {
    /* storage blocked — they land on Home */
  }
}
restoreLink()

// Map a Supabase session into the app's lightweight User shape.
function mapUser(session: Session | null): User | null {
  const u = session?.user
  if (!u) return null
  const m = (u.user_metadata || {}) as Record<string, string>
  return {
    id: u.id,
    // full_name is Google's, and rewritten at every sign-in; see rename().
    name: m.display_name || m.full_name || m.name || (u.email ? u.email.split('@')[0] : 'Listener'),
    email: u.email || '',
    picture: m.avatar_url || m.picture || '',
    provider: (u.app_metadata?.provider as string) || 'google',
    createdAt: u.created_at ? new Date(u.created_at).getTime() : null,
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [certain, setCertain] = useState(false)
  const [loading, setLoading] = useState(true)
  const [authOpen, setAuthOpen] = useState(false)
  const [authMode, setAuthMode] = useState<AuthMode>('login')
  const [authError, setAuthError] = useState<string | null>(null)

  const signInFailed = useCallback((err: unknown) => {
    console.error('Sign-in failed', err)
    // Not the reason itself: it can come out of a link anyone could have made.
    setAuthError('Google sign-in didn’t finish. Please try again.')
    setAuthOpen(true)
  }, [])

  useEffect(() => {
    if (!supabase) {
      setLoading(false)
      return
    }
    // Offline with an expired session, the client keeps retrying for half a
    // minute. Listening needs no account, so carry on as a guest meanwhile.
    const giveUp = window.setTimeout(() => setLoading(false), 2000)
    // Only a failed return from Google makes this report an error.
    supabase.auth.initialize().then(({ error }) => error && signInFailed(error))
    supabase.auth.getSession().then(({ data, error }) => {
      setUser(mapUser(data.session))
      if (!error) setCertain(true)
      setLoading(false)
    })
    // Fires on sign-in (incl. completing the OAuth redirect), sign-out, refresh.
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(mapUser(session))
      if (session || event === 'SIGNED_OUT') setCertain(true)
      setLoading(false)
    })
    return () => {
      window.clearTimeout(giveUp)
      sub.subscription.unsubscribe()
    }
  }, [signInFailed])

  // Desktop only: complete sign-in when the synapz:// OAuth deep link comes back
  // from the system browser.
  useEffect(() => {
    const sb = supabase
    const bridge = desktop()
    if (!sb || !bridge?.isDesktop) return
    const finish = (url: string) => void completeOAuth(sb, url).catch(signInFailed)
    const off = bridge.onOAuthCallback?.(finish)
    // Cold start: pick up a deep link that arrived before this listener mounted.
    bridge.consumePendingOAuth?.().then((u) => {
      if (u) finish(u)
    })
    return off
  }, [signInFailed])

  // Auto-close the sign-in popup the moment a session exists.
  useEffect(() => {
    if (user) setAuthOpen(false)
  }, [user])

  const openAuth = useCallback((mode: AuthMode = 'login') => {
    setAuthError(null)
    setAuthMode(mode)
    setAuthOpen(true)
  }, [])
  const closeAuth = useCallback(() => setAuthOpen(false), [])

  const loginWithGoogle = useCallback(async () => {
    if (!supabase) return
    setAuthError(null)
    const bridge = desktop()
    if (bridge?.isDesktop && bridge.openOAuth) {
      // Desktop: don't sign in inside the app window (Google blocks embedded
      // browsers). Get the provider URL, open it in the user's real browser, and
      // let the synapz:// deep link bring the session back (handled in the effect).
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: 'synapz://auth-callback', skipBrowserRedirect: true },
      })
      if (error) throw error
      if (data?.url) bridge.openOAuth(data.url)
      return
    }
    try {
      sessionStorage.setItem(RETURN_KEY, window.location.pathname + window.location.search)
    } catch {
      /* storage blocked — signing in still works, see restoreLink() */
    }
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    })
    // signInWithOAuth resolves with { error } rather than throwing; propagate it
    // so the caller can show feedback instead of the click doing nothing.
    if (error) throw error
    // Browser navigates to Google; on return, onAuthStateChange sets the user.
  }, [])

  const logout = useCallback(async () => {
    if (!supabase) return
    if (
      (await sendUnsent()) &&
      !window.confirm(
        'Some changes to your songs and playlists aren’t saved to your account yet, and logging out loses them. Log out anyway?',
      )
    )
      return
    setUser(null)
    // Taking down what friends see still needs the session, as does closing a
    // hosted room, which starts as the user goes. So the session itself ends last,
    // but a dead connection doesn't get to hold it.
    await Promise.race([clearActivity(), new Promise((r) => setTimeout(r, 2000))])
    await endSession()
  }, [])

  const rename = useCallback(
    async (name: string) => {
      if (!supabase || !user) return
      const clean = name.trim().slice(0, 60)
      if (!clean) return
      const { error } = await supabase.auth.updateUser({ data: { display_name: clean } })
      if (error) throw error
      await supabase.from('profiles').update({ name: clean }).eq('id', user.id)
      setUser({ ...user, name: clean })
    },
    [user],
  )

  const value: AuthValue = {
    user,
    signedOut: certain && !user,
    loading,
    loginWithGoogle,
    logout,
    rename,
    googleEnabled: supabaseEnabled,
    authOpen,
    authMode,
    authError,
    openAuth,
    closeAuth,
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
