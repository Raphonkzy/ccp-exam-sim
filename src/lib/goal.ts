import type { AppData } from '../types/progress'
import { addDays, localDay, type Day } from './dates'

/** Answers stamped more than this far after `now` are ignored (clock skew guard). */
export const FUTURE_TOLERANCE_MS = 5 * 60 * 1000

/**
 * Number of practice/exam answers per local day. Flashcard reviews live in
 * `flashReviews` and are never counted. Records with a non-finite `ts`, an
 * unknown mode, or a `ts` more than 5 minutes after `now` are ignored.
 */
export function answersPerDay(data: AppData, now: number, tz?: string): Map<Day, number> {
  const counts = new Map<Day, number>()
  const limit = now + FUTURE_TOLERANCE_MS
  for (const recs of Object.values(data.answers)) {
    for (const r of recs) {
      if (r.mode !== 'practice' && r.mode !== 'exam') continue
      if (!Number.isFinite(r.ts) || r.ts > limit) continue
      const d = localDay(r.ts, tz)
      counts.set(d, (counts.get(d) ?? 0) + 1)
    }
  }
  return counts
}

export const MAX_DAILY_GOAL = 200

/** Parses a goal input: whole number 0..200, otherwise null. */
export function parseGoalInput(raw: string): number | null {
  const s = raw.trim()
  if (!/^\d{1,3}$/.test(s)) return null
  const n = Number(s)
  return n <= MAX_DAILY_GOAL ? n : null
}

/** goal > 0: count >= goal. goal 0 (disabled): any day with at least one answer is active. */
export function dayMet(count: number, goal: number): boolean {
  return goal > 0 ? count >= goal : count >= 1
}

/**
 * Consecutive local days meeting the goal, counted backwards from today when
 * today is met, otherwise from yesterday (today not yet met does not break the
 * streak). Derived from `answers` and the given goal on every call, so a goal
 * change applies retroactively. 0 when neither today nor yesterday is met.
 */
export function computeStreak(data: AppData, goal: number, now: number, tz?: string): number {
  const counts = answersPerDay(data, now, tz)
  const met = (d: Day) => dayMet(counts.get(d) ?? 0, goal)
  const today = localDay(now, tz)
  let cursor = met(today) ? today : addDays(today, -1)
  let streak = 0
  while (met(cursor)) {
    streak++
    cursor = addDays(cursor, -1)
  }
  return streak
}

export interface TodayProgress {
  count: number
  goal: number
  met: boolean
  /** Answers still needed today (goal 0: 1 if none yet, else 0). */
  remaining: number
}

export function todayProgress(data: AppData, goal: number, now: number, tz?: string): TodayProgress {
  const count = answersPerDay(data, now, tz).get(localDay(now, tz)) ?? 0
  const met = dayMet(count, goal)
  const target = goal > 0 ? goal : 1
  return { count, goal, met, remaining: Math.max(0, target - count) }
}
