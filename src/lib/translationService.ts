import { useCallback, useEffect, useState } from 'react'
import type { DomainId, Lang, Question, TranslationEntry, TranslationFile } from '../types/question'
import { domainOf } from './questionIndex'
import { toChunkLoadError } from './chunkError'
import { localize, type LocalizedQuestion } from './questionService'

type Loaders = Record<string, () => Promise<TranslationFile>>

/**
 * Per-domain Indonesian translation store. Same semantics as `loadDomain` in questionService:
 * cached per domain, concurrent calls share one import, failures are not cached.
 *
 * Stale entries (translatedFromVersion differing from the current English hash) are still shown.
 * `npm run validate` fails on stale entries, so none ship, and hashing every entry in the browser
 * would only add cost and pull the hash code into the review path.
 */
export function createTranslationStore(loaders: Loaders) {
  const cache = new Map<DomainId, TranslationFile>()
  const inflight = new Map<DomainId, Promise<TranslationFile>>()

  function load(d: DomainId): Promise<TranslationFile> {
    const hit = cache.get(d)
    if (hit) return Promise.resolve(hit)
    const running = inflight.get(d)
    if (running) return running
    const loader = loaders[`../data/translations/id/d${d}.json`]
    if (!loader) return Promise.reject(new Error(`No translation file for domain ${d}`))
    const p = loader().then(
      (file) => {
        cache.set(d, file)
        inflight.delete(d)
        return file
      },
      (err: unknown) => {
        inflight.delete(d)
        throw toChunkLoadError(err)
      },
    )
    inflight.set(d, p)
    return p
  }

  /** Entry for `id` only if its domain file is already loaded. */
  function getSync(id: string): TranslationEntry | undefined {
    const d = domainOf(id)
    return d ? cache.get(d)?.[id] : undefined
  }

  /** Loads the domain of `id` and returns its entry, or undefined when none exists. */
  async function get(id: string): Promise<TranslationEntry | undefined> {
    const d = domainOf(id)
    if (!d) return undefined
    return (await load(d))[id]
  }

  /** True once the domain file of `id` has loaded, even if it holds no entry for `id`. */
  function isLoaded(id: string): boolean {
    const d = domainOf(id)
    return !!d && cache.has(d)
  }

  return { load, getSync, get, isLoaded }
}

const store = createTranslationStore(
  import.meta.glob('../data/translations/id/d[1-4].json', { import: 'default' }) as Loaders,
)

/** Loads one domain's Indonesian translations (lazy chunk). */
export const loadTranslations = store.load

/** Entry for `id` if its domain is already loaded, else undefined. */
export const getTranslationSync = store.getSync

/** Entry for `id`, loading its domain on demand; undefined when the question has no translation. */
export const getTranslationEntry = store.get

/** Question localized to `lang` using whatever translation is loaded; English fields fill any gap. */
export function localizeLoaded(q: Question, lang?: Lang): LocalizedQuestion {
  return localize(q, lang, lang === 'id' ? getTranslationSync(q.id) : undefined)
}

export type TranslationStatus = 'idle' | 'loading' | 'ready' | 'error'

export interface UseTranslation {
  entry: TranslationEntry | undefined
  status: TranslationStatus
  retry: () => void
}

/** Loads the translation for `question`. With `enabled` false nothing is imported. */
export function useTranslation(question: Pick<Question, 'id'> | undefined, enabled: boolean): UseTranslation {
  const id = question?.id
  const [tick, setTick] = useState(0)
  const [state, setState] = useState<{ key: string; status: TranslationStatus }>({ key: '', status: 'idle' })
  const key = `${id ?? ''}#${tick}`
  const active = enabled && !!id && !!domainOf(id)

  useEffect(() => {
    if (!active || !id || store.isLoaded(id)) return
    let cancelled = false
    store.get(id).then(
      () => !cancelled && setState({ key, status: 'ready' }),
      () => !cancelled && setState({ key, status: 'error' }),
    )
    return () => {
      cancelled = true
    }
  }, [active, id, key])

  const retry = useCallback(() => setTick((t) => t + 1), [])
  // Derived during render: a loaded domain is ready at once; a result for another key means loading.
  const status: TranslationStatus = !active
    ? 'idle'
    : id && store.isLoaded(id)
      ? 'ready'
      : state.key === key
        ? state.status
        : 'loading'
  return { entry: active && status === 'ready' && id ? store.getSync(id) : undefined, status, retry }
}
