import { describe, it, expect } from 'vitest'
import {
  sameSet, isCorrect, emptyDomainStats, computeDomainStats, estimateScore, summarize,
  domainWeight, PASS_SCORE, EXAM_TOTAL,
} from '../scoring'
import type { Question } from '../../types/question'

const mk = (id: string, domain: 1 | 2 | 3 | 4, correct: string[]): Question => ({
  id, domain, taskStatement: `${domain}.1`, type: correct.length > 1 ? 'multiple' : 'single',
  question: 'Which option is right?',
  options: ['A', 'B', 'C', 'D', 'E'].map((x) => ({ id: x, text: `opt ${x}` })),
  correctOptionIds: correct, explanation: 'because reasons', optionExplanations: {},
  keyConcept: 'concept', difficulty: 'easy', tags: ['t'], sourceUrl: 'https://example.com',
  verified: true, needsReview: false, createdBatch: 'b',
})

describe('scoring constants', () => {
  it('reads blueprint values', () => {
    expect(PASS_SCORE).toBe(700)
    expect(EXAM_TOTAL).toBe(65)
    expect([1, 2, 3, 4].map(domainWeight)).toEqual([24, 30, 34, 12])
    expect(domainWeight(99)).toBe(0)
  })
})

describe('sameSet / isCorrect', () => {
  it('ignores order but requires exactly the same set', () => {
    expect(sameSet(['A', 'B'], ['B', 'A'])).toBe(true)
    expect(sameSet(['A'], ['A', 'B'])).toBe(false)
    expect(sameSet(['A', 'B'], ['A'])).toBe(false)
    expect(sameSet(['A', 'B'], ['A', 'C'])).toBe(false)
  })

  it('grades single-response questions', () => {
    const q = mk('d1-0001', 1, ['B'])
    expect(isCorrect(q, ['B'])).toBe(true)
    expect(isCorrect(q, ['A'])).toBe(false)
    expect(isCorrect(q, ['A', 'B'])).toBe(false)
  })

  it('multiple-response needs exactly the correct set (no partial credit, no extras)', () => {
    const q = mk('d1-0002', 1, ['A', 'C'])
    expect(isCorrect(q, ['C', 'A'])).toBe(true)
    expect(isCorrect(q, ['A'])).toBe(false)
    expect(isCorrect(q, ['A', 'C', 'D'])).toBe(false)
  })

  it('treats unanswered (empty selection) as incorrect', () => {
    expect(isCorrect(mk('d1-0003', 1, ['A']), [])).toBe(false)
  })
})

describe('computeDomainStats', () => {
  it('starts from zeroed stats', () => {
    expect(emptyDomainStats()[3]).toEqual({ correct: 0, total: 0 })
  })

  it('aggregates per domain and counts missing selections as wrong', () => {
    const qs = [
      mk('d1-0001', 1, ['A']), mk('d1-0002', 1, ['B']),
      mk('d2-0001', 2, ['A', 'B']), mk('d4-0001', 4, ['C']),
    ]
    const stats = computeDomainStats(qs, {
      'd1-0001': ['A'], 'd1-0002': ['A'], 'd2-0001': ['B', 'A'],
    })
    expect(stats[1]).toEqual({ correct: 1, total: 2 })
    expect(stats[2]).toEqual({ correct: 1, total: 1 })
    expect(stats[3]).toEqual({ correct: 0, total: 0 })
    expect(stats[4]).toEqual({ correct: 0, total: 1 })
  })
})

describe('estimateScore', () => {
  const all = (c: number, t: number) => ({
    1: { correct: c, total: t }, 2: { correct: c, total: t },
    3: { correct: c, total: t }, 4: { correct: c, total: t },
  })

  it('maps all correct to 1000 and none correct to 100', () => {
    expect(estimateScore(all(10, 10))).toBe(1000)
    expect(estimateScore(all(0, 10))).toBe(100)
  })

  it('returns 100 when no domain has questions', () => {
    expect(estimateScore(emptyDomainStats())).toBe(100)
  })

  it('weights domains by blueprint weight', () => {
    const s = emptyDomainStats()
    s[1] = { correct: 5, total: 5 } // 24 / 100 of weight
    s[2] = { correct: 0, total: 5 }
    s[3] = { correct: 0, total: 5 }
    s[4] = { correct: 0, total: 5 }
    expect(estimateScore(s)).toBe(Math.round(100 + 0.24 * 900))
  })

  it('renormalises over domains present in the attempt', () => {
    const s = emptyDomainStats()
    s[4] = { correct: 1, total: 2 }
    expect(estimateScore(s)).toBe(550)
  })

  it('hits the pass mark of 700 at exactly 2/3 accuracy', () => {
    expect(estimateScore(all(2, 3))).toBe(700)
    expect(estimateScore(all(2, 3))).toBeGreaterThanOrEqual(PASS_SCORE)
    expect(estimateScore(all(59, 90))).toBeLessThan(PASS_SCORE)
  })
})

describe('summarize', () => {
  const qs = [mk('d1-0001', 1, ['A']), mk('d2-0001', 2, ['B']), mk('d3-0001', 3, ['C'])]

  it('builds an exam session with score and pass flag', () => {
    const t0 = Date.now() - 5000
    const s = summarize('s1', 'exam', t0, qs, { 'd1-0001': ['A'], 'd2-0001': ['B'], 'd3-0001': ['C'] }, ['d1-0001'])
    expect(s.correctCount).toBe(3)
    expect(s.total).toBe(3)
    expect(s.estScore).toBe(1000)
    expect(s.passed).toBe(true)
    expect(s.questionIds).toEqual(['d1-0001', 'd2-0001', 'd3-0001'])
    expect(s.flagged).toEqual(['d1-0001'])
    expect(s.durationSec).toBeGreaterThanOrEqual(5)
  })

  it('marks a failing exam and leaves practice sessions unscored', () => {
    const exam = summarize('s2', 'exam', Date.now(), qs, {}, [])
    expect(exam.correctCount).toBe(0)
    expect(exam.estScore).toBe(100)
    expect(exam.passed).toBe(false)
    const practice = summarize('s3', 'practice', Date.now(), qs, {}, [])
    expect(practice.estScore).toBeUndefined()
    expect(practice.passed).toBeUndefined()
  })

  it('never reports a negative duration when startedAt is in the future', () => {
    expect(summarize('s4', 'practice', Date.now() + 100000, qs, {}, []).durationSec).toBe(0)
  })
})
