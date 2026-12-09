import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../context/useApp'
import { useT } from '../i18n'
import { ReviewItem } from '../components/ReviewItem'
import { ErrorState, LoadingState } from '../components/LoadState'
import { useQuestions } from '../hooks/useQuestions'
import { useNow } from '../hooks/useNow'
import { dayToString } from '../lib/dates'
import { selectReviewIds, startSession } from '../lib/reviewSession'
import { dueItems, nextDueDay, questionSchedule } from '../lib/srs'
import { latestWrongIds, wrongCount } from '../lib/stats'

type Tab = 'due' | 'all'

export default function MistakeBank() {
  const { t } = useT()
  const { data, setActivePractice } = useApp()
  const navigate = useNavigate()
  const now = useNow()
  const [tab, setTab] = useState<Tab>('all')

  const wrongIds = latestWrongIds(data)
  const schedule = useMemo(() => questionSchedule(data, now), [data, now])
  const due = useMemo(() => dueItems(schedule, now), [schedule, now])
  const scheduled = useMemo(
    () => [...schedule.values()].sort((a, b) => a.dueDay - b.dueDay || (a.id < b.id ? -1 : 1)),
    [schedule],
  )
  const next = nextDueDay(schedule)
  const overdueById = new Map(due.map((d) => [d.id, d.overdueDays]))

  const ids = useMemo(() => [...new Set([...wrongIds, ...scheduled.map((s) => s.id)])], [wrongIds, scheduled])
  const { status, questions, error, retry } = useQuestions({ ids })
  const byId = new Map(questions.map((q) => [q.id, q]))
  const wrongSet = new Set(wrongIds)
  const wrongQuestions = questions.filter((q) => wrongSet.has(q.id))

  const session = (list: readonly { id: string }[]) =>
    startSession(list.map((x) => x.id), { setActivePractice, navigate })

  function overdueLabel(days: number): string {
    return days === 0 ? t('mistakes.dueToday') : days === 1 ? t('mistakes.overdueOne') : t('mistakes.overdue', { n: days })
  }

  function renderList(list: { id: string; extra: string }[]) {
    return (
      <ul className="grid gap-6 p-0 list-none">
        {list.map(({ id, extra }) => {
          const q = byId.get(id)
          if (!q) return null
          const last = data.answers[id]
          return (
            <li key={id} className="list-none">
              <ReviewItem
                question={q}
                selected={last[last.length - 1].selected}
                extra={extra}
                showLabel={t('mistakes.show')}
                hideLabel={t('mistakes.hide')}
              />
            </li>
          )
        })}
      </ul>
    )
  }

  const empty = (
    <div className="card py-10 text-center">
      <p className="text-lg font-semibold">{t('mistakes.empty')}</p>
      <p className="muted mt-1">{t('mistakes.emptyHint')}</p>
    </div>
  )

  let body
  if (ids.length === 0) {
    body =
      tab === 'due' ? (
        <div className="card py-10 text-center">
          <p className="text-lg font-semibold">{t('mistakes.dueEmpty')}</p>
          <p className="muted mt-1">{t('mistakes.dueEmptyHint')}</p>
        </div>
      ) : (
        empty
      )
  } else if (status === 'loading') {
    body = <LoadingState />
  } else if (status === 'error') {
    body = <ErrorState onRetry={retry} error={error} />
  } else if (tab === 'all') {
    body =
      wrongQuestions.length === 0
        ? empty
        : renderList(
            wrongQuestions.map((q) => ({ id: q.id, extra: t('mistakes.timesWrong', { n: wrongCount(data, q.id) }) })),
          )
  } else {
    body = (
      <div className="grid gap-4">
        {due.length === 0 && next !== null && (
          <p className="muted">{t('due.next', { date: dayToString(next) })}</p>
        )}
        {renderList(
          scheduled.map((s) => ({
            id: s.id,
            extra: `${t('mistakes.dueMeta', { step: s.step, date: dayToString(s.dueDay) })} · ${
              overdueById.has(s.id) ? overdueLabel(overdueById.get(s.id) ?? 0) : ''
            }`.replace(/ · $/, ''),
          })),
        )}
      </div>
    )
  }

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="h1 text-[var(--color-forest-ink)]">{t('mistakes.title')}</h1>
          <p className="text-sm text-[var(--muted)] mt-1">{t('mistakes.subtitle')}</p>
        </div>
        {tab === 'all' && status === 'ready' && wrongQuestions.length > 0 && (
          <button
            type="button"
            className="btn-primary inline-flex items-center gap-1.5"
            onClick={() => session(wrongQuestions)}
          >
            <span>{t('mistakes.practiceAll', { n: wrongQuestions.length })}</span>
          </button>
        )}
        {tab === 'due' && (
          <button
            type="button"
            className="btn-primary inline-flex items-center gap-1.5 disabled:opacity-50"
            disabled={due.length === 0}
            onClick={() => session(selectReviewIds(due).map((id) => ({ id })))}
          >
            <span>{t('due.reviewNow')}</span>
          </button>
        )}
      </div>

      <div role="tablist" className="flex gap-2">
        {(['due', 'all'] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            className={`btn btn-sm text-sm font-semibold ${tab === k ? 'btn-primary' : ''}`}
            onClick={() => setTab(k)}
          >
            {k === 'due' ? t('mistakes.tabDue') : t('mistakes.tabAll')}
          </button>
        ))}
      </div>

      {body}
    </div>
  )
}
