import { describe, expect, it } from 'vitest'
import type { Question } from '../types/question'
import { buildDeck, cardContent, deckCounts } from './flashcards'
import { indexCounts } from './questionIndex'

const TZ = 'UTC'
const DAY = 86_400_000
const now = Date.UTC(2025, 0, 10, 12)
const qs = (...ids: string[]) => ids.map((id) => ({ id }))
const fixed = () => 0.5

describe('buildDeck', () => {
  it('orders due, then new, then rest by oldest review', () => {
    const data = {
      flashReviews: {
        'd1-0001': [{ ts: now - 5 * DAY, knew: false }], // due (since day -4)
        'd1-0002': [{ ts: now - 2 * DAY, knew: true }], // reviewed, not scheduled
        'd1-0003': [{ ts: now - 9 * DAY, knew: true }], // reviewed longer ago
        'd1-0004': [{ ts: now, knew: false }], // wrong today: due tomorrow
      },
    }
    const deck = buildDeck(qs('d1-0004', 'd1-0003', 'd1-0002', 'd1-0001', 'd1-0005'), data, undefined, now, fixed, 20, TZ)
    expect(deck.map((c) => [c.id, c.group])).toEqual([
      ['d1-0001', 'due'],
      ['d1-0005', 'new'],
      ['d1-0003', 'rest'],
      ['d1-0002', 'rest'],
      ['d1-0004', 'rest'],
    ])
  })

  it('filters by domain and task statement, drops duplicates and unknown ids', () => {
    const input = qs('d1-0001', 'd1-0001', 'd2-0001', 'd9-9999')
    const none = { flashReviews: {} }
    expect(buildDeck(input, none, { kind: 'domain', domain: 1 }, now, fixed).map((c) => c.id)).toEqual(['d1-0001'])
    expect(buildDeck(input, none, { kind: 'task', taskStatement: '1.1' }, now, fixed).map((c) => c.id)).toEqual(['d1-0001'])
    expect(buildDeck(input, none, { kind: 'task', taskStatement: '4.1' }, now, fixed)).toEqual([])
  })

  it('caps the session size and is deterministic for a given rng', () => {
    const ids = qs('d1-0001', 'd1-0002', 'd1-0003', 'd1-0004', 'd1-0005')
    const none = { flashReviews: {} }
    const a = buildDeck(ids, none, undefined, now, () => 0.3, 3)
    const b = buildDeck(ids, none, undefined, now, () => 0.3, 3)
    expect(a).toHaveLength(3)
    expect(a).toEqual(b)
  })
})

describe('deckCounts', () => {
  it('counts totals from the index and due cards from flashReviews', () => {
    const data = { flashReviews: { 'd1-0001': [{ ts: now - 5 * DAY, knew: false }] } }
    const c = deckCounts(data, now, TZ)
    expect(c.byDomain['1'].total).toBe(indexCounts.byDomain['1'])
    expect(c.byDomain['1'].due).toBe(1)
    expect(c.byTaskStatement['1.1'].due).toBe(1)
    expect(c.byDomain['2'].due).toBe(0)
  })
})

describe('cardContent', () => {
  const q = {
    id: 'd1-0001',
    question: 'What is X?',
    options: [
      { id: 'A', text: 'one' },
      { id: 'B', text: 'two' },
    ],
    correctOptionIds: ['B'],
    explanation: 'e',
    optionExplanations: {},
    keyConcept: 'English concept',
    sourceUrl: 'https://docs.aws.amazon.com/',
  } as unknown as Question

  it('uses English by default and Indonesian when on and translated', () => {
    expect(cardContent(q, false, { keyConcept: 'Konsep' })).toMatchObject({
      front: 'What is X?',
      keyConcept: 'English concept',
      translated: false,
      correctAnswers: ['two'],
    })
    expect(cardContent(q, true, { keyConcept: 'Konsep' })).toMatchObject({ keyConcept: 'Konsep', translated: true })
  })

  it('falls back to English when no translation exists', () => {
    expect(cardContent(q, true)).toMatchObject({ keyConcept: 'English concept', translated: false })
  })
})
