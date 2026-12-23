import assert from 'node:assert/strict'
import { afterEach, beforeEach, mock, test } from 'node:test'
import handler from '../api/yt/search.mjs'

const HOUR = 60 * 60 * 1000
const realFetch = globalThis.fetch
let sent: { url: string; referer: string }[] = []
let answers: { search?: object; videos?: object } = {}
let now = 1e12

// Counts and results are kept between requests, so every test starts days later.
beforeEach(() => {
  process.env.YOUTUBE_API_KEY = 'k'
  mock.timers.enable({ apis: ['Date'], now: (now += 48 * HOUR) })
  sent = []
  answers = { search: { items: [{ id: { videoId: 'a' } }] }, videos: { items: [{ id: 'a' }] } }
  globalThis.fetch = (async (url: string, init: any) => {
    sent.push({ url, referer: init.headers.Referer })
    const body: any = url.includes('/search?') ? answers.search : answers.videos
    return Response.json(body, { status: body.error ? 403 : 200 })
  }) as typeof fetch
})
afterEach(() => {
  mock.timers.reset()
  globalThis.fetch = realFetch
})

async function search(q: string, ip = '1.1.1.1') {
  const out = { status: 0, body: null as any, cache: '' }
  const res = {
    setHeader: (_: string, v: string) => void (out.cache = v),
    status: (s: number) => ((out.status = s), res),
    json: (b: unknown) => ((out.body = b), res),
  }
  const headers = { 'x-forwarded-for': ip, host: 'preview-abc.vercel.app' }
  await handler({ query: { q }, headers }, res)
  return out
}

test('results are cached, and Google always sees the production site', async () => {
  assert.equal((await search('song')).body[0].id, 'a')
  const again = await search('song')
  assert.match(again.cache, /s-maxage=86400/)
  assert.deepEqual(sent.map((s) => s.referer), Array(2).fill('https://synapz-music.vercel.app/'))
})

test('a failure in either call is an error and is not cached', async () => {
  for (const part of ['videos', 'search'] as const) {
    const good = answers[part]
    answers[part] = { error: { message: 'quota' } }
    const bad = await search(`fails ${part}`)
    assert.deepEqual([bad.status, bad.body, bad.cache], [502, { error: 'quota' }, ''])
    answers[part] = good
    assert.equal((await search(`fails ${part}`)).body.length, 1)
  }
})

test('an empty result is kept for an hour only', async () => {
  answers.search = { items: [] }
  await search('nothing')
  const again = await search('nothing')
  assert.deepEqual([again.body, again.cache, sent.length], [[], 'public, s-maxage=3600', 1])
  mock.timers.setTime(now + HOUR + 1)
  await search('nothing')
  assert.equal(sent.length, 2)
})

test('one client gets a slice of the daily quota, everyone together an hourly one', async () => {
  let ok = 0
  const run = async (from: number, to: number, ip: string) => {
    for (let i = from; i < to; i++) if ((await search(`q${i}`, ip)).status === 200) ok++
  }
  await run(0, 30, 'a')
  assert.equal(ok, 10) // per minute
  for (let h = 1; h < 5; h++) {
    mock.timers.setTime(now + h * HOUR)
    await run(h * 100, h * 100 + 30, 'a')
  }
  assert.equal(ok, 25) // per day
  mock.timers.setTime(now + 6 * HOUR)
  ok = 0
  for (let c = 0; c < 10; c++) await run(1000 + c * 10, 1010 + c * 10, `client ${c}`)
  assert.equal(ok, 40) // per hour, all clients
})
