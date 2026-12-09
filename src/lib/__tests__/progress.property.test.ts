import { describe, it, expect } from 'vitest'
import fc from 'fast-check'
import { removeSessionAnswers } from '../progress'
import type { AnswerRecord, SessionMode } from '../../types/progress'

// Feature: clf02-improvements, Property 5: Penghapusan sesi hanya menyentuh catatan sesi itu
// **Validates: Requirements 2.10, 3.10**

const TOL = 5000
const QIDS = ['q1', 'q2', 'q3', 'q4', 'q5']
const modeArb = fc.constantFrom<SessionMode>('exam', 'practice')

const sessionArb = fc
  .record({
    mode: modeArb,
    startedAt: fc.integer({ min: 20000, max: 100000 }),
    duration: fc.integer({ min: 0, max: 50000 }),
    questionIds: fc.uniqueArray(fc.constantFrom(...QIDS), { maxLength: 4 }),
  })
  .map(({ duration, startedAt, ...rest }) => ({
    ...rest,
    startedAt,
    finishedAt: startedAt + duration,
    selections: {} as Record<string, string[]>,
  }))

function tsArb(s: { startedAt: number; finishedAt: number }) {
  const from = s.startedAt - TOL
  const to = s.finishedAt + TOL
  return fc.oneof(
    fc.constantFrom(from, to, from - 1, to + 1, s.startedAt, s.finishedAt),
    fc.integer({ min: from - 10000, max: to + 10000 }),
  )
}

const caseArb = sessionArb.chain((session) => {
  const recArb: fc.Arbitrary<AnswerRecord> = fc.record({
    ts: tsArb(session),
    selected: fc.constant<string[]>(['A']),
    correct: fc.boolean(),
    mode: modeArb,
  })
  const answersArb = fc
    .uniqueArray(fc.constantFrom(...QIDS), { maxLength: QIDS.length })
    .chain((keys) =>
      fc
        .tuple(...keys.map(() => fc.array(recArb, { minLength: 1, maxLength: 6 })))
        .map((arrs) => Object.fromEntries(keys.map((k, i) => [k, arrs[i]]))),
    )
  return fc.record({ session: fc.constant(session), answers: answersArb as fc.Arbitrary<Record<string, AnswerRecord[]>> })
})

describe('Property 5: removeSessionAnswers', () => {
  it('removes exactly the session records and preserves everything else', () => {
    fc.assert(
      fc.property(caseArb, ({ session, answers }) => {
        const snapshot = JSON.parse(JSON.stringify(answers))
        const out = removeSessionAnswers(answers, session)

        // (4) input not mutated
        expect(answers).toEqual(snapshot)

        const qids = new Set(session.questionIds)
        const from = session.startedAt - TOL
        const to = session.finishedAt + TOL
        const inRule = (qid: string, r: AnswerRecord) =>
          qids.has(qid) && r.mode === session.mode && r.ts >= from && r.ts <= to

        for (const [qid, records] of Object.entries(answers)) {
          const expected = records.filter((r) => !inRule(qid, r))
          // (1) kept = outside the rule, removed = inside it; (2) order preserved
          if (expected.length === 0) expect(out[qid]).toBeUndefined()
          else expect(out[qid]).toEqual(expected)
        }
        // no new keys
        for (const qid of Object.keys(out)) expect(qid in answers).toBe(true)
        // (3) no empty arrays
        for (const records of Object.values(out)) expect(records.length).toBeGreaterThan(0)
      }),
      { numRuns: 200 },
    )
  })
})
