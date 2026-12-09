import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useT } from '../i18n'
import { ErrorState } from '../components/LoadState'
import { loadComparisons } from '../lib/comparisonService'
import type { ComparisonCard } from '../types/comparison'

type State =
  | { status: 'loading' }
  | { status: 'error'; error: unknown }
  | { status: 'ready'; cards: ComparisonCard[] }

function matchesQuery(card: ComparisonCard, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  return (
    card.title.toLowerCase().includes(q) || card.services.some((s) => s.name.toLowerCase().includes(q))
  )
}

export default function Compare() {
  const { t } = useT()
  const [state, setState] = useState<State>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [query, setQuery] = useState('')

  useEffect(() => {
    let cancelled = false
    loadComparisons().then(
      (cards) => !cancelled && setState({ status: 'ready', cards }),
      (error: unknown) => !cancelled && setState({ status: 'error', error }),
    )
    return () => {
      cancelled = true
    }
  }, [attempt])

  const retry = () => {
    setState({ status: 'loading' })
    setAttempt((n) => n + 1)
  }

  const loaded = state.status === 'ready' ? state.cards : undefined
  const cards = useMemo(() => loaded ?? [], [loaded])
  const shown = useMemo(() => cards.filter((c) => matchesQuery(c, query)), [cards, query])

  return (
    <div className="grid gap-6">
      <header className="grid gap-2">
        <h1 className="h1">{t('compare.title')}</h1>
        <p className="prose-read text-[var(--text-secondary)]">{t('compare.intro')}</p>
      </header>

      {state.status === 'loading' && (
        <div role="status" aria-live="polite" className="card muted py-10 text-center text-sm">
          {t('compare.loading')}
        </div>
      )}

      {state.status === 'error' && <ErrorState error={state.error} onRetry={retry} />}

      {state.status === 'ready' && cards.length === 0 && (
        <section className="card grid justify-items-center gap-3 py-10 text-center" aria-labelledby="compare-empty">
          <h2 id="compare-empty" className="h2 text-[var(--color-forest-ink)]">
            {t('compare.emptyTitle')}
          </h2>
          <p className="muted max-w-prose">{t('compare.emptyBody')}</p>
          <Link to="/practice" className="btn btn-primary no-underline font-semibold">
            {t('compare.emptyAction')}
          </Link>
        </section>
      )}

      {state.status === 'ready' && cards.length > 0 && (
        <>
          <div className="grid max-w-md gap-1.5">
            <label htmlFor="compare-search" className="label">
              {t('compare.searchLabel')}
            </label>
            <input
              id="compare-search"
              type="search"
              className="field"
              autoComplete="off"
              spellCheck={false}
              placeholder={t('compare.searchPlaceholder')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <p className="muted text-sm" role="status" aria-live="polite">
            {shown.length === 1 ? t('compare.resultsOne') : t('compare.results', { n: shown.length })}
          </p>

          {shown.length === 0 ? (
            <p className="card muted">
              {t('compare.noMatch', { q: query.trim() })}
            </p>
          ) : (
            <ul className="grid list-none gap-4 p-0 md:grid-cols-2 xl:grid-cols-3">
              {shown.map((c) => (
                <li key={c.id}>
                  <Link
                    to={`/compare/${c.id}`}
                    className="card flex h-full flex-col gap-4 no-underline transition-colors hover:border-[var(--border-strong)]"
                    aria-label={t('compare.openLabel', { title: c.title })}
                  >
                    <h2 className="h2">{c.title}</h2>
                    <ul className="flex list-none flex-wrap gap-1.5 p-0">
                      {c.services.map((s, i) => (
                        <li key={s.name} className={`svc-${(i % 7) + 1} kw gap-1.5`}>
                          <span className="svc-name font-mono font-bold">{'ABCDEFGH'[i]}</span>
                          {s.name}
                        </li>
                      ))}
                    </ul>
                    <p className="leading-relaxed text-[var(--text-secondary)]">{c.summary}</p>
                    <p className="mt-auto border-t border-[var(--border-subtle)] pt-3 text-sm font-semibold text-[var(--muted)]">
                      {t('compare.services', { n: c.services.length })} · {t('compare.scenarioCount', { n: c.scenarios.length })}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
