// YouTube search proxy for clients without the yt-dlp helper (hosted web).
// Calls the YouTube Data API server-side and returns the SAME shape the yt-dlp
// helper returns ({ id, title, uploader, duration, views, thumb }) so the client's
// mapLocal() is unchanged. Reachable at /yt/search via a rewrite in vercel.json.

const API = 'https://www.googleapis.com/youtube/v3'

function iso8601ToSec(d) {
  const m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(d || '')
  if (!m) return 0
  return +(m[1] || 0) * 3600 + +(m[2] || 0) * 60 + +(m[3] || 0)
}

// The Data API returns titles with HTML entities; the yt-dlp helper returns them
// decoded, so decode the common ones here to match.
function decode(s) {
  return String(s || '')
    .replace(/&amp;/g, '&')
    .replace(/&#0?39;|&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#x2F;/g, '/')
}

// In-memory cache (per warm lambda) — each search.list call costs 100 quota
// units against a 10k/day budget shared by every user, so repeats must be free.
// Layered with the CDN cache header set on success responses, which lets
// Vercel's edge serve repeated queries without invoking this function at all.
const memCache = new Map() // key -> { t, items }
const HOUR = 60 * 60 * 1000
const MEM_TTL = 6 * HOUR
const EMPTY_TTL = HOUR // nothing found now may be found later
const MEM_MAX = 500

function memGet(k) {
  const hit = memCache.get(k)
  if (!hit) return null
  if (Date.now() - hit.t > (hit.items.length ? MEM_TTL : EMPTY_TTL)) {
    memCache.delete(k)
    return null
  }
  // LRU touch: re-insert so popular queries survive eviction (Map preserves
  // insertion order; plain oldest-insertion eviction let a burst of unique
  // queries flush every hot entry).
  memCache.delete(k)
  memCache.set(k, hit)
  return hit.items
}

// This endpoint is public and every search that misses the caches costs 101
// quota units of a 10k/day budget shared by all users (about 99 searches), so no
// single client may take more than a slice of it, and no burst from many clients
// may spend the whole day at once.
// shortcut: the counts live in one warm lambda, so a cold start or a second
// instance starts from zero. If the quota still drains, add a Vercel Firewall
// rate-limit rule for /yt/search or keep the counts in a shared store.
const IP_PER_MINUTE = 10
const IP_PER_DAY = 25
const ALL_PER_HOUR = 40
const ipHits = new Map() // ip -> times of its searches in the last day
let allHits = [] // times of everyone's searches in the last hour
function rateLimited(ip) {
  const now = Date.now()
  const mine = (ipHits.get(ip) || []).filter((t) => now - t < 24 * HOUR)
  allHits = allHits.filter((t) => now - t < HOUR)
  if (
    mine.length >= IP_PER_DAY ||
    mine.filter((t) => now - t < 60_000).length >= IP_PER_MINUTE ||
    allHits.length >= ALL_PER_HOUR
  )
    return true
  mine.push(now)
  allHits.push(now)
  // Re-insert so the least recent searcher is first in line to be dropped.
  ipHits.delete(ip)
  ipHits.set(ip, mine)
  if (ipHits.size > 2000) ipHits.delete(ipHits.keys().next().value) // bound memory
  return false
}

function memSet(k, items) {
  if (memCache.size >= MEM_MAX) {
    // Drop the oldest entry (Map preserves insertion order).
    const oldest = memCache.keys().next().value
    if (oldest !== undefined) memCache.delete(oldest)
  }
  memCache.set(k, { t: Date.now(), items })
}

// Let Vercel's CDN answer repeats (24h for results, 1h for empties, plus
// stale-while-revalidate) — those hits never reach this function or the quota.
const cdnCache = (items) =>
  items.length ? 'public, s-maxage=86400, stale-while-revalidate=604800' : 'public, s-maxage=3600'

export default async function handler(req, res) {
  const q = (req.query?.q || '').toString().trim()
  if (!q) return res.status(200).json([])
  const n = Math.min(50, Math.max(1, parseInt((req.query?.n || '20').toString(), 10) || 20))

  const cacheKey = `${q.toLowerCase()}|${n}`
  const cached = memGet(cacheKey)
  if (cached) {
    res.setHeader('Cache-Control', cdnCache(cached))
    return res.status(200).json(cached)
  }

  const ip = (req.headers['x-forwarded-for'] || '').toString().split(',')[0].trim() || 'unknown'
  if (rateLimited(ip)) {
    return res.status(429).json({ error: 'Too many searches — try again later.' })
  }

  const key = process.env.YOUTUBE_API_KEY || process.env.VITE_YOUTUBE_API_KEY
  if (!key) return res.status(501).json({ error: 'YouTube API key not configured on the server.' })

  // The key is HTTP-referrer-restricted to the production origin. A server-side
  // fetch sends no Referer, so set it — always to production, since a preview
  // deployment's own host is not on the key's list.
  const site = process.env.VERCEL_PROJECT_PRODUCTION_URL || 'synapz-music.vercel.app'
  const get = async (path) => {
    const r = await fetch(`${API}/${path}&key=${key}`, { headers: { Referer: `https://${site}/` } })
    const j = await r.json()
    if (!r.ok || j.error) throw new Error(j.error?.message || `YouTube ${r.status}`)
    return j
  }

  try {
    const sj = await get(
      `search?part=snippet&type=video&videoEmbeddable=true&maxResults=${n}&q=${encodeURIComponent(q)}`,
    )
    const ids = (sj.items || []).map((it) => it.id?.videoId).filter(Boolean)
    const dj = ids.length
      ? await get(`videos?part=contentDetails,snippet,statistics&id=${ids.join(',')}`)
      : { items: [] }

    const items = (dj.items || []).map((v) => {
      const sn = v.snippet || {}
      const th = sn.thumbnails || {}
      return {
        id: v.id,
        title: decode(sn.title || 'Untitled'),
        uploader: decode(sn.channelTitle || 'YouTube'),
        duration: iso8601ToSec(v.contentDetails?.duration),
        views: Number(v.statistics?.viewCount) || 0,
        thumb: (th.high || th.medium || th.default || {}).url || `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`,
      }
    })
    // An empty result is cached too: the 100-unit search already happened, so
    // replaying a no-result query must not spend it again.
    memSet(cacheKey, items)
    res.setHeader('Cache-Control', cdnCache(items))
    res.status(200).json(items)
  } catch (e) {
    res.status(502).json({ error: String(e?.message || e) })
  }
}
