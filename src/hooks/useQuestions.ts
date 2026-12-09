import { useCallback, useEffect, useState } from 'react'
import type { DomainId, Question } from '../types/question'
import { loadAllQuestions, loadDomain, loadQuestionsByIds } from '../lib/questionService'

export type QuestionSource = 'all' | { domains: DomainId[] } | { ids: string[] }
export type QuestionsStatus = 'loading' | 'ready' | 'error'

export interface UseQuestionsResult {
  status: QuestionsStatus
  questions: Question[]
  error: Error | null
  retry: () => void
}

const EMPTY: Question[] = []

async function load(key: string): Promise<Question[]> {
  const spec = JSON.parse(key) as 'all' | { domains: DomainId[] } | { ids: string[] }
  if (spec === 'all') return loadAllQuestions()
  if ('domains' in spec) return (await Promise.all(spec.domains.map(loadDomain))).flat()
  return loadQuestionsByIds(spec.ids)
}

type Settled = { key: string; attempt: number; questions: Question[]; error: Error | null }

/**
 * Loads questions lazily. Status is `loading` whenever the source (or retry attempt) differs from the last
 * settled result, so a changed source never shows stale questions. Results arriving after unmount or after the
 * source changed are ignored.
 */
export function useQuestions(source: QuestionSource): UseQuestionsResult {
  const key = JSON.stringify(source)
  const [attempt, setAttempt] = useState(0)
  const [settled, setSettled] = useState<Settled | null>(null)

  useEffect(() => {
    let cancelled = false
    load(key).then(
      (questions) => {
        if (!cancelled) setSettled({ key, attempt, questions, error: null })
      },
      (err: unknown) => {
        if (!cancelled) {
          setSettled({ key, attempt, questions: EMPTY, error: err instanceof Error ? err : new Error(String(err)) })
        }
      },
    )
    return () => {
      cancelled = true
    }
  }, [key, attempt])

  const retry = useCallback(() => setAttempt((a) => a + 1), [])

  if (!settled || settled.key !== key || settled.attempt !== attempt) {
    return { status: 'loading', questions: EMPTY, error: null, retry }
  }
  if (settled.error) return { status: 'error', questions: EMPTY, error: settled.error, retry }
  return { status: 'ready', questions: settled.questions, error: null, retry }
}
