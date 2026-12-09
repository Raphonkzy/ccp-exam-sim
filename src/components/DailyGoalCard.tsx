import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../context/useApp'
import { useT } from '../i18n'
import { computeStreak, parseGoalInput, todayProgress } from '../lib/goal'

export function GoalEditor({ goal, onSave }: { goal: number; onSave: (n: number) => void }) {
  const { t } = useT()
  const [text, setText] = useState(String(goal))
  const [error, setError] = useState(false)
  const [saved, setSaved] = useState(false)

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const n = parseGoalInput(text)
    if (n === null) {
      setError(true)
      setSaved(false)
      return
    }
    setError(false)
    if (n !== goal) {
      onSave(n)
      setSaved(true)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-2">
      <label className="text-sm font-semibold text-[var(--text-secondary)]" htmlFor="daily-goal-input">
        {t('goal.inputLabel')}
      </label>
      <div className="flex items-center gap-2">
        <input
          id="daily-goal-input"
          type="text"
          inputMode="numeric"
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setError(false)
            setSaved(false)
          }}
          aria-invalid={error}
          aria-describedby={error ? 'daily-goal-error' : undefined}
          className="field !w-24 font-mono text-[var(--color-forest-ink)]"
        />
        <button type="submit" className="btn btn-sm font-semibold">
          {t('goal.save')}
        </button>
      </div>
      {error && (
        <p id="daily-goal-error" role="alert" className="text-sm font-semibold text-[var(--bad-text)]">
          {t('goal.invalid')}
        </p>
      )}
      {saved && (
        <p role="status" className="text-sm text-[var(--text-secondary)]">
          {t('goal.retroNote')}
        </p>
      )}
    </form>
  )
}

export function DailyGoalCard({ now }: { now: number }) {
  const { t } = useT()
  const { data } = useApp()
  const goal = data.settings.dailyGoal
  const streak = computeStreak(data, goal, now)
  const p = todayProgress(data, goal, now)
  const target = goal > 0 ? goal : 1
  const shown = Math.min(p.count, target)
  const label = goal > 0 ? t('goal.progress', { count: p.count, goal }) : t('goal.progressOff', { count: p.count })
  const status = p.met ? t('goal.met') : goal > 0 ? t('goal.remaining', { n: p.remaining }) : t('goal.remainingOff')

  return (
    <section className="card flex flex-col gap-4" aria-labelledby="daily-goal-h">
      <div className="flex items-baseline justify-between gap-2">
        <h3 id="daily-goal-h" className="h2">{t('goal.title')}</h3>
        <span className="chip">{streak === 1 ? t('goal.streakOne') : t('goal.streakMany', { n: streak })}</span>
      </div>
      <div>
        <p className="num text-4xl font-bold text-[var(--color-forest-ink)]">
          {p.count}
          {goal > 0 && <span className="text-lg text-[var(--muted)]"> / {goal}</span>}
        </p>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">{status}</p>
      </div>
      <div
        className="meter"
        role="progressbar"
        aria-labelledby="daily-goal-h"
        aria-valuemin={0}
        aria-valuemax={target}
        aria-valuenow={shown}
        aria-valuetext={`${label}. ${status}`}
      >
        <span style={{ width: `${(shown / target) * 100}%` }} />
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
        <Link to="/practice" className="btn-primary btn-sm no-underline">{t('dashboard.startPractice')}</Link>
        <Link to="/settings" state={{ tab: 'study' }} className="btn btn-sm no-underline">{t('goal.change')}</Link>
      </div>
    </section>
  )
}
