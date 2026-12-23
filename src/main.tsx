import { createRoot } from 'react-dom/client'
import { Analytics } from '@vercel/analytics/react'
import App from './app/App'
import Landing from './app/Landing'
import { ErrorBoundary } from './app/ErrorBoundary'
import './styles/fonts.css'
import './styles/theme.css'
import './styles/app.css'
import './styles/landing.css'
import { showsLanding } from './lib/entry'
import { registerServiceWorker } from './lib/pwa'

// In the desktop app, fill the OS window instead of the centered
// "floating card" (which leaves big side margins when maximized). Web is unchanged.
const isDesktopShell = !!(window as unknown as { synapz?: { isDesktop?: boolean } }).synapz
  ?.isDesktop
if (isDesktopShell) {
  document.documentElement.classList.add('is-desktop')
}

/** Decided once per page load: the ways from one to the other are ordinary links. */
function onLanding(): boolean {
  if (isDesktopShell) return false
  const { pathname, search } = window.location
  let keys: string[] = []
  try {
    keys = Object.keys(localStorage)
    // From here on "/" is this browser's player.
    if (!showsLanding(pathname, search, keys)) localStorage.setItem('synapz:visited', '1')
  } catch {
    /* storage is blocked: /app still opens the player */
  }
  return showsLanding(pathname, search, keys)
}

registerServiceWorker()

createRoot(document.getElementById('root')!).render(
  <>
    <ErrorBoundary>
      {onLanding() ? <Landing /> : <App />}
    </ErrorBoundary>
    {/* Vercel's script only exists on the hosted site. In the desktop app the
        request falls through to the local server's page fallback, comes back
        as HTML, and logs a syntax error on every launch. */}
    {!isDesktopShell && (
      // Links carry names, friend ids and room codes: count the kind of page only.
      <Analytics
        beforeSend={(e) => ({ ...e, url: e.url.replace(/^(\w+:\/\/[^/]+\/[^/?#]*).*/, '$1') })}
      />
    )}
  </>,
)
