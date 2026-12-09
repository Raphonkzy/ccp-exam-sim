import type { DomainId, Lang, Question, TranslationEntry } from '../types/question'
import { domainOf } from './questionIndex'
import { toChunkLoadError } from './chunkError'

export { questionIndex, indexById, indexCounts, taskStatementOf, domainOf } from './questionIndex'

const loaders = import.meta.glob('../data/questions/*.json', { import: 'default' }) as Record<
  string,
  () => Promise<Question[]>
>

const DOMAIN_IDS: readonly DomainId[] = [1, 2, 3, 4]

const cache = new Map<DomainId, Question[]>()
const inflight = new Map<DomainId, Promise<Question[]>>()
const byIdCache = new Map<string, Question>()

/** Loads one domain's questions. Cached per domain; concurrent calls share one import; failures are not cached. */
export function loadDomain(d: DomainId): Promise<Question[]> {
  const hit = cache.get(d)
  if (hit) return Promise.resolve(hit)
  const running = inflight.get(d)
  if (running) return running
  const loader = loaders[`../data/questions/d${d}.json`]
  if (!loader) return Promise.reject(new Error(`No question file for domain ${d}`))
  const p = loader().then(
    (qs) => {
      cache.set(d, qs)
      for (const q of qs) byIdCache.set(q.id, q)
      inflight.delete(d)
      return qs
    },
    (err: unknown) => {
      inflight.delete(d)
      throw toChunkLoadError(err)
    },
  )
  inflight.set(d, p)
  return p
}

/** All questions, domains 1 to 4 in order. */
export async function loadAllQuestions(): Promise<Question[]> {
  const parts = await Promise.all(DOMAIN_IDS.map(loadDomain))
  return parts.flat()
}

/** Questions for `ids`, input order kept; unknown ids dropped; loads only the domains needed. */
export async function loadQuestionsByIds(ids: string[]): Promise<Question[]> {
  const needed = new Set<DomainId>()
  for (const id of ids) {
    const d = domainOf(id)
    if (d) needed.add(d)
  }
  await Promise.all([...needed].map(loadDomain))
  return ids.map((id) => byIdCache.get(id)).filter((q): q is Question => !!q)
}

export async function getQuestion(id: string): Promise<Question | undefined> {
  const d = domainOf(id)
  if (!d) return undefined
  await loadDomain(d)
  return byIdCache.get(id)
}

/** Returns the question only if its domain is already loaded. */
export const getQuestionSync = (id: string): Question | undefined => byIdCache.get(id)

/** Fire-and-forget warm-up of all domains; failures are ignored (they can be retried later). */
export function prefetchAll(): void {
  for (const d of DOMAIN_IDS) loadDomain(d).catch(() => {})
}

export const tagsOf = (questions: readonly Question[]): string[] =>
  Array.from(new Set(questions.flatMap((q) => q.tags))).sort((a, b) => a.localeCompare(b))

export const getTranslation = (_id: string, _lang?: Lang): TranslationEntry | undefined => undefined

export interface LocalizedQuestion {
  question: string
  options: { id: string; text: string; english: string }[]
  explanation: string
  optionExplanations: Record<string, string>
  keyConcept: string
  translated: boolean
  missingTranslation: boolean
  english: {
    question: string
    explanation: string
    optionExplanations: Record<string, string>
    keyConcept: string
  }
}

type EntryLike = Partial<Omit<TranslationEntry, 'translatedFromVersion'>>

/** Without an entry the result is the English question. With one, each field falls back to English when absent. */
export function localize(q: Question, lang?: Lang, entry?: EntryLike): LocalizedQuestion {
  const english = {
    question: q.question,
    explanation: q.explanation,
    optionExplanations: q.optionExplanations,
    keyConcept: q.keyConcept,
  }
  const use = lang === 'id' && entry ? entry : undefined
  const optionExplanations: Record<string, string> = { ...q.optionExplanations }
  if (use?.optionExplanations) {
    for (const [k, v] of Object.entries(use.optionExplanations)) if (v && k in optionExplanations) optionExplanations[k] = v
  }
  return {
    question: use?.question || q.question,
    options: q.options.map((o) => ({ id: o.id, text: use?.options?.[o.id] || o.text, english: o.text })),
    explanation: use?.explanation || q.explanation,
    optionExplanations,
    keyConcept: use?.keyConcept || q.keyConcept,
    translated: !!use,
    missingTranslation: lang === 'id' && !entry,
    english,
  }
}
