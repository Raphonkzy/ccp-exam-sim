import { useEffect, useId, useRef, useState } from 'react'
import { useT } from '../i18n'
import { cardContent } from '../lib/flashcards'
import { useTranslation } from '../lib/translationService'
import type { Question } from '../types/question'

interface FlashcardProps {
  question: Question
  showIndonesian: boolean
  onRate: (knew: boolean) => void
}

const INTERACTIVE = /^(BUTTON|A|INPUT|TEXTAREA|SELECT|SUMMARY)$/

/**
 * One flashcard. The question is the prompt; the answer side holds the key concept,
 * the correct answer text and the source link. No flip animation: the answer side
 * is simply shown. Mount with `key={question.id}` so each card starts unflipped.
 */
export function Flashcard({ question, showIndonesian, onRate }: FlashcardProps) {
  const { t } = useT()
  const [flipped, setFlipped] = useState(false)
  const flipRef = useRef<HTMLButtonElement>(null)
  const answerId = useId()
  const tr = useTranslation(question, showIndonesian)
  const content = cardContent(question, showIndonesian, tr.entry)

  useEffect(() => {
    flipRef.current?.focus()
  }, [])

  // Space flips the card when focus is not on a control (a focused button handles Space itself).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== ' ' || e.repeat) return
      const target = e.target as HTMLElement | null
      if (target && INTERACTIVE.test(target.tagName)) return
      e.preventDefault()
      setFlipped((f) => !f)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const idNote =
    showIndonesian && tr.status === 'loading'
      ? t('review.translateLoading')
      : showIndonesian && tr.status === 'ready' && !tr.entry
        ? t('review.translateMissing')
        : null

  return (
    <article className="card grid gap-4" aria-label={t('flash.title')}>
      <div>
        <h2 className="mb-1 text-sm font-semibold text-[var(--muted)]">{t('flash.question')}</h2>
        <p className="prose-read break-words font-semibold text-[var(--color-forest-ink)]">{content.front}</p>
      </div>

      <button
        ref={flipRef}
        type="button"
        className="btn btn-outline w-full"
        aria-expanded={flipped}
        aria-controls={flipped ? answerId : undefined}
        onClick={() => setFlipped((f) => !f)}
      >
        {t('flash.show')}
      </button>
      {!flipped && <p className="muted text-sm">{t('flash.shortcut')}</p>}

      {flipped && (
        <div id={answerId} className="grid gap-4 border-t border-[var(--border)] pt-4">
          <div>
            <h3 className="mb-1 text-sm font-semibold text-[var(--muted)]">{t('review.keyConcept')}</h3>
            <p className="prose-read break-words" lang={content.translated ? 'id' : undefined}>
              {content.keyConcept}
            </p>
            {idNote && <p className="muted mt-1 text-sm">{idNote}</p>}
            {showIndonesian && tr.status === 'error' && (
              <p role="alert" className="mt-1 text-sm">
                {t('review.translateError')}{' '}
                <button type="button" className="font-semibold underline" onClick={tr.retry}>
                  {t('review.translateRetry')}
                </button>
              </p>
            )}
          </div>
          <div>
            <h3 className="mb-1 text-sm font-semibold text-[var(--muted)]">{t('review.correctAnswer')}</h3>
            <ul className="grid gap-1">
              {content.correctAnswers.map((a) => (
                <li key={a} className="break-words">
                  {a}
                </li>
              ))}
            </ul>
          </div>
          {content.sourceUrl && (
            <a href={content.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold underline">
              {t('review.source')}
            </a>
          )}

          <div className="border-t border-[var(--border)] pt-4">
            <p className="mb-3 text-sm font-semibold text-[var(--muted)]">{t('flash.rate')}</p>
            <div className="grid grid-cols-2 gap-3">
              <button type="button" className="btn btn-outline !min-h-14 w-full" onClick={() => onRate(false)}>
                {t('flash.didntKnow')}
              </button>
              <button type="button" className="btn btn-primary !min-h-14 w-full" onClick={() => onRate(true)}>
                {t('flash.knew')}
              </button>
            </div>
          </div>
        </div>
      )}
    </article>
  )
}
