import { describe, it, expect, vi, afterEach } from 'vitest'
import { allocate, shuffle, examSize, buildExam, newId } from '../examBuilder'
import type { Question } from '../../types/question'

const mk = (id: string, domain: 1 | 2 | 3 | 4): Question => ({
  id, domain, taskStatement: `${domain}.1`, type: 'single',
  question: 'Which option is right?',
  options: ['A', 'B', 'C', 'D'].map((x) => ({ id: x, text: `opt ${x}` })),
  correctOptionIds: ['A'], explanation: 'because reasons', optionExplanations: {},
  keyConcept: 'concept', difficulty: 'easy', tags: ['t'], sourceUrl: 'https://example.com',
  verified: true, needsReview: false, createdBatch: 'b',
})
const bankOf = (counts: [number, number, number, number]): Question[] =>
  counts.flatMap((n, i) => Array.from({ length: n }, (_, k) => mk(`d${i + 1}-${String(k + 1).padStart(4, '0')}`, (i + 1) as 1 | 2 | 3 | 4)))

const sum = (r: Record<number, number>) => Object.values(r).reduce((a, b) => a + b, 0)

afterEach(() => vi.unstubAllGlobals())

describe('allocate', () => {
  it('splits 65 by largest remainder: 16/19/22/8', () => {
    expect(allocate(65, { 1: 99, 2: 99, 3: 99, 4: 99 })).toEqual({ 1: 16, 2: 19, 3: 22, 4: 8 })
  })

  it('always sums to the requested total when supply is sufficient', () => {
    for (const total of [0, 1, 4, 10, 33, 64, 65, 100]) {
      expect(sum(allocate(total, { 1: 200, 2: 200, 3: 200, 4: 200 }))).toBe(total)
    }
  })

  it('caps a short domain and redistributes the shortfall to others', () => {
    const r = allocate(65, { 1: 99, 2: 99, 3: 5, 4: 99 })
    expect(r[3]).toBe(5)
    expect(sum(r)).toBe(65)
  })

  it('returns less than the total when the whole bank is too small', () => {
    const r = allocate(65, { 1: 2, 2: 2, 3: 2, 4: 2 })
    expect(r).toEqual({ 1: 2, 2: 2, 3: 2, 4: 2 })
  })

  it('treats a missing domain as zero availability', () => {
    const r = allocate(10, { 1: 50, 2: 50, 3: 50 })
    expect(r[4]).toBe(0)
    expect(sum(r)).toBe(10)
  })
})

describe('shuffle', () => {
  it('returns a permutation without mutating the input', () => {
    const input = [1, 2, 3, 4, 5, 6]
    const copy = [...input]
    const out = shuffle(input)
    expect(input).toEqual(copy)
    expect([...out].sort()).toEqual(copy)
  })

  it('is deterministic given Math.random', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    expect(shuffle([1, 2, 3])).toEqual([2, 3, 1])
    vi.restoreAllMocks()
  })

  it('handles empty and single-element arrays', () => {
    expect(shuffle([])).toEqual([])
    expect(shuffle(['x'])).toEqual(['x'])
  })
})

describe('examSize / buildExam', () => {
  it('caps the size at the bank size', () => {
    expect(examSize(bankOf([3, 3, 3, 3]))).toBe(12)
    expect(examSize(bankOf([30, 30, 30, 30]))).toBe(65)
  })

  it('uses the whole bank when it is smaller than the exam', () => {
    const exam = buildExam(bankOf([3, 3, 3, 3]))
    expect(exam).toHaveLength(12)
    expect(new Set(exam.map((q) => q.id)).size).toBe(12)
  })

  it('redistributes when one domain is short, keeping 65 questions', () => {
    const exam = buildExam(bankOf([40, 40, 5, 40]))
    expect(exam).toHaveLength(65)
    expect(exam.filter((q) => q.domain === 3)).toHaveLength(5)
  })

  it('returns questions unchanged (options and answers intact)', () => {
    const bank = bankOf([30, 30, 30, 30])
    const byId = new Map(bank.map((q) => [q.id, q]))
    for (const q of buildExam(bank)) expect(q).toBe(byId.get(q.id))
  })

  it('returns an empty exam for an empty bank', () => {
    expect(buildExam([])).toEqual([])
  })
})

describe('newId', () => {
  it('returns a UUID when crypto.randomUUID exists', () => {
    expect(newId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
  })

  it('falls back to a base36 timestamp-random id', () => {
    vi.stubGlobal('crypto', undefined)
    expect(newId()).toMatch(/^[0-9a-z]+-[0-9a-z]{1,5}$/)
  })

  it('produces unique ids', () => {
    const ids = new Set(Array.from({ length: 500 }, () => newId()))
    expect(ids.size).toBe(500)
  })
})
