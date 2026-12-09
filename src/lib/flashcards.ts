import type { AppData } from '../types/progress'
import type { DomainId, Question, TranslationEntry } from '../types/question'
import { dueItems, flashSchedule } from './srs'
import { indexById, questionIndex } from './questionIndex'
import { localize } from './questionService'

/** Deck filter: a whole domain or a single task statement ('1.1'). */
export type DeckFilter = { kind: 'domain'; domain: DomainId } | { kind: 'task'; taskStatement: string }

/** Default number of cards per session. */
export const DEFAULT_SESSION_SIZE = 20

export type CardGroup = 'due' | 'new' | 'rest'

export interface DeckCard {
  /** Question id; one card per question. */
  id: string
  group: CardGroup
}

export interface CardContent {
  /** Front: the question text, used as the prompt. */
  front: string
  /** Back: keyConcept, Indonesian when requested and available. */
  keyConcept: string
  /** True when `keyConcept` is the Indonesian text. */
  translated: boolean
  /** Text of the correct option(s), English. */
  correctAnswers: string[]
  sourceUrl: string
}

function matches(id: string, filter: DeckFilter | undefined): boolean {
  const e = indexById.get(id)
  if (!e) return false
  if (!filter) return true
  return filter.kind === 'domain' ? Number(id[1]) === filter.domain : e.taskStatement === filter.taskStatement
}

function shuffle<T>(items: T[], rng: () => number): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(rng() * (i + 1)))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/**
 * Builds a flashcard deck: one card per question in the filter (duplicates and
 * ids outside the Question_Index are dropped). Order: due cards, never-reviewed
 * cards, then the rest by oldest latest review first (ties: id ascending).
 * Due and new groups are shuffled with `rng`. `limit` caps the session size.
 * Only `flashReviews` is read; answers never affect the deck.
 */
export function buildDeck(
  questions: readonly { id: string }[],
  data: Pick<AppData, 'flashReviews'>,
  filter: DeckFilter | undefined,
  now: number,
  rng: () => number = Math.random,
  limit: number = DEFAULT_SESSION_SIZE,
  tz?: string,
): DeckCard[] {
  const schedule = flashSchedule(data as AppData, now, tz)
  const dueIds = new Set(dueItems(schedule, now, tz).map((d) => d.id))
  const seen = new Set<string>()
  const due: string[] = []
  const fresh: string[] = []
  const rest: { id: string; ts: number }[] = []
  for (const { id } of questions) {
    if (seen.has(id) || !matches(id, filter)) continue
    seen.add(id)
    const recs = data.flashReviews[id] ?? []
    if (dueIds.has(id)) due.push(id)
    else if (recs.length === 0) fresh.push(id)
    else rest.push({ id, ts: Math.max(...recs.map((r) => r.ts)) })
  }
  rest.sort((a, b) => a.ts - b.ts || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const cards: DeckCard[] = [
    ...shuffle(due, rng).map((id): DeckCard => ({ id, group: 'due' })),
    ...shuffle(fresh, rng).map((id): DeckCard => ({ id, group: 'new' })),
    ...rest.map(({ id }): DeckCard => ({ id, group: 'rest' })),
  ]
  return cards.slice(0, Math.max(0, Math.floor(limit)))
}

export interface DeckCount {
  total: number
  due: number
}

/**
 * Card and due-card counts per domain ('1'..'4') and per task statement
 * ('1.1'...), from the Question_Index, without loading question bodies.
 */
export function deckCounts(
  data: Pick<AppData, 'flashReviews'>,
  now: number,
  tz?: string,
): { byDomain: Record<string, DeckCount>; byTaskStatement: Record<string, DeckCount> } {
  const dueIds = new Set(dueItems(flashSchedule(data as AppData, now, tz), now, tz).map((d) => d.id))
  const byDomain: Record<string, DeckCount> = {}
  const byTaskStatement: Record<string, DeckCount> = {}
  for (const e of questionIndex) {
    const isDue = dueIds.has(e.id) ? 1 : 0
    for (const [map, key] of [
      [byDomain, e.id[1]],
      [byTaskStatement, e.taskStatement],
    ] as const) {
      const c = (map[key] ??= { total: 0, due: 0 })
      c.total++
      c.due += isDue
    }
  }
  return { byDomain, byTaskStatement }
}

/**
 * Front and back text of a card. With `showIndonesian` and a translation
 * entry the back shows the Indonesian keyConcept; otherwise English.
 */
export function cardContent(q: Question, showIndonesian: boolean, entry?: Pick<TranslationEntry, 'keyConcept'>): CardContent {
  const loc = localize(q, showIndonesian ? 'id' : 'en', entry)
  return {
    front: q.question,
    keyConcept: loc.keyConcept,
    translated: loc.translated && loc.keyConcept !== q.keyConcept,
    correctAnswers: q.correctOptionIds.map((id) => q.options.find((o) => o.id === id)?.text ?? id),
    sourceUrl: q.sourceUrl,
  }
}
