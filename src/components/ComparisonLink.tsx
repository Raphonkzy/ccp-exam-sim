import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useT } from '../i18n'
import { cardsForQuestion } from '../lib/comparisonService'
import type { ComparisonCard } from '../types/comparison'

interface Props {
  questionId: string
}

type Result = { qid: string; cards: ComparisonCard[] }

/**
 * Links to the comparison cards that list this question. Renders nothing while loading,
 * when no card matches, or when loading fails (the rest of the review is unaffected).
 * State is set only in promise callbacks; the visible list is derived during render.
 */
export function ComparisonLink({ questionId }: Props) {
  const { t } = useT()
  const [result, setResult] = useState<Result>({ qid: '', cards: [] })

  useEffect(() => {
    let cancelled = false
    cardsForQuestion(questionId).then(
      (cards) => !cancelled && setResult({ qid: questionId, cards }),
      () => !cancelled && setResult({ qid: questionId, cards: [] }),
    )
    return () => {
      cancelled = true
    }
  }, [questionId])

  const cards = result.qid === questionId ? result.cards : []
  if (cards.length === 0) return null

  return (
    <nav className="mt-4 flex flex-wrap items-center gap-2" aria-label={t('review.compareRegion')}>
      <span className="muted text-sm">{t('review.compareIntro')}</span>
      {cards.map((c) => (
        <Link key={c.id} to={`/compare/${c.id}`} className="btn btn-sm no-underline font-semibold">
          {t('review.compareLink', { title: c.title })}
        </Link>
      ))}
    </nav>
  )
}
