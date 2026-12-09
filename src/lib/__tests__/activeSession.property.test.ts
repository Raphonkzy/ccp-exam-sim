import { describe, it, expect, beforeEach, vi } from 'vitest'
import fc from 'fast-check'
import { saveActive, loadActive, type ActiveState } from '../activeSession'
import type { ActiveExam, ActivePractice } from '../../types/progress'

const store = new Map<string, string>()
beforeEach(() => {
  store.clear()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  })
})

const qid = fc
  .tuple(fc.integer({ min: 1, max: 4 }), fc.integer({ min: 1, max: 999 }))
  .map(([d, n]) => `d${d}-${String(n).padStart(4, '0')}`)
const letters = fc.uniqueArray(fc.constantFrom('A', 'B', 'C', 'D', 'E'), { maxLength: 3 })
const sessionId = fc.uuid()
const timestamp = fc.integer({ min: 0, max: 4_102_444_800_000 })

const base = fc
  .uniqueArray(qid, { minLength: 1, maxLength: 65 })
  .chain((ids) =>
    fc.record({
      questionIds: fc.constant(ids),
      selections: fc
        .subarray(ids)
        .chain((keys) =>
          fc.tuple(...keys.map((k) => letters.map((l) => [k, l] as const))).map((e) => Object.fromEntries(e)),
        ),
      subset: fc.subarray(ids),
      index: fc.integer({ min: 0, max: ids.length - 1 }),
    }),
  )

const examArb: fc.Arbitrary<ActiveExam> = fc
  .tuple(sessionId, base, timestamp, timestamp)
  .map(([id, b, startedAt, deadline]) => ({
    id,
    questionIds: b.questionIds,
    selections: b.selections as Record<string, string[]>,
    flagged: b.subset,
    startedAt,
    deadline,
    index: b.index,
  }))

const practiceArb: fc.Arbitrary<ActivePractice> = fc
  .tuple(sessionId, base, timestamp)
  .map(([id, b, startedAt]) => ({
    id,
    questionIds: b.questionIds,
    selections: b.selections as Record<string, string[]>,
    checked: b.subset,
    startedAt,
    index: b.index,
  }))

const stateArb: fc.Arbitrary<ActiveState> = fc.record({
  activeExam: fc.option(examArb, { nil: null }),
  activePractice: fc.option(practiceArb, { nil: null }),
})

const userIdArb = fc.stringMatching(/^[a-z0-9-]{1,12}$/)

describe('activeSession properties', () => {
  // Feature: clf02-improvements, Property 3: Sesi aktif tersimpan dan dimuat kembali per pengguna
  // **Validates: Requirements 2.7**
  it('round-trips state per user without affecting other users', () => {
    fc.assert(
      fc.property(
        userIdArb,
        userIdArb,
        stateArb,
        stateArb,
        fc.boolean(),
        (userId, otherRaw, state, otherState, otherSaved) => {
          store.clear()
          const otherId = otherRaw === userId ? `${otherRaw}-x` : otherRaw

          if (otherSaved) saveActive(otherId, otherState)
          const otherBefore = loadActive(otherId)

          saveActive(userId, state)

          expect(loadActive(userId)).toEqual(state)
          expect(loadActive(otherId)).toEqual(otherBefore)
          if (otherSaved) expect(otherBefore).toEqual(otherState)
          else expect(otherBefore).toEqual({ activeExam: null, activePractice: null })
        },
      ),
      { numRuns: 100 },
    )
  })
})
