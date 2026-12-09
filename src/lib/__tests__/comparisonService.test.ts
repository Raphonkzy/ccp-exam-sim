import { describe, expect, it, vi } from 'vitest'
import { createComparisonStore, localizeCard } from '../comparisonService'
import type { ComparisonCard } from '../../types/comparison'

function card(id: string, related: string[]): ComparisonCard {
  return {
    id,
    title: `Title ${id}`,
    summary: 'A summary that is long enough.',
    services: [],
    dimensions: [],
    scenarios: [],
    mistakes: [],
    tips: [],
    relatedQuestionIds: related,
    sources: [],
    verifiedAt: '2025-01-01',
  } as ComparisonCard
}

describe('comparisonService store', () => {
  const a = card('a-card', ['d1-0001', 'd1-0002'])
  const b = card('b-card', ['d1-0002', 'd2-0003'])
  const make = () =>
    createComparisonStore({
      '../data/comparisons/two.json': () => Promise.resolve([b]),
      '../data/comparisons/one.json': () => Promise.resolve([a]),
      '../data/comparisons/empty.json': () => Promise.resolve([]),
    })

  it('lists all cards across files', async () => {
    const s = make()
    expect((await s.load()).map((c) => c.id).sort()).toEqual(['a-card', 'b-card'])
  })

  it('finds a card by id and returns undefined for unknown ids', async () => {
    const s = make()
    expect((await s.cardById('b-card'))?.id).toBe('b-card')
    expect(await s.cardById('nope')).toBeUndefined()
  })

  it('maps a question to every card that lists it, and to none otherwise', async () => {
    const s = make()
    expect((await s.cardsForQuestion('d1-0002')).map((c) => c.id).sort()).toEqual(['a-card', 'b-card'])
    expect((await s.cardsForQuestion('d1-0001')).map((c) => c.id)).toEqual(['a-card'])
    expect(await s.cardsForQuestion('d4-9999')).toEqual([])
  })

  it('sync lookup is empty before load and filled after', async () => {
    const s = make()
    expect(s.cardsForQuestionSync('d1-0001')).toEqual([])
    await s.load()
    expect(s.cardsForQuestionSync('d1-0001').map((c) => c.id)).toEqual(['a-card'])
  })

  it('shares one in-flight load and caches the result', async () => {
    const loader = vi.fn(() => Promise.resolve([a]))
    const s = createComparisonStore({ '../data/comparisons/x.json': loader })
    await Promise.all([s.load(), s.cardById('a-card'), s.cardsForQuestion('d1-0001')])
    await s.load()
    expect(loader).toHaveBeenCalledTimes(1)
  })

  it('does not cache a failure and succeeds on retry', async () => {
    const loader = vi
      .fn<() => Promise<ComparisonCard[]>>()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValue([a])
    const s = createComparisonStore({ '../data/comparisons/x.json': loader })
    await expect(s.load()).rejects.toBeInstanceOf(Error)
    expect(s.isLoaded()).toBe(false)
    expect((await s.load()).map((c) => c.id)).toEqual(['a-card'])
    expect(loader).toHaveBeenCalledTimes(2)
  })
})

describe('localizeCard', () => {
  it('replaces every text field at once and keeps links and dates from the English card', () => {
    const base = card('a', ['d1-0001'])
    const out = localizeCard(base, { ...base, title: 'Judul a', summary: 'Ringkasan yang cukup panjang.' })
    expect(out.title).toBe('Judul a')
    expect(out.summary).toBe('Ringkasan yang cukup panjang.')
    expect(out.relatedQuestionIds).toEqual(['d1-0001'])
    expect(localizeCard(base, undefined)).toBe(base)
  })
})
