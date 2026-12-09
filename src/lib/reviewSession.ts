import type { ActivePractice } from '../types/progress'
import { newId } from './examBuilder'
import { indexById } from './questionIndex'

/** Maximum number of questions in a review session (Requirement 2.11, A9). */
export const REVIEW_MAX = 20

/**
 * Picks ids for a review session from due items (already ordered most overdue
 * first, see `dueItems`). Keeps that order, drops duplicates and ids that are
 * not in the Question_Index, and caps the result at `max`.
 */
export function selectReviewIds(
  items: readonly { id: string }[],
  max: number = REVIEW_MAX,
): string[] {
  const limit = Math.max(0, Math.floor(max))
  const seen = new Set<string>()
  const out: string[] = []
  for (const { id } of items) {
    if (out.length >= limit) break
    if (seen.has(id) || !indexById.has(id)) continue
    seen.add(id)
    out.push(id)
  }
  return out
}

/** Builds a fresh practice session; answers are recorded with mode 'practice'. */
export function buildReviewPractice(
  ids: readonly string[],
  now: number,
  makeId: () => string = newId,
): ActivePractice {
  return {
    id: makeId(),
    questionIds: [...ids],
    selections: {},
    checked: [],
    startedAt: now,
    index: 0,
  }
}

export interface StartSessionDeps {
  setActivePractice: (p: ActivePractice) => void
  navigate: (to: string) => void
  now?: () => number
  makeId?: () => string
}

/** Creates the session, stores it as the active practice and opens `/practice/run`. Does nothing for an empty id list. */
export function startSession(ids: readonly string[], deps: StartSessionDeps): ActivePractice | null {
  if (ids.length === 0) return null
  const practice = buildReviewPractice(ids, (deps.now ?? Date.now)(), deps.makeId)
  deps.setActivePractice(practice)
  deps.navigate('/practice/run')
  return practice
}
