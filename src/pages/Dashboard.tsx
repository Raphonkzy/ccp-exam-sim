import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useApp } from '../context/useApp'
import { useAuth } from '../context/useAuth'
import { AuthModal } from '../components/AuthModal'
import { useT } from '../i18n'
import type { DictKey } from '../i18n/en'
import { indexCounts } from '../lib/questionIndex'
import { DailyGoalCard } from '../components/DailyGoalCard'
import { DueReviewCard } from '../components/DueReviewCard'
import { WeakestAreaCard } from '../components/WeakestAreaCard'
import { useNow } from '../hooks/useNow'
import { DOMAINS, domainQuestionCount, domainTaskCount } from '../lib/domains'
import { PASS_SCORE } from '../lib/scoring'
import { domainAccuracy, overall } from '../lib/stats'

function Blueprint() {
  const { t } = useT()
  return (
    <div className="mt-8 border-t border-[var(--border-subtle)] pt-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-bold text-[var(--color-forest-ink)]">{t('dash.blueprint')}</h2>
        <span className="text-sm text-[var(--muted)]">{t('dash.blueprintNote')}</span>
      </div>
      <div className="mt-3 flex h-3 overflow-hidden rounded-full" aria-hidden="true">
        {DOMAINS.map((d) => (
          <span key={d.id} className={`dom-${d.id} block h-full`} style={{ width: `${d.weight}%`, background: 'var(--dc)' }} />
        ))}
      </div>
      <ul className="mt-3 grid list-none grid-cols-2 gap-x-4 gap-y-2 p-0 sm:grid-cols-4">
        {DOMAINS.map((d) => (
          <li key={d.id} className={`dom-${d.id} flex items-center gap-2 text-sm`}>
            <span className="dom-tile dom-tile-sm" aria-hidden="true">D{d.id}</span>
            <span className="min-w-0">
              <span className="block truncate font-semibold text-[var(--color-forest-ink)]">{t(`domain.short.${d.id}` as DictKey)}</span>
              <span className="text-[var(--muted)]">{d.weight}%</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function ProgressPanel({ onSignUp }: { onSignUp: () => void }) {
  const { t } = useT()
  const { data } = useApp()
  const { user } = useAuth()
  const o = overall(data)
  const answeredPct = indexCounts.total ? (o.answeredUnique / indexCounts.total) * 100 : 0

  return (
    <aside className="card flex flex-col gap-5" aria-labelledby="progress-h">
      <h2 id="progress-h" className="h2">{t('dash.progress')}</h2>

      <div>
        <p className="label">{t('dash.answered')}</p>
        <p className="mt-0.5 num text-3xl font-bold text-[var(--color-forest-ink)]">
          {t('dash.answeredOf', { n: o.answeredUnique, total: indexCounts.total })}
        </p>
        <div
          className="meter mt-2"
          role="progressbar"
          aria-label={t('dash.answered')}
          aria-valuemin={0}
          aria-valuemax={indexCounts.total}
          aria-valuenow={o.answeredUnique}
        >
          <span style={{ width: `${answeredPct}%` }} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 border-t border-[var(--border-subtle)] pt-4">
        <div>
          <p className="label">{t('dash.accuracy')}</p>
          <p className="mt-0.5 num text-3xl font-bold text-[var(--color-forest-ink)]">
            {o.pct === null ? '–' : `${o.pct}%`}
          </p>
          <p className="text-sm text-[var(--muted)]">
            {o.total ? t('dash.accuracyOf', { c: o.correct, n: o.total }) : t('dash.accuracyNone')}
          </p>
        </div>
        <div>
          <p className="label">{t('dash.sessions')}</p>
          <p className="mt-0.5 num text-3xl font-bold text-[var(--color-forest-ink)]">{data.sessions.length}</p>
        </div>
      </div>

      {!user && (
        <div className="mt-auto rounded-lg bg-[var(--surface-2)] p-4">
          <p className="font-bold text-[var(--color-forest-ink)]">{t('dash.guestTitle')}</p>
          <p className="mt-1 text-sm leading-relaxed text-[var(--text-secondary)]">{t('dash.guestBody')}</p>
          <button type="button" className="btn-primary btn-sm mt-3" onClick={onSignUp}>
            {t('dash.guestCta')}
          </button>
        </div>
      )}
    </aside>
  )
}

function DomainCards() {
  const { t } = useT()
  const { data } = useApp()
  const navigate = useNavigate()
  const acc = domainAccuracy(data)

  return (
    <section aria-labelledby="domains-h">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="domains-h" className="h2">{t('dash.domains')}</h2>
        <span className="text-sm text-[var(--muted)]">{t('dash.domainsNote')}</span>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {DOMAINS.map((d) => {
          const a = acc.find((x) => x.domain === d.id)
          const pct = a?.pct ?? null
          const name = t(`domain.${d.id}` as DictKey)
          return (
            <article key={d.id} className={`dom-${d.id} dom-card flex flex-col p-5`} aria-labelledby={`dom-h-${d.id}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="dom-tile" aria-hidden="true">D{d.id}</span>
                <span className="chip">{t('dash.domainShare', { w: d.weight })}</span>
              </div>
              <h3 id={`dom-h-${d.id}`} className="mt-4 font-[family-name:var(--font-display)] text-lg font-bold leading-snug text-[var(--color-forest-ink)]">
                <span className="sr-only">Domain {d.id}: </span>
                {name}
              </h3>
              <p className="mt-1 text-sm text-[var(--muted)]">
                {t('dash.domainMeta', { q: domainQuestionCount(d.id), ts: domainTaskCount(d.id) })}
              </p>

              <div className="mt-auto pt-5">
                <div className="flex items-baseline justify-between text-sm">
                  <span className="text-[var(--text-secondary)]">{t('dash.domainAcc')}</span>
                  <span className="num font-bold text-[var(--color-forest-ink)]">
                    {pct === null ? t('dash.domainNotStarted') : `${pct}%`}
                  </span>
                </div>
                <div
                  className="dom-bar mt-1.5"
                  role="meter"
                  aria-label={`${t('dash.domainAcc')}: ${name}`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={pct ?? 0}
                >
                  <span style={{ width: `${pct ?? 0}%` }} />
                </div>
                {a && a.total > 0 && (
                  <p className="mt-1 text-sm text-[var(--muted)]">{t('dash.accuracyOf', { c: a.correct, n: a.total })}</p>
                )}
              </div>

              <div className="flex flex-wrap gap-2 pt-5">
                <button
                  type="button"
                  className="btn-primary btn-sm"
                  aria-label={`${t('dash.domainPractice')}: ${name}`}
                  onClick={() => navigate('/practice', { state: { domain: d.id } })}
                >
                  {t('dash.domainPractice')}
                </button>
                <Link
                  to={`/flashcards/run?domain=${d.id}`}
                  className="btn btn-sm no-underline"
                  aria-label={`${t('dash.domainFlash')}: ${name}`}
                >
                  {t('dash.domainFlash')}
                </Link>
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}

function RecentSessions() {
  const { t } = useT()
  const { data } = useApp()
  const { user } = useAuth()
  const recent = useMemo(() => [...data.sessions].sort((a, b) => b.finishedAt - a.finishedAt).slice(0, 4), [data.sessions])

  return (
    <section className="card flex flex-col" aria-labelledby="recent-h">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2 id="recent-h" className="h2">{t('dash.recent')}</h2>
        {user && recent.length > 0 && (
          <Link to="/history" className="text-sm font-semibold text-[var(--text-secondary)] underline underline-offset-2">
            {t('dash.recentAll')}
          </Link>
        )}
      </div>
      {recent.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-lg bg-[var(--surface-2)] p-5">
          <p className="text-[var(--text-secondary)]">{t('dash.recentEmpty')}</p>
          <Link to="/practice" className="btn btn-sm no-underline">{t('dashboard.startPractice')}</Link>
        </div>
      ) : (
        <ul className="grid list-none gap-1 p-0">
          {recent.map((s) => {
            const exam = s.mode === 'exam'
            const pct = s.total ? Math.round((s.correctCount / s.total) * 100) : 0
            const passed = exam && (s.estScore ?? 0) >= PASS_SCORE
            return (
              <li key={s.id}>
                <Link to={`/results/${s.id}`} className="row-link">
                  <span className="chip shrink-0">{exam ? t('dash.modeExam') : t('dash.modePractice')}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">
                      {s.correctCount} / {s.total} <span className="font-normal text-[var(--muted)]">({pct}%)</span>
                    </span>
                    <span className="block text-sm text-[var(--muted)]">{new Date(s.finishedAt).toLocaleString()}</span>
                  </span>
                  {exam && (
                    <span className="flex shrink-0 flex-col items-end">
                      <span className="num text-xl font-bold">{s.estScore ?? '–'}</span>
                      <span className={`chip ${passed ? 'chip-good' : 'chip-bad'}`}>{passed ? t('dash.passed') : t('dash.failed')}</span>
                    </span>
                  )}
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

function StudyTools() {
  const { t } = useT()
  const { user } = useAuth()
  const tools: { to: string; title: DictKey; body: DictKey }[] = [
    { to: '/flashcards', title: 'dash.toolFlash', body: 'dash.toolFlashBody' },
    { to: '/compare', title: 'dash.toolCompare', body: 'dash.toolCompareBody' },
    { to: '/weakness', title: 'dash.toolWeak', body: 'dash.toolWeakBody' },
    ...(user
      ? ([
          { to: '/mistakes', title: 'dash.toolMistakes', body: 'dash.toolMistakesBody' },
          { to: '/browse', title: 'dash.toolBrowse', body: 'dash.toolBrowseBody' },
        ] as const)
      : []),
  ]
  return (
    <section className="card" aria-labelledby="tools-h">
      <h2 id="tools-h" className="h2 mb-3">{t('dash.tools')}</h2>
      <ul className="grid list-none gap-1 p-0">
        {tools.map((tool) => (
          <li key={tool.to}>
            <Link to={tool.to} className="row-link">
              <span className="min-w-0">
                <span className="block font-semibold">{t(tool.title)}</span>
                <span className="block text-sm text-[var(--muted)]">{t(tool.body)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

export default function Dashboard() {
  const { t } = useT()
  const { user } = useAuth()
  const [authOpen, setAuthOpen] = useState(false)
  const now = useNow()
  const name = user ? user.username || user.email.split('@')[0] : null

  return (
    <div className="grid gap-8 lg:gap-10">
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem]">
        <section className="card flex flex-col !p-6 sm:!p-8">
          {name && <p className="mb-1 font-semibold text-[var(--text-secondary)]">{t('dash.welcome', { name })}</p>}
          <h1 className="h1">{t('dash.title')}</h1>
          <p className="prose-read mt-3 text-[var(--text-secondary)]">{t('dash.lead', { n: indexCounts.total })}</p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link to="/practice" className="btn-primary no-underline !px-6">{t('dashboard.startPractice')}</Link>
            <Link to="/exam" className="btn-outline no-underline !px-6">{t('dashboard.startExam')}</Link>
          </div>
          <Blueprint />
        </section>
        <ProgressPanel onSignUp={() => setAuthOpen(true)} />
      </div>

      <section aria-labelledby="today-h">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="today-h" className="h2">{t('dash.today')}</h2>
          <span className="text-sm text-[var(--muted)]">{t('dash.todayNote')}</span>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <DailyGoalCard now={now} />
          <DueReviewCard now={now} />
          <WeakestAreaCard />
        </div>
      </section>

      <DomainCards />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem]">
        <RecentSessions />
        <StudyTools />
      </div>

      <AuthModal open={authOpen} onClose={() => setAuthOpen(false)} initialMode="register" />
    </div>
  )
}
