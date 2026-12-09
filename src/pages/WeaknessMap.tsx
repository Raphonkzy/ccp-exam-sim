import { useMemo } from 'react'
import { useApp } from '../context/useApp'
import { useT } from '../i18n'
import type { DictKey } from '../i18n/en'
import { usePracticeArea } from '../hooks/usePracticeArea'
import { ErrorState } from '../components/LoadState'
import {
  MIN_ATTEMPTS,
  domainStats,
  taskStatementStats,
  weakest,
  type AreaStat,
  type AreaStatus,
} from '../lib/weakness'

const STATUS_STYLE: Record<AreaStatus, string> = {
  weak: 'border-rose-700 bg-rose-100 text-rose-900',
  ok: 'border-emerald-700 bg-emerald-100 text-emerald-900',
  insufficient: 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-secondary)]',
}

export default function WeaknessMap() {
  const { t } = useT()
  const { data } = useApp()
  const practice = usePracticeArea()
  const tasks = useMemo(() => taskStatementStats(data), [data])
  const domains = useMemo(() => domainStats(data), [data])
  const worst = useMemo(() => weakest(tasks), [tasks])
  const busy = practice.loadingId !== null

  const statusText = (a: AreaStat) =>
    a.status === 'insufficient'
      ? `${t('weak.status.insufficient')} (${t('weak.moreNeeded', { n: MIN_ATTEMPTS - a.attempts })})`
      : t(`weak.status.${a.status}` as DictKey)

  return (
    <div className="grid gap-6">
      <header className="grid gap-2">
        <h1 className="h1 text-[var(--color-forest-ink)]">{t('weak.title')}</h1>
        <p className="text-sm text-[var(--text-secondary)]">{t('weak.intro', { min: MIN_ATTEMPTS })}</p>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            className="btn-primary disabled:opacity-50"
            disabled={!worst || busy}
            aria-describedby={worst ? undefined : 'weak-need-min'}
            onClick={() => worst && practice.start(worst)}
          >
            {busy && practice.loadingId === worst?.id ? t('weak.starting') : t('weak.practiceWeakest')}
          </button>
          {!worst && (
            <p id="weak-need-min" className="text-sm text-[var(--text-secondary)]">
              {t('weak.needMin', { min: MIN_ATTEMPTS })}
            </p>
          )}
        </div>
        {practice.error && <ErrorState error={practice.error} onRetry={practice.retry} />}
        {practice.empty && (
          <p role="alert" className="text-sm font-semibold text-rose-700 dark:text-rose-400">
            {t('weak.noQuestions')}
          </p>
        )}
      </header>

      {domains.map((d) => (
        <section key={d.id} className={`dom-${d.id} dom-card grid gap-3 p-5 sm:p-6`} aria-labelledby={`weak-d${d.id}`}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id={`weak-d${d.id}`} className="h2 flex items-center gap-3 text-[var(--color-forest-ink)]">
              <span className="dom-tile" aria-hidden="true">D{d.id}</span>
              {t('weak.domainHeading', { id: d.id, name: d.title })}
            </h2>
            <span className="text-sm font-semibold text-[var(--color-forest-ink)]">
              {d.pct === null || d.status === 'insufficient'
                ? t('weak.domainNoData')
                : t('weak.domainSummary', { pct: d.pct, n: d.attempts })}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] text-sm font-semibold text-[var(--muted)]">
                  <th scope="col" className="py-2 pr-3">{t('weak.colArea')}</th>
                  <th scope="col" className="py-2 pr-3">{t('weak.colAccuracy')}</th>
                  <th scope="col" className="py-2 pr-3">{t('weak.colAnswers')}</th>
                  <th scope="col" className="py-2 pr-3">{t('weak.colStatus')}</th>
                  <th scope="col" className="py-2"><span className="sr-only">{t('weak.practice')}</span></th>
                </tr>
              </thead>
              <tbody>
                {tasks
                  .filter((a) => a.domain === d.domain)
                  .map((a) => (
                    <tr key={a.id} className="border-b border-[var(--border)]/40 align-top">
                      <th scope="row" className="py-2 pr-3 font-semibold text-[var(--color-forest-ink)]">
                        {a.id} {a.title}
                      </th>
                      <td className="py-2 pr-3 font-mono font-bold">
                        {a.pct === null ? t('weak.noPct') : `${a.pct}%`}
                        <div className="dom-bar mt-1 w-20" aria-hidden="true"><span style={{ width: `${a.pct ?? 0}%` }} /></div>
                      </td>
                      <td className="py-2 pr-3 text-[var(--text-secondary)]">
                        {t('weak.answersOf', { n: a.attempts, unique: a.uniqueAnswered, total: a.totalQuestions })}
                      </td>
                      <td className="py-2 pr-3">
                        <span className={`inline-block rounded-full border px-2 py-0.5 text-xs font-semibold ${STATUS_STYLE[a.status]}`}>
                          {statusText(a)}
                        </span>
                      </td>
                      <td className="py-2 text-right">
                        <button
                          type="button"
                          className="btn btn-sm font-semibold disabled:opacity-50"
                          disabled={busy}
                          aria-label={t('weak.practiceLabel', { id: a.id, title: a.title })}
                          onClick={() => practice.start(a)}
                        >
                          {practice.loadingId === a.id ? t('weak.starting') : t('weak.practice')}
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  )
}
