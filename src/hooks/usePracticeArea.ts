import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../context/useApp'
import { loadDomain } from '../lib/questionService'
import { startSession } from '../lib/reviewSession'
import { pickPracticeSet, type AreaStat } from '../lib/weakness'

/** Number of questions in a weakness practice session (A9). */
export const PRACTICE_SIZE = 10

export interface PracticeAreaState {
  /** Task statement id being loaded, or null. */
  loadingId: string | null
  error: Error | null
  /** True when the last start found no questions for the area. */
  empty: boolean
  start: (area: Pick<AreaStat, 'id' | 'domain'>) => void
  retry: () => void
}

/** Loads a task statement's questions and starts a practice session from its weakest-first selection. */
export function usePracticeArea(): PracticeAreaState {
  const { data, setActivePractice } = useApp()
  const navigate = useNavigate()
  const [loadingId, setLoadingId] = useState<string | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const [empty, setEmpty] = useState(false)
  const last = useRef<Pick<AreaStat, 'id' | 'domain'> | null>(null)
  const busy = useRef(false)
  const dataRef = useRef(data)
  useEffect(() => {
    dataRef.current = data
  }, [data])

  const start = useCallback(
    (area: Pick<AreaStat, 'id' | 'domain'>) => {
      if (busy.current) return
      busy.current = true
      last.current = area
      setLoadingId(area.id)
      setError(null)
      setEmpty(false)
      loadDomain(area.domain)
        .then((all) => {
          const own = all.filter((q) => q.taskStatement === area.id)
          const ids = pickPracticeSet(own, dataRef.current, PRACTICE_SIZE)
          if (ids.length === 0) setEmpty(true)
          else startSession(ids, { setActivePractice, navigate })
        })
        .catch((e: unknown) => setError(e instanceof Error ? e : new Error(String(e))))
        .finally(() => {
          busy.current = false
          setLoadingId(null)
        })
    },
    [navigate, setActivePractice],
  )

  const retry = useCallback(() => {
    if (last.current) start(last.current)
  }, [start])

  return { loadingId, error, empty, start, retry }
}
