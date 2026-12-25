import test from 'node:test'
import assert from 'node:assert/strict'
import { buildRecap, monthLine, periodStart } from '../src/lib/recap'
import { song } from './fakeSupabase'

// One play at noon on each day from `from` to `to`, by the local calendar.
const daily = (year: number, month: number, from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => ({
    track: song('a'),
    at: new Date(year, month, from + i, 12).getTime(),
  }))

test('streaks survive the clock changes', () => {
  for (const zone of ['Europe/London', 'America/New_York', 'Asia/Kolkata', 'Australia/Lord_Howe']) {
    process.env.TZ = zone
    const autumn = buildRecap(daily(2026, 9, 21, 28), 0, new Date(2026, 9, 28, 20).getTime())
    assert.deepEqual([autumn.longestStreak, autumn.currentStreak, autumn.activeDays], [8, 8, 8], zone)
    const spring = buildRecap(daily(2026, 2, 25, 31), 0, new Date(2026, 3, 1, 8).getTime())
    assert.deepEqual([spring.longestStreak, spring.currentStreak, spring.activeDays], [7, 7, 7], zone)
  }
})

test('a streak does not start over with the month, the totals do', () => {
  const now = new Date(2026, 4, 3, 20)
  const events = [...daily(2026, 3, 1, 30), ...daily(2026, 4, 1, 3)]
  const month = buildRecap(events, periodStart('month', now), now.getTime())
  assert.deepEqual([month.plays, month.activeDays], [3, 3])
  assert.deepEqual([month.currentStreak, month.longestStreak], [33, 33])
})

test('a streak that ended before the period is not its longest', () => {
  const now = new Date(2026, 4, 9, 20)
  const events = [...daily(2026, 3, 1, 20), ...daily(2026, 4, 5, 6)]
  const month = buildRecap(events, periodStart('month', now), now.getTime())
  assert.deepEqual([month.longestStreak, month.currentStreak], [2, 0])
})

test('the tile on Home says the month in one line', () => {
  const line = (ids: string, duration: number) =>
    monthLine(buildRecap([...ids].map((id) => ({ track: { ...song(id), duration }, at: 1 }))))
  assert.equal(line('', 0), 'Your month in music')
  assert.equal(line('aaa', 240), '1 song, about 12 min this month')
  assert.equal(line('abcdefgabcdefgab', 240), '7 songs, about 1h 4m this month')
})
