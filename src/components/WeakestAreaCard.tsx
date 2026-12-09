import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../context/useApp'
import { useT } from '../i18n'
import { usePracticeArea } from '../hooks/usePracticeArea'
import { ErrorState } from './LoadState'
import { domainOfTask } from '../lib/domains'
import { MIN_ATTEMPTS, taskStatementStats, weakest } from '../lib/weakness'

export function WeakestAreaCard() {
  const { t } = useT()
  const { data } = useApp()
  const area = useMemo(() => weakest(taskStatementStats(data)), [data])
  const practice = usePracticeArea()

  return (
    <section className="card flex flex-col gap-4" aria-labelledby="weak-card-h">
      <h3 id="weak-card-h" className="h2">{t('weak.cardTitle')}</h3>
      {area ? (
        <div className={`dom-${domainOfTask(area.id)} flex items-start gap-3`}>
          <span className="dom-tile" aria-hidden="true">{area.id}</span>
          <div className="min-w-0">
            <p className="font-semibold leading-snug text-[var(--color-forest-ink)]">{area.title}</p>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              {t('weak.cardStat', { pct: area.pct ?? 0, n: area.attempts })}
            </p>
          </div>
        </div>
      ) : (
        <p className="text-sm text-[var(--text-secondary)]">{t('weak.cardNone', { min: MIN_ATTEMPTS })}</p>
      )}
      {practice.error && <ErrorState error={practice.error} onRetry={practice.retry} />}
      {practice.empty && (
        <p role="alert" className="text-sm font-semibold text-[var(--bad-text)]">{t('weak.noQuestions')}</p>
      )}
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
        {area && (
          <button
            type="button"
            className="btn-primary btn-sm"
            disabled={practice.loadingId !== null}
            onClick={() => practice.start(area)}
          >
            {practice.loadingId ? t('weak.starting') : t('weak.practice')}
          </button>
        )}
        <Link to="/weakness" className="btn btn-sm no-underline">{t('weak.cardLink')}</Link>
      </div>
    </section>
  )
}
