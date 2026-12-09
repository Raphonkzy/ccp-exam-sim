import { describe, expect, it } from 'vitest'
import type { AppData, SessionMode } from '../types/progress'
import { defaultData } from './storage'
import { answersPerDay, computeStreak, dayMet, todayProgress } from './goal'

const TZ = 'UTC'
const NY = 'America/New_York'
const noon = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d, 12)

function withAnswers(items: { ts: number; mode?: string; n?: number }[]): AppData {
  const data = defaultData()
  items.forEach((it, i) => {
    data.answers[`q${i}`] = Array.from({ length: it.n ?? 1 }, () => ({
      ts: it.ts,
      selected: ['a'],
      correct: true,
      mode: (it.mode ?? 'practice') as SessionMode,
    }))
  })
  return data
}

describe('goal', () => {
  const now = noon(2024, 6, 10)

  it('no answers: 0 progress and streak 0', () => {
    const data = defaultData()
    expect(computeStreak(data, 10, now, TZ)).toBe(0)
    expect(todayProgress(data, 10, now, TZ)).toEqual({ count: 0, goal: 10, met: false, remaining: 10 })
  })

  it('goal met today counts today and earlier consecutive days', () => {
    const data = withAnswers([
      { ts: noon(2024, 6, 10), n: 3 },
      { ts: noon(2024, 6, 9), n: 3 },
    ])
    expect(computeStreak(data, 3, now, TZ)).toBe(2)
  })

  it('goal not yet met today keeps the streak from yesterday', () => {
    const data = withAnswers([
      { ts: noon(2024, 6, 10), n: 1 },
      { ts: noon(2024, 6, 9), n: 3 },
      { ts: noon(2024, 6, 8), n: 3 },
    ])
    expect(computeStreak(data, 3, now, TZ)).toBe(2)
    expect(todayProgress(data, 3, now, TZ)).toMatchObject({ count: 1, met: false, remaining: 2 })
  })

  it('neither today nor yesterday met gives 0', () => {
    const data = withAnswers([{ ts: noon(2024, 6, 8), n: 5 }])
    expect(computeStreak(data, 3, now, TZ)).toBe(0)
  })

  it('a gap day ends the streak', () => {
    const data = withAnswers([
      { ts: noon(2024, 6, 10), n: 2 },
      { ts: noon(2024, 6, 9), n: 2 },
      { ts: noon(2024, 6, 7), n: 2 },
    ])
    expect(computeStreak(data, 2, now, TZ)).toBe(2)
  })

  it('a day below the goal breaks the streak (retroactive goal)', () => {
    const data = withAnswers([
      { ts: noon(2024, 6, 10), n: 5 },
      { ts: noon(2024, 6, 9), n: 1 },
      { ts: noon(2024, 6, 8), n: 5 },
    ])
    expect(computeStreak(data, 5, now, TZ)).toBe(1)
    expect(computeStreak(data, 1, now, TZ)).toBe(3)
  })

  it('does not skip a calendar day on the 23-hour DST day', () => {
    // Mar 10 2024 is 23h in New York; now = Mar 11 00:30 EDT
    const data = withAnswers([
      { ts: Date.UTC(2024, 2, 9, 17) },
      { ts: Date.UTC(2024, 2, 10, 17) },
      { ts: Date.UTC(2024, 2, 11, 4, 30) },
    ])
    expect(computeStreak(data, 1, Date.UTC(2024, 2, 11, 4, 40), NY)).toBe(3)
  })

  it('dailyGoal 0 treats any single answer as an active day', () => {
    expect(dayMet(0, 0)).toBe(false)
    expect(dayMet(1, 0)).toBe(true)
    const data = withAnswers([{ ts: noon(2024, 6, 10) }, { ts: noon(2024, 6, 9) }])
    expect(computeStreak(data, 0, now, TZ)).toBe(2)
    expect(todayProgress(defaultData(), 0, now, TZ).remaining).toBe(1)
  })

  it('ignores flashcard reviews, unknown modes and far-future records', () => {
    const data = withAnswers([
      { ts: noon(2024, 6, 10), mode: 'flashcard' },
      { ts: now + 10 * 60 * 1000 },
    ])
    data.flashReviews.q9 = [{ ts: noon(2024, 6, 10), knew: true }]
    expect(answersPerDay(data, now, TZ).size).toBe(0)
    expect(computeStreak(data, 1, now, TZ)).toBe(0)
  })

  it('counts exam answers and records up to 5 minutes ahead', () => {
    const data = withAnswers([{ ts: now, mode: 'exam' }, { ts: now + 4 * 60 * 1000 }])
    expect([...answersPerDay(data, now, TZ).values()]).toEqual([2])
  })
})
