import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Flashcard } from '../components/Flashcard'
import { ErrorState, LoadingState } from '../components/LoadState'
import { useApp } from '../context/useApp'
import { useNow } from '../hooks/useNow'
import { useQuestions } from '../hooks/useQuestions'
import { useT } from '../i18n'
import { buildDeck, type DeckFilter } from '../lib/flashcards'
import type { DomainId, Question } from '../types/question'

function parseFilter(params: URLSearchParams): DeckFilter | null {
  const domain = params.get('domain')
  if (domain && /^[1-4]$/.test(domain)) return { kind: 'domain', domain: Number(domain) as DomainId }
  const task = params.get('task')
  if (task && /^[1-4]\.\d{1,2}$/.test(task)) return { kind: 'task', taskStatement: task }
  return null
}

function domainOfFilter(f: DeckFilter): DomainId {
  return f.kind === 'domain' ? f.domain : (Number(f.taskStatement[0]) as DomainId)
}

function BackLink() {
  const { t } = useT()
  return (
    <Link to="/flashcards" className="btn">
      {t('flash.backToDecks')}
    </Link>
  )
}

interface DeckRunProps {
  questions: Question[]
  filter: DeckFilter
  now: number
  onRestart: () => void
}

/** Runs one deck. The deck is built once on mount; remount (new key) to build another. */
function DeckRun({ questions, filter, now, onRestart }: DeckRunProps) {
  const { t } = useT()
  const { data, recordFlashReview } = useApp()
  const [deck] = useState(() => buildDeck(questions, data, filter, now))
  const byId = useMemo(() => new Map(questions.map((q) => [q.id, q])), [questions])
  const [index, setIndex] = useState(0)
  const [knew, setKnew] = useState(0)
  const [missed, setMissed] = useState(0)

  if (deck.length === 0) {
    return (
      <div className="card grid gap-3" role="status">
        <h2 className="h2 text-[var(--color-forest-ink)]">{t('flash.emptyTitle')}</h2>
        <p className="text-sm text-[var(--text-secondary)]">{t('flash.emptyBody')}</p>
        <div>
          <BackLink />
        </div>
      </div>
    )
  }

  if (index >= deck.length) {
    return (
      <div className="card grid gap-4" role="status">
        <h2 className="h2 text-[var(--color-forest-ink)]">{t('flash.summaryTitle')}</h2>
        <ul className="grid gap-1 font-semibold text-[var(--color-forest-ink)]">
          <li>{t('flash.summaryKnew', { n: knew })}</li>
          <li>{t('flash.summaryMissed', { n: missed })}</li>
        </ul>
        <div className="flex flex-wrap gap-3">
          <button type="button" className="btn btn-primary" onClick={onRestart}>
            {t('flash.again')}
          </button>
          <BackLink />
        </div>
      </div>
    )
  }

  const card = deck[index]
  const question = byId.get(card.id)
  const rate = (didKnow: boolean) => {
    recordFlashReview(card.id, didKnow)
    if (didKnow) setKnew((n) => n + 1)
    else setMissed((n) => n + 1)
    setIndex((i) => i + 1)
  }

  return (
    <div className="grid gap-3">
      <p className="text-sm font-semibold text-[var(--text-secondary)]">
        {t('flash.progress', { n: index + 1, total: deck.length })}
      </p>
      {question && (
        <Flashcard
          key={card.id}
          question={question}
          showIndonesian={data.settings.showIndonesian}
          onRate={rate}
        />
      )}
    </div>
  )
}

export default function FlashcardRun() {
  const { t } = useT()
  const [params] = useSearchParams()
  const filter = useMemo(() => parseFilter(params), [params])
  const now = useNow()
  const [round, setRound] = useState(0)
  const { status, questions, error, retry } = useQuestions({ domains: filter ? [domainOfFilter(filter)] : [] })

  return (
    <div className="mx-auto grid w-full max-w-2xl gap-4">
      <h1 className="h1 text-[var(--color-forest-ink)]">{t('flash.title')}</h1>
      {status === 'loading' && <LoadingState />}
      {status === 'error' && <ErrorState error={error} onRetry={retry} />}
      {status === 'ready' &&
        (filter ? (
          <DeckRun
            key={round}
            questions={questions}
            filter={filter}
            now={now}
            onRestart={() => setRound((r) => r + 1)}
          />
        ) : (
          <div className="card grid gap-3" role="status">
            <h2 className="h2 text-[var(--color-forest-ink)]">{t('flash.emptyTitle')}</h2>
            <p className="text-sm text-[var(--text-secondary)]">{t('flash.emptyBody')}</p>
            <div>
              <BackLink />
            </div>
          </div>
        ))}
    </div>
  )
}
