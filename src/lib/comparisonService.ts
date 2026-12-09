import type { ComparisonCard, ComparisonCardText } from '../types/comparison'
import { toChunkLoadError } from './chunkError'

type Loaders = Record<string, () => Promise<ComparisonCard[]>>

/**
 * Lazy store for Comparison_Cards. Same semantics as `loadDomain` in questionService:
 * the result is cached, concurrent calls share one import, and failures are not cached
 * (a later call retries). Card content lives in separate chunks, never in the Main_Chunk.
 *
 * The reverse index (question id -> card ids) is derived from `relatedQuestionIds` once per
 * successful load. The design keeps no separate generated index, so the link lookup loads the
 * (small) card files on first use; callers treat a rejection as "no link".
 */
export function createComparisonStore(loaders: Loaders) {
  let cards: ComparisonCard[] | undefined
  let byId: Map<string, ComparisonCard> | undefined
  let byQuestion: Map<string, string[]> | undefined
  let inflight: Promise<ComparisonCard[]> | undefined

  function build(all: ComparisonCard[]) {
    cards = all
    byId = new Map()
    byQuestion = new Map()
    for (const c of all) {
      if (!byId.has(c.id)) byId.set(c.id, c)
      for (const qid of new Set(c.relatedQuestionIds)) {
        const ids = byQuestion.get(qid)
        if (ids) ids.push(c.id)
        else byQuestion.set(qid, [c.id])
      }
    }
  }

  /** Loads every card (all batch files), in file-name order. */
  function load(): Promise<ComparisonCard[]> {
    if (cards) return Promise.resolve(cards)
    if (inflight) return inflight
    const entries = Object.entries(loaders).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    const p = Promise.all(entries.map(([, loader]) => loader())).then(
      (files) => {
        build(files.flat())
        inflight = undefined
        return cards as ComparisonCard[]
      },
      (err: unknown) => {
        inflight = undefined
        throw toChunkLoadError(err)
      },
    )
    inflight = p
    return p
  }

  /** Card with this id, or undefined when none exists. */
  async function cardById(id: string): Promise<ComparisonCard | undefined> {
    await load()
    return byId?.get(id)
  }

  /** Cards whose `relatedQuestionIds` contain `qid`; empty when none. */
  async function cardsForQuestion(qid: string): Promise<ComparisonCard[]> {
    await load()
    const out: ComparisonCard[] = []
    for (const id of byQuestion?.get(qid) ?? []) {
      const c = byId?.get(id)
      if (c) out.push(c)
    }
    return out
  }

  /** Same as `cardsForQuestion` but only from already loaded data; empty before the first load. */
  function cardsForQuestionSync(qid: string): ComparisonCard[] {
    return (byQuestion?.get(qid) ?? []).flatMap((id) => {
      const c = byId?.get(id)
      return c ? [c] : []
    })
  }

  function isLoaded(): boolean {
    return !!cards
  }

  return { load, cardById, cardsForQuestion, cardsForQuestionSync, isLoaded }
}

const store = createComparisonStore(
  import.meta.glob('../data/comparisons/*.json', { import: 'default' }) as Loaders,
)

/** Loads all Comparison_Cards (lazy chunks). */
export const loadComparisons = store.load

/** Card by id, loading on demand; undefined when unknown. */
export const cardById = store.cardById

/** Cards that list `qid` in `relatedQuestionIds`, loading on demand. */
export const cardsForQuestion = store.cardsForQuestion

/** Like `cardsForQuestion`, from loaded data only. */
export const cardsForQuestionSync = store.cardsForQuestionSync

export const comparisonsLoaded = store.isLoaded

/* Indonesian overlay: loaded only when the learner turns Indonesian on. */
type TextLoaders = Record<string, () => Promise<ComparisonCardText[]>>

export function createOverlayStore(loaders: TextLoaders) {
  let byId: Map<string, ComparisonCardText> | undefined
  let inflight: Promise<Map<string, ComparisonCardText>> | undefined
  function load(): Promise<Map<string, ComparisonCardText>> {
    if (byId) return Promise.resolve(byId)
    if (inflight) return inflight
    const p = Promise.all(Object.values(loaders).map((l) => l())).then(
      (files) => {
        byId = new Map(files.flat().map((c) => [c.id, c]))
        inflight = undefined
        return byId
      },
      (err: unknown) => {
        inflight = undefined
        throw toChunkLoadError(err)
      },
    )
    inflight = p
    return p
  }
  return { load }
}

const overlay = createOverlayStore(
  import.meta.glob('../data/comparisons/id/*.json', { import: 'default' }) as TextLoaders,
)

/** Indonesian text for a card, or undefined when there is none. */
export async function indonesianCard(id: string): Promise<ComparisonCardText | undefined> {
  return (await overlay.load()).get(id)
}

/**
 * Whole-card switch: the overlay replaces every text field at once, so a screen shows one
 * language. Links, sources and dates always come from the English card.
 */
export function localizeCard(card: ComparisonCard, text: ComparisonCardText | undefined): ComparisonCard {
  if (!text || text.id !== card.id) return card
  const { id: _id, ...fields } = text
  void _id
  return { ...card, ...fields }
}
