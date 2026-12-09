import type { AppData } from '../types/progress'
import { addDays, daysBetween, localDay, type Day } from './dates'
import { FUTURE_TOLERANCE_MS } from './goal'
import { indexById } from './questionIndex'

/** Days until the next review after reaching step 1..4 (index = step - 1). */
export const INTERVALS_DAYS = [1, 3, 7, 21] as const

export interface SrsEvent {
  ts: number
  ok: boolean
}

export type SrsStatus = 'none' | 'scheduled' | 'learned'

export interface SrsState {
  status: SrsStatus
  /** 0 when none, 1..4 when scheduled (and 4 is kept for learned). */
  step: number
  /** Local day the item is due; null when none or learned. */
  dueDay: Day | null
  /** Local day of the last event that changed the state; null when none. */
  lastDay: Day | null
}

export interface SrsItem {
  id: string
  step: number
  dueDay: Day
  lastDay: Day
}

/** Scheduled items by id. Never-wrong and learned items are not present. */
export type Schedule = Map<string, SrsItem>

export interface DueItem extends SrsItem {
  /** today - dueDay, always >= 0. */
  overdueDays: number
}

const NONE: SrsState = { status: 'none', step: 0, dueDay: null, lastDay: null }

/**
 * Replays events into a state. Events are stably sorted by `ts` (equal `ts`
 * keep input order); events with a non-finite `ts` are ignored.
 *
 * - wrong: always scheduled, step 1, due local day + 1 (also from learned)
 * - right on/after dueDay while scheduled: step + 1 with due = day + INTERVALS_DAYS[step];
 *   right on the last step (4) becomes learned
 * - right before dueDay, while none, or while learned: no change
 */
export function replay(events: readonly SrsEvent[], tz?: string): SrsState {
  const sorted = events.filter((e) => Number.isFinite(e.ts)).sort((a, b) => a.ts - b.ts)
  let state: SrsState = NONE
  for (const e of sorted) {
    const d = localDay(e.ts, tz)
    if (!e.ok) {
      state = { status: 'scheduled', step: 1, dueDay: addDays(d, 1), lastDay: d }
    } else if (state.status === 'scheduled' && state.dueDay !== null && d >= state.dueDay) {
      state =
        state.step >= INTERVALS_DAYS.length
          ? { status: 'learned', step: state.step, dueDay: null, lastDay: d }
          : {
              status: 'scheduled',
              step: state.step + 1,
              dueDay: addDays(d, INTERVALS_DAYS[state.step]),
              lastDay: d,
            }
    }
  }
  return state
}

function buildSchedule(
  groups: Iterable<[string, SrsEvent[]]>,
  now: number,
  tz: string | undefined,
): Schedule {
  const limit = now + FUTURE_TOLERANCE_MS
  const out: Schedule = new Map()
  for (const [id, events] of groups) {
    const s = replay(
      events.filter((e) => e.ts <= limit),
      tz,
    )
    if (s.status === 'scheduled' && s.dueDay !== null && s.lastDay !== null) {
      out.set(id, { id, step: s.step, dueDay: s.dueDay, lastDay: s.lastDay })
    }
  }
  return out
}

/**
 * Question schedule derived from `data.answers` (practice and exam records
 * count equally). Ids missing from the Question_Index are ignored. Records
 * more than 5 minutes after `now` are ignored.
 */
export function questionSchedule(data: AppData, now: number, tz?: string): Schedule {
  const groups: [string, SrsEvent[]][] = []
  for (const [id, recs] of Object.entries(data.answers)) {
    if (!indexById.has(id)) continue
    groups.push([
      id,
      recs
        .filter((r) => r.mode === 'practice' || r.mode === 'exam')
        .map((r) => ({ ts: r.ts, ok: r.correct })),
    ])
  }
  return buildSchedule(groups, now, tz)
}

/** Flashcard schedule derived from `data.flashReviews` (`knew` = ok); independent of the question schedule. */
export function flashSchedule(data: AppData, now: number, tz?: string): Schedule {
  const groups: [string, SrsEvent[]][] = Object.entries(data.flashReviews).map(([id, recs]) => [
    id,
    recs.map((r) => ({ ts: r.ts, ok: r.knew })),
  ])
  return buildSchedule(groups, now, tz)
}

/**
 * Items with dueDay <= today (local day of `now`), most overdue first; ties
 * are broken by id so the order is deterministic.
 */
export function dueItems(schedule: Schedule, now: number, tz?: string): DueItem[] {
  const today = localDay(now, tz)
  const out: DueItem[] = []
  for (const item of schedule.values()) {
    if (item.dueDay <= today) out.push({ ...item, overdueDays: daysBetween(item.dueDay, today) })
  }
  return out.sort((a, b) => b.overdueDays - a.overdueDays || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

/** Earliest dueDay in the schedule, or null when empty. */
export function nextDueDay(schedule: Schedule): Day | null {
  let min: Day | null = null
  for (const item of schedule.values()) if (min === null || item.dueDay < min) min = item.dueDay
  return min
}
