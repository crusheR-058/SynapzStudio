// Which page the website opens on: the landing page or the player.

// Share links to the player live at "/" too. Anything else in the query is only
// tracking that other sites add to a link (fbclid, utm_source).
const PLAYER_QUERIES = ['pl', 'friend', 'code', 'error']

/**
 * "/" greets people who have never opened the player in this browser, and is the
 * player for everyone else. /welcome is always the landing page, /app never is.
 */
export function showsLanding(pathname: string, search: string, storedKeys: string[]): boolean {
  if (pathname === '/welcome') return true
  const query = new URLSearchParams(search)
  return (
    pathname === '/' &&
    !PLAYER_QUERIES.some((q) => query.has(q)) &&
    !storedKeys.some((k) => k.startsWith('synapz'))
  )
}
