import { describe, expect, it } from 'vitest'
import type { AnswerRecord } from '../types/progress'
import { indexCounts } from './questionIndex'
import {
  MIN_ATTEMPTS,
  WEAK_PCT,
  domainStats,
  pickPracticeSet,
  sortAreas,
  taskStatementStats,
  weakest,
  type AreaStat,
} from './weakness'

const rec = (correct: boolean, ts = 1, mode: 'practice' | 'exam' = 'practice'): AnswerRecord => ({
  ts,
  selected: [],
  correct,
  mode,
})
const data = (answers: Record<string, AnswerRecord[]>) => ({ answers })
const rep = (n: number, correct: boolean) => Array.from({ length: n }, (_, i) => rec(correct, i + 1))

describe('taskStatementStats', () => {
  it('returns 19 areas with null pct and insufficient status when empty', () => {
    const s = taskStatementStats(data({}))
    expect(s).toHaveLength(19)
    expect(s.every((a) => a.pct === null && a.attempts === 0 && a.status === 'insufficient')).toBe(true)
    expect(s[0].id).toBe('1.1')
    expect(s[0].totalQuestions).toBe(indexCounts.byTaskStatement['1.1'])
  })

  it('counts every attempt (practice and exam), ignores unknown ids', () => {
    const s = taskStatementStats(
      data({
        'd1-0001': [rec(false, 1), rec(true, 2, 'exam'), rec(true, 3)],
        'd1-0002': [rec(true), rec(false)],
        'zzz-9999': rep(10, false),
      }),
    )
    const a = s.find((x) => x.id === '1.1')!
    expect(a).toMatchObject({ attempts: 5, correct: 3, uniqueAnswered: 2, pct: 60, status: 'weak' })
    expect(s.reduce((n, x) => n + x.attempts, 0)).toBe(5)
  })

  it('applies thresholds: 4 attempts insufficient, 69% weak, 70% ok', () => {
    const at = (recs: AnswerRecord[]) => taskStatementStats(data({ 'd1-0001': recs })).find((x) => x.id === '1.1')!
    expect(MIN_ATTEMPTS).toBe(5)
    expect(WEAK_PCT).toBe(70)
    expect(at(rep(4, false)).status).toBe('insufficient')
    expect(at(rep(5, false)).status).toBe('weak')
    expect(at([...rep(7, true), ...rep(3, false)]).status).toBe('ok') // 70%
    expect(at([...rep(2, true), ...rep(3, false)]).status).toBe('weak') // 40%
  })
})

describe('domainStats', () => {
  it('aggregates task statements per domain', () => {
    const d = domainStats(data({ 'd1-0001': rep(3, true), 'd1-0008': rep(2, false) }))
    expect(d).toHaveLength(4)
    expect(d[0]).toMatchObject({ id: '1', attempts: 5, correct: 3, pct: 60, status: 'weak', uniqueAnswered: 2 })
    expect(d[1].pct).toBeNull()
    expect(d[0].totalQuestions).toBe(indexCounts.byDomain['1'])
  })
})

describe('sortAreas / weakest', () => {
  const mk = (id: string, attempts: number, correct: number): AreaStat => {
    const s = taskStatementStats(data({})).find((x) => x.id === id)!
    const pct = attempts ? Math.round((correct / attempts) * 100) : null
    const status = attempts < 5 ? 'insufficient' : (pct as number) < 70 ? 'weak' : 'ok'
    return { ...s, attempts, correct, pct, status }
  }
  it('orders by pct asc, attempts desc on ties, insufficient last', () => {
    const list = [mk('1.1', 2, 0), mk('1.2', 10, 9), mk('1.3', 5, 2), mk('1.4', 10, 4), mk('2.1', 20, 8)]
    expect(sortAreas(list).map((a) => a.id)).toEqual(['2.1', '1.4', '1.3', '1.2', '1.1'])
    expect(weakest(list)?.id).toBe('2.1')
  })
  it('weakest is undefined with no sufficient area', () => {
    expect(weakest([mk('1.1', 4, 0)])).toBeUndefined()
    expect(weakest([])).toBeUndefined()
  })
})

describe('pickPracticeSet', () => {
  const qs = ['d1-0001', 'd1-0002', 'd1-0003', 'd1-0004', 'd1-0005', 'd1-0006'].map((id) => ({ id }))
  const answers = {
    'd1-0001': [rec(true, 10)],
    'd1-0002': [rec(false, 5), rec(true, 20)], // latest right
    'd1-0003': [rec(true, 1), rec(false, 30)], // latest wrong
    'd1-0004': [rec(true, 5)],
  }
  const seq = (vals: number[]) => {
    let i = 0
    return () => vals[i++ % vals.length]
  }

  it('orders wrong, unseen, then rest by oldest answer', () => {
    const out = pickPracticeSet(qs, data(answers), 10, () => 0)
    expect(out[0]).toBe('d1-0003')
    expect(out.slice(1, 3).sort()).toEqual(['d1-0005', 'd1-0006'])
    expect(out.slice(3)).toEqual(['d1-0004', 'd1-0001', 'd1-0002'])
  })

  it('caps at n, removes duplicates and unknown ids, handles n <= 0', () => {
    expect(pickPracticeSet(qs, data(answers), 2, () => 0)).toHaveLength(2)
    expect(pickPracticeSet([...qs, ...qs, { id: 'nope' }], data({}), 99, () => 0)).toHaveLength(6)
    expect(pickPracticeSet(qs, data({}), 0)).toEqual([])
  })

  it('is deterministic for the same rng sequence', () => {
    const a = pickPracticeSet(qs, data({}), 6, seq([0.9, 0.1, 0.5, 0.3, 0.7]))
    const b = pickPracticeSet(qs, data({}), 6, seq([0.9, 0.1, 0.5, 0.3, 0.7]))
    expect(a).toEqual(b)
  })
})
