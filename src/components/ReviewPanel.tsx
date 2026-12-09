import { useApp } from '../context/useApp'
import { useMemo } from 'react'
import { useT } from '../i18n'
import { localize } from '../lib/questionService'
import { isCorrect } from '../lib/scoring'
import { useTranslation } from '../lib/translationService'
import { ComparisonLink } from './ComparisonLink'
import { TranslationToggle } from './TranslationToggle'
import type { Question } from '../types/question'

interface Props {
  question: Question
  selected: string[]
}

function Pill({ ok, children }: { ok: boolean; children: string }) {
  return <span className={`chip ${ok ? 'chip-good' : 'chip-bad'}`}>{children}</span>
}

type Opt = Question['options'][number]

type Exps = Record<string, string>

function PickRow({ exps, lang, o, right, yours }: { exps: Exps; lang?: string; o: Opt; right: boolean; yours?: boolean }) {
  const { t } = useT()
  return (
    <li className="rounded-lg border p-3 sm:p-4" style={{ background: 'var(--surface)', borderColor: right ? 'var(--good-border)' : 'var(--bad-border)' }}>
      <div className="mb-1.5 flex flex-wrap items-start justify-between gap-2 font-semibold">
        <div className="flex min-w-0 items-center gap-2">
          <span className="letter" aria-hidden="true">{o.id}</span>
          <span className="text-[var(--color-forest-ink)]">{o.text}</span>
        </div>
        <span className="flex shrink-0 gap-1.5">
          {yours && <span className="chip chip-primary">{t('review.yourAnswer')}</span>}
          <span className={`chip ${right ? 'chip-good' : 'chip-bad'}`}>{right ? t('review.optionRight') : t('review.optionWrong')}</span>
        </span>
      </div>
      <p lang={lang} className="prose-read mt-1">{exps[o.id]}</p>
    </li>
  )
}

function PickGroup({ exps, lang, opts, right, yours, heading }: { exps: Exps; lang?: string; opts: Opt[]; right: boolean; yours: boolean; heading?: string }) {
  if (opts.length === 0) return null
  return (
    <div className="mt-3 first:mt-0">
      {heading && <h4 className="mb-2 text-base font-bold text-[var(--color-forest-ink)]">{heading}</h4>}
      <ul className="grid gap-2">
        {opts.map((o) => <PickRow key={o.id} exps={exps} lang={lang} o={o} right={right} yours={yours} />)}
      </ul>
    </div>
  )
}

export function ReviewPanel({ question: q, selected }: Props) {
  const { t } = useT()
  const { data, toggleBookmark, toggleConfusing } = useApp()
  const answered = selected.length > 0
  const correct = answered && isCorrect(q, selected)
  const bookmarked = data.bookmarks.includes(q.id)
  const confusing = data.confusing.includes(q.id)
  const multiple = q.type === 'multiple'
  const pickedRight = q.options.filter((o) => selected.includes(o.id) && q.correctOptionIds.includes(o.id))
  const pickedWrong = q.options.filter((o) => selected.includes(o.id) && !q.correctOptionIds.includes(o.id))
  const missed = q.options.filter((o) => !selected.includes(o.id) && q.correctOptionIds.includes(o.id))
  const headId = `why-mine-${q.id}`

  const wantId = data.settings.showIndonesian
  const { entry, status, retry } = useTranslation(q, wantId)
  const loc = useMemo(() => (wantId && entry ? localize(q, 'id', entry) : localize(q)), [q, wantId, entry])
  const exps = loc.optionExplanations
  const lang = loc.translated ? 'id' : undefined
  const missing = wantId && status === 'ready' && !entry

  return (
    <section className="card mt-4" aria-label={t('review.explanation')}>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Pill ok={correct}>{!answered ? t('review.notAnswered') : correct ? t('review.correct') : t('review.incorrect')}</Pill>
        <span className="muted text-sm">
          {t('review.correctAnswer')}: <strong>{q.correctOptionIds.join(', ')}</strong>
          {answered && <> · {t('review.yourAnswer')}: <strong>{[...selected].sort().join(', ')}</strong></>}
        </span>
      </div>

      {answered && (
        <section
          aria-labelledby={headId}
          className="mb-5 rounded-lg border-2 p-4"
          style={{ background: correct ? 'var(--good-bg)' : 'var(--bad-bg)', borderColor: correct ? 'var(--good-border)' : 'var(--bad-border)' }}
        >
          <h3 id={headId} className="h2 mb-2">{correct ? t('review.whyMineRight') : t('review.whyMineWrong')}</h3>
          {correct ? (
            <PickGroup exps={exps} lang={lang} opts={pickedRight} right yours />
          ) : multiple ? (
            <>
              <PickGroup exps={exps} lang={lang} opts={pickedRight} right yours heading={t('review.groupRight')} />
              <PickGroup exps={exps} lang={lang} opts={pickedWrong} right={false} yours heading={t('review.groupWrong')} />
              <PickGroup exps={exps} lang={lang} opts={missed} right yours={false} heading={t('review.groupMissed')} />
            </>
          ) : (
            <PickGroup exps={exps} lang={lang} opts={pickedWrong} right={false} yours />
          )}
        </section>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <TranslationToggle />
        {wantId && status === 'loading' && (
          <span role="status" className="muted text-sm">{t('review.translateLoading')}</span>
        )}
        {wantId && status === 'error' && (
          <span role="alert" className="flex flex-wrap items-center gap-2 text-sm">
            {t('review.translateError')}
            <button type="button" className="btn btn-sm" onClick={retry}>{t('review.translateRetry')}</button>
          </span>
        )}
        {missing && (
          <span role="status" className="text-sm">
            <span className="chip mr-2">{t('review.translateMissing')}</span>
            {t('review.translateMissingNote')}
          </span>
        )}
      </div>

      <h3 className="h2 mb-1">{t('review.explanation')}</h3>
      <p lang={lang} className="prose-read">{loc.explanation}</p>

      <h3 className="h2 mb-2 mt-5">{t('review.whyEach')}</h3>
      <ul className="grid gap-2">
        {q.options.map((o) => {
          const right = q.correctOptionIds.includes(o.id)
          const mine = selected.includes(o.id)
          return (
            <li
              key={o.id}
              className="rounded-lg border p-3 sm:p-4"
              style={{
                background: right ? 'var(--good-bg)' : 'var(--surface-2)',
                borderColor: right ? 'var(--good-border)' : 'var(--border)',
              }}
            >
              <div className="mb-1.5 flex flex-wrap items-start justify-between gap-2 font-semibold">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="letter" aria-hidden="true">{o.id}</span>
                  <span className="text-[var(--color-forest-ink)]">{o.text}</span>
                </div>
                <span className="flex shrink-0 gap-1.5">
                  {mine && <span className="chip chip-primary">{t('review.yourAnswer')}</span>}
                  <span className={`chip ${right ? 'chip-good' : 'chip-bad'}`}>
                    {right ? t('review.optionRight') : t('review.optionWrong')}
                  </span>
                </span>
              </div>
              <p lang={lang} className="prose-read mt-1">{exps[o.id]}</p>
            </li>
          )
        })}
      </ul>

      <div className="mt-6 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-4 sm:p-5">
        <h3 className="text-sm font-bold text-[var(--muted)]">{t('review.keyConcept')}</h3>
        <p lang={lang} className="prose-read mt-1 font-semibold">{loc.keyConcept}</p>
      </div>

      <ComparisonLink questionId={q.id} />

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <a className="btn btn-sm inline-flex items-center gap-1.5" href={q.sourceUrl} target="_blank" rel="noopener noreferrer">
          <span>{t('review.source')}</span>
          <svg className="h-3.5 w-3.5 opacity-70" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
          </svg>
        </a>
        <button type="button" className="btn btn-sm inline-flex items-center gap-1.5" aria-pressed={bookmarked} onClick={() => toggleBookmark(q.id)}>
          {bookmarked ? (
            <>
              <svg className="h-3.5 w-3.5 fill-[var(--color-terracotta)] text-[var(--color-terracotta)]" viewBox="0 0 20 20">
                <path d="M5 4a2 2 0 012-2h6a2 2 0 012 2v14l-5-2.5L5 18V4z" />
              </svg>
              <span>{t('review.bookmarked')}</span>
            </>
          ) : (
            <>
              <svg className="h-3.5 w-3.5 text-[var(--muted)]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" />
              </svg>
              <span>{t('review.bookmark')}</span>
            </>
          )}
        </button>
        <button type="button" className="btn btn-sm inline-flex items-center gap-1.5" aria-pressed={confusing} onClick={() => toggleConfusing(q.id)}>
          {confusing ? (
            <>
              <svg className="h-3.5 w-3.5 fill-[#dc2626] text-[#dc2626]" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
              </svg>
              <span>{t('review.markedConfusing')}</span>
            </>
          ) : (
            <>
              <svg className="h-3.5 w-3.5 text-[var(--muted)]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <span>{t('review.confusing')}</span>
            </>
          )}
        </button>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5" aria-label={t('review.tags')}>
        {q.tags.map((tag) => <span key={tag} className="chip">#{tag}</span>)}
      </div>
    </section>
  )
}
