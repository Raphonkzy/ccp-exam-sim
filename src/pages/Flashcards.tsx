import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import blueprint from '../data/blueprint.json'
import { useApp } from '../context/useApp'
import { useNow } from '../hooks/useNow'
import { useT } from '../i18n'
import type { DictKey } from '../i18n/en'
import { deckCounts } from '../lib/flashcards'

export default function Flashcards() {
  const { t } = useT()
  const { data } = useApp()
  const now = useNow()
  const counts = useMemo(() => deckCounts(data, now), [data, now])
  const zero = { total: 0, due: 0 }

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-5">
      <header className="grid gap-2">
        <h1 className="h1 text-[var(--color-forest-ink)]">{t('flash.title')}</h1>
        <p className="text-sm text-[var(--text-secondary)]">{t('flash.intro')}</p>
      </header>

      {blueprint.domains.map((d) => {
        const dc = counts.byDomain[String(d.id)] ?? zero
        const name = t('flash.domainLabel', { id: d.id, name: t(`domain.${d.id}` as DictKey) })
        return (
          <section key={d.id} className={`dom-${d.id} dom-card grid gap-3 p-5 sm:p-6`} aria-labelledby={`flash-d${d.id}`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 id={`flash-d${d.id}`} className="h2 flex items-center gap-3 break-words text-[var(--color-forest-ink)]">
                  <span className="dom-tile" aria-hidden="true">D{d.id}</span>
                  {name}
                </h2>
                <p className="text-sm text-[var(--text-secondary)]">{t('flash.counts', { total: dc.total, due: dc.due })}</p>
              </div>
              <Link
                to={`/flashcards/run?domain=${d.id}`}
                className="btn btn-primary"
                aria-label={t('flash.studyLabel', { name, total: dc.total, due: dc.due })}
              >
                {t('flash.study')}
              </Link>
            </div>
            <ul aria-label={t('flash.taskList')} className="grid gap-2 border-t border-[var(--border)] pt-3">
              {d.taskStatements.map((ts) => {
                const c = counts.byTaskStatement[ts.id] ?? zero
                const label = `${ts.id} ${ts.title}`
                return (
                  <li key={ts.id} className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1 basis-48">
                      <p className="break-words text-sm font-semibold text-[var(--color-forest-ink)]">{label}</p>
                      <p className="text-sm text-[var(--text-secondary)]">{t('flash.counts', { total: c.total, due: c.due })}</p>
                    </div>
                    <Link
                      to={`/flashcards/run?task=${ts.id}`}
                      className="btn"
                      aria-label={t('flash.studyLabel', { name: label, total: c.total, due: c.due })}
                    >
                      {t('flash.study')}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
