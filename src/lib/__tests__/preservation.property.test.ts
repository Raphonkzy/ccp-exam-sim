import { describe, it, expect } from 'vitest'
import fc from 'fast-check'
import { buildExam, allocate } from '../examBuilder'
import { estimateScore, EXAM_TOTAL } from '../scoring'
import type { Question } from '../../types/question'
import type { DomainStat } from '../../types/progress'

// Feature: clf02-improvements, Property 8: Pembangun ujian dan penilaian tetap konsisten
// **Validates: Requirements 3.12**

const mkQ = (domain: 1 | 2 | 3 | 4, n: number): Question => ({
  id: `d${domain}-${String(n).padStart(4, '0')}`,
  domain,
  taskStatement: `${domain}.1`,
  type: 'single',
  question: 'Sample question text?',
  options: [
    { id: 'A', text: 'a' }, { id: 'B', text: 'b' }, { id: 'C', text: 'c' }, { id: 'D', text: 'd' },
  ],
  correctOptionIds: ['A'],
  explanation: 'Sample explanation',
  optionExplanations: { A: 'aaa', B: 'bbb', C: 'ccc', D: 'ddd' },
  keyConcept: 'concept',
  difficulty: 'easy',
  tags: ['t'],
  sourceUrl: 'https://docs.aws.amazon.com/',
  verified: true,
  needsReview: false,
  createdBatch: 'test',
})

const bankFrom = (sizes: [number, number, number, number]): Question[] => {
  const out: Question[] = []
  sizes.forEach((count, i) => {
    for (let n = 1; n <= count; n++) out.push(mkQ((i + 1) as 1 | 2 | 3 | 4, n))
  })
  return out
}

const count = (qs: Question[], d: number) => qs.filter((q) => q.domain === d).length

describe('Property 8: examBuilder and scoring stay consistent', () => {
  it('builds 65 unique questions following blueprint weights (16/19/22/8) when the bank is large enough', () => {
    fc.assert(
      fc.property(
        fc.tuple(fc.integer({ min: 22, max: 80 }), fc.integer({ min: 22, max: 80 }), fc.integer({ min: 22, max: 80 }), fc.integer({ min: 22, max: 80 })),
        (sizes) => {
          const exam = buildExam(bankFrom(sizes))
          expect(exam).toHaveLength(EXAM_TOTAL)
          expect(new Set(exam.map((q) => q.id)).size).toBe(EXAM_TOTAL)
          expect([1, 2, 3, 4].map((d) => count(exam, d))).toEqual([16, 19, 22, 8])
        },
      ),
      { numRuns: 100 },
    )
  })

  it('for any bank, size is min(65, bank size), ids are unique, and per-domain counts match allocate and availability', () => {
    fc.assert(
      fc.property(
        fc.tuple(fc.integer({ min: 0, max: 40 }), fc.integer({ min: 0, max: 40 }), fc.integer({ min: 0, max: 40 }), fc.integer({ min: 0, max: 40 })),
        (sizes) => {
          const bank = bankFrom(sizes)
          const exam = buildExam(bank)
          expect(exam.length).toBeLessThanOrEqual(Math.min(EXAM_TOTAL, bank.length))
          expect(new Set(exam.map((q) => q.id)).size).toBe(exam.length)
          const plan = allocate(Math.min(EXAM_TOTAL, bank.length), { 1: sizes[0], 2: sizes[1], 3: sizes[2], 4: sizes[3] })
          for (const d of [1, 2, 3, 4]) {
            expect(count(exam, d)).toBe(plan[d])
            expect(count(exam, d)).toBeLessThanOrEqual(sizes[d - 1])
          }
        },
      ),
      { numRuns: 100 },
    )
  })

  it('estimateScore is an integer within [100, 1000] for any domain stats', () => {
    const stat = fc
      .tuple(fc.integer({ min: 0, max: 50 }), fc.integer({ min: 0, max: 50 }))
      .map(([a, b]): DomainStat => ({ correct: Math.min(a, b), total: Math.max(a, b) }))
    fc.assert(
      fc.property(fc.tuple(stat, stat, stat, stat), ([s1, s2, s3, s4]) => {
        const score = estimateScore({ 1: s1, 2: s2, 3: s3, 4: s4 })
        expect(Number.isInteger(score)).toBe(true)
        expect(score).toBeGreaterThanOrEqual(100)
        expect(score).toBeLessThanOrEqual(1000)
      }),
      { numRuns: 100 },
    )
  })
})
