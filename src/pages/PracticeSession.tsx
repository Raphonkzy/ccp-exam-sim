import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useApp } from '../context/useApp'
import { useT } from '../i18n'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { QuestionCard } from '../components/QuestionCard'
import { ReviewPanel } from '../components/ReviewPanel'
import { ErrorState, LoadingState } from '../components/LoadState'
import { useQuestions } from '../hooks/useQuestions'
import { isCorrect, summarize } from '../lib/scoring'

export default function PracticeSession() {
  const { t } = useT()
  const { data, recordAnswersBatch, addSession, setActivePractice, discardPractice } = useApp()
  const navigate = useNavigate()

  const practice = data.activePractice
  const [confirmEnd, setConfirmEnd] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [isEnding, setIsEnding] = useState(false)

  const { status, questions, error, retry } = useQuestions({ ids: practice?.questionIds ?? [] })

  if (!practice) {
    if (isEnding) return null
    return <Navigate to="/practice" replace />
  }
  if (status === 'loading') return <LoadingState />
  if (status === 'error') return <ErrorState onRetry={retry} error={error} />
  if (questions.length === 0) {
    if (isEnding) return null
    return <Navigate to="/practice" replace />
  }

  const q = questions[practice.index]
  const sel = practice.selections[q.id] ?? []
  const isChecked = practice.checked.includes(q.id)
  const need = q.correctOptionIds.length
  const last = practice.index === questions.length - 1

  const patch = (p: Partial<typeof practice>) =>
    setActivePractice({ ...practice, ...p })

  const check = () => {
    if (sel.length !== need || isChecked) return
    patch({ checked: [...practice.checked, q.id] })
  }

  const finish = (answeredOnly: boolean) => {
    if (isEnding) return
    const done = answeredOnly
      ? questions.filter((x) => practice.checked.includes(x.id))
      : questions
    if (done.length === 0) {
      discardPractice()
      return navigate('/practice', { replace: true })
    }
    setIsEnding(true)
    const answeredQuestions = questions.filter((x) => practice.checked.includes(x.id))
    const toRecord = answeredQuestions.map((item) => {
      const itemSel = practice.selections[item.id] ?? []
      return {
        qid: item.id,
        selected: itemSel,
        correct: isCorrect(item, itemSel),
        mode: 'practice' as const,
      }
    })
    recordAnswersBatch(toRecord)
    const session = summarize(practice.id, 'practice', practice.startedAt, done, practice.selections, [])
    addSession(session)
    setActivePractice(null)
    navigate(`/results/${session.id}`, { replace: true, state: { session } })
  }

  const discard = () => {
    discardPractice()
    navigate('/practice', { replace: true })
  }

  return (
    <div className="mx-auto grid max-w-3xl gap-4">
      {practice.checked.length > 0 && (
        <div className="card flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 !py-3">
          <div>
            <p className="font-semibold text-sm text-[var(--color-forest-ink)]">Resuming practice session</p>
            <p className="text-sm text-[var(--muted)] mt-0.5">
              {practice.checked.length}/{questions.length} answered · pick up where you left off
            </p>
          </div>
          <button type="button" className="btn btn-sm shrink-0 text-[var(--bad-text)]" onClick={() => setConfirmDiscard(true)}>
            {t('practice.discard')}
          </button>
        </div>
      )}

      <div className="flex items-center gap-3">
        <div
          className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--surface-2)] border border-[var(--border)]"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={questions.length}
          aria-valuenow={practice.checked.length}
        >
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{ width: `${(practice.checked.length / questions.length) * 100}%`, background: 'var(--color-forest-ink)' }}
          />
        </div>
        <button
          type="button"
          className="btn btn-sm text-[var(--bad-text)]"
          onClick={() => setConfirmDiscard(true)}
        >
          {t('practice.discard')}
        </button>
        <button type="button" className="btn btn-sm" onClick={() => setConfirmEnd(true)}>
          {t('practice.endEarly')}
        </button>
      </div>

      <QuestionCard
        key={q.id}
        question={q}
        selected={sel}
        index={practice.index + 1}
        total={questions.length}
        reveal={isChecked}
        onChange={(v) => patch({ selections: { ...practice.selections, [q.id]: v } })}
      />

      {isChecked && <ReviewPanel question={q} selected={sel} />}

      <div className="flex flex-wrap items-center justify-between gap-3">
        {!isChecked ? (
          <>
            <p className="text-sm text-[var(--muted)]" role="status">
              {sel.length !== need ? t('practice.selectToCheck') : ''}
            </p>
            <button type="button" className="btn-primary" disabled={sel.length !== need} onClick={check}>
              {t('practice.check')}
            </button>
          </>
        ) : (
          <>
            <span />
            {last ? (
              <button type="button" className="btn-primary" onClick={() => finish(false)}>
                {t('practice.finish')}
              </button>
            ) : (
              <button type="button" className="btn-primary" onClick={() => patch({ index: practice.index + 1 })} autoFocus>
                {t('practice.nextQuestion')}
              </button>
            )}
          </>
        )}
      </div>

      <ConfirmDialog
        open={confirmEnd}
        title={t('practice.endConfirmTitle')}
        confirmLabel={t('practice.endEarly')}
        onCancel={() => setConfirmEnd(false)}
        onConfirm={() => { setConfirmEnd(false); finish(true) }}
      >
        {t('practice.endConfirmBody')}
      </ConfirmDialog>

      <ConfirmDialog
        open={confirmDiscard}
        title={t('practice.discardConfirmTitle')}
        danger
        confirmLabel="Discard"
        cancelLabel={t('exam.submitKeep')}
        onCancel={() => setConfirmDiscard(false)}
        onConfirm={() => { setConfirmDiscard(false); discard() }}
      >
        {t('practice.discardConfirmBody')}
      </ConfirmDialog>
    </div>
  )
}
