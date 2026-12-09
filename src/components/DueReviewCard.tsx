import { useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useApp } from '../context/useApp'
import { useAuth } from '../context/useAuth'
import { useT } from '../i18n'
import { dayToString } from '../lib/dates'
import { selectReviewIds, startSession } from '../lib/reviewSession'
import { dueItems, nextDueDay, questionSchedule } from '../lib/srs'

export function DueReviewCard({ now }: { now: number }) {
  const { t } = useT()
  const { data, setActivePractice } = useApp()
  const { user } = useAuth()
  const navigate = useNavigate()
  const schedule = useMemo(() => questionSchedule(data, now), [data, now])
  const due = useMemo(() => dueItems(schedule, now), [schedule, now])
  const next = nextDueDay(schedule)

  const status =
    due.length > 0
      ? t('due.hint')
      : next === null
        ? t('due.noneScheduled')
        : `${t('due.none')} ${t('due.next', { date: dayToString(next) })}`

  return (
    <section className="card flex flex-col gap-4" aria-labelledby="due-review-h">
      <h3 id="due-review-h" className="h2">{t('due.title')}</h3>
      <div>
        <p className="num text-4xl font-bold text-[var(--color-forest-ink)]">
          {due.length}
          <span className="text-lg text-[var(--muted)]"> {due.length === 1 ? t('due.unitOne') : t('due.unit')}</span>
        </p>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">{status}</p>
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          className="btn-primary btn-sm"
          disabled={due.length === 0}
          onClick={() => startSession(selectReviewIds(due), { setActivePractice, navigate })}
        >
          {t('due.reviewNow')}
        </button>
        {user && (
          <Link to="/mistakes" className="btn btn-sm no-underline">{t('due.openMistakes')}</Link>
        )}
      </div>
    </section>
  )
}
