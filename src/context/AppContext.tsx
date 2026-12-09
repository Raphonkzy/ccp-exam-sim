import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { ActiveExam, ActivePractice, AnswerRecord, AppData, FlashRecord, SessionMode, Session, Settings } from '../types/progress'
import { defaultData, loadData, saveData, STORAGE_KEY } from '../lib/storage'
import { removeSessionAnswers } from '../lib/progress'
import { clearActive, loadActive, saveActive } from '../lib/activeSession'
import { applyPalette } from '../lib/palettes'
import { backoffMs, clear as clearOutbox, createSender, drain, enqueue, pending } from '../lib/outbox'
import { mergeAnswerRecords, mergeFlashRecords } from '../lib/mergeRecords'
import { useAuth } from './useAuth'
import { Ctx } from './appCtx'



function mergeByQid<T extends { ts: number }>(
  merge: (a: readonly T[], b: readonly T[]) => { merged: T[] },
  ...sources: Array<Record<string, T[]> | null | undefined>
): Record<string, T[]> {
  const out: Record<string, T[]> = {}
  for (const src of sources) {
    if (!src || typeof src !== 'object') continue
    for (const [qid, recs] of Object.entries(src)) {
      if (!Array.isArray(recs)) continue
      out[qid] = merge(out[qid] ?? [], recs).merged
    }
  }
  return out
}

function toggle(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id]
}

export function AppProvider({ children }: { children: ReactNode }) {
  const { user, logout: authLogout } = useAuth()
  const prevUserRef = useRef(user)
  const restoredForUserRef = useRef<string | null>(null)
  const [data, setData] = useState<AppData>(loadData)
  const [dbSyncing, setDbSyncing] = useState(false)
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null)
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const retryAttemptRef = useRef(0)
  const userIdRef = useRef<string | null>(user ? String(user.id) : null)

  const stopRetry = useCallback(() => {
    if (retryTimerRef.current) clearTimeout(retryTimerRef.current)
    retryTimerRef.current = null
    retryAttemptRef.current = 0
  }, [])

  const drainOutbox = useCallback(async () => {
    if (!user) return
    const uid = String(user.id)
    const run = async () => {
      const res = await drain(uid, createSender())
      if (userIdRef.current !== uid) return
      if (res.retryable) {
        if (retryTimerRef.current) clearTimeout(retryTimerRef.current)
        retryTimerRef.current = setTimeout(() => {
          retryTimerRef.current = null
          void run()
        }, backoffMs(retryAttemptRef.current++))
      } else {
        retryAttemptRef.current = 0
      }
    }
    await run()
  }, [user])

  useEffect(() => {
    userIdRef.current = user ? String(user.id) : null
    return stopRetry
  }, [user, stopRetry])

  useEffect(() => {
    if (!user) return
    const onOnline = () => { void drainOutbox() }
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
  }, [user, drainOutbox])

  useEffect(() => {
    const prevUser = prevUserRef.current
    const wasLoggedIn = Boolean(prevUser)
    const isLoggedIn = Boolean(user)
    prevUserRef.current = user

    if (wasLoggedIn && !isLoggedIn) {
      restoredForUserRef.current = null
      if (prevUser) clearActive(prevUser.id)
      // User just logged out: clear localStorage cache and reset state to clean defaults
      try {
        localStorage.removeItem(STORAGE_KEY)
      } catch {}
      setData(defaultData())
      return
    }

    if (!user) {
      saveData(data)
    }
  }, [data, user])

  useEffect(() => {
    if (user && restoredForUserRef.current === user.id) {
      saveActive(user.id, { activeExam: data.activeExam, activePractice: data.activePractice })
    }
  }, [user, data.activeExam, data.activePractice])

  useEffect(() => {
    applyPalette(data.settings.palette ?? 'oxford-navy')
  }, [data.settings.palette])

  useEffect(() => {
    document.documentElement.lang = 'en'
  }, [])

  const syncWithDatabase = useCallback(async () => {
    if (!user) return
    setDbSyncing(true)
    const uid = String(user.id)
    const alreadySynced = restoredForUserRef.current === user.id
    const restoreActiveOnly = () => {
      const active = loadActive(user.id)
      restoredForUserRef.current = user.id
      setData((d) => ({ ...d, ...active }))
    }
    try {
      await drainOutbox()
      const res = await fetch('/api/user/full-state', { credentials: 'include' })
      if (!res.ok) {
        restoreActiveOnly()
        return
      }
      const serverState = await res.json()

      const mappedSessions: Session[] = (serverState.attempts || []).map((a: {
        id: string
        score: number
        total: number
        passed: boolean
        answers: Record<string, string[]> | string
        domain_scores: Record<number, { correct: number; total: number }> | string
        started_at: string | null
        finished_at: string | null
      }) => {
        const startedAt = a.started_at ? new Date(a.started_at).getTime() : Date.now()
        const finishedAt = a.finished_at ? new Date(a.finished_at).getTime() : Date.now()
        let selections: Record<string, string[]> = {}
        try {
          selections = typeof a.answers === 'string' ? JSON.parse(a.answers) : (a.answers ?? {})
        } catch {
          selections = {}
        }
        let domainStats: Record<number, { correct: number; total: number }> = {}
        try {
          domainStats = typeof a.domain_scores === 'string' ? JSON.parse(a.domain_scores) : (a.domain_scores ?? {})
        } catch {
          domainStats = {}
        }
        return {
          id: a.id,
          mode: 'exam' as const,
          startedAt,
          finishedAt,
          durationSec: Math.max(0, Math.round((finishedAt - startedAt) / 1000)),
          questionIds: Object.keys(selections),
          selections,
          flagged: [],
          correctCount: a.score,
          total: a.total,
          domainStats,
          estScore: a.total ? Math.round(100 + (a.score / a.total) * 900) : 100,
          passed: a.passed,
        }
      })

      const active = loadActive(user.id)
      restoredForUserRef.current = user.id
      // Items still queued (offline or failed) must survive the sync.
      const queued = pending(uid)
      const queuedAnswers: Record<string, AnswerRecord[]> = {}
      const queuedFlash: Record<string, FlashRecord[]> = {}
      let queuedSettings: Record<string, unknown> = {}
      for (const item of queued) {
        if (item.kind === 'answers') {
          for (const r of item.records) (queuedAnswers[r.qid] ??= []).push({ ts: r.ts, selected: r.selected, correct: r.correct, mode: r.mode as SessionMode })
        } else if (item.kind === 'flash') {
          for (const r of item.records) (queuedFlash[r.qid] ??= []).push({ ts: r.ts, knew: r.knew })
        } else {
          queuedSettings = { ...queuedSettings, ...item.patch }
        }
      }
      setData((d) => ({
        version: 1,
        settings: { ...defaultData().settings, ...(serverState.progress?.settings || {}), ...queuedSettings },
        answers: mergeByQid(mergeAnswerRecords, serverState.progress?.answers, queuedAnswers, alreadySynced ? d.answers : null),
        flashReviews: mergeByQid(mergeFlashRecords, serverState.progress?.flashReviews, queuedFlash, alreadySynced ? d.flashReviews : null),
        bookmarks: Array.isArray(serverState.bookmarks) ? serverState.bookmarks : [],
        confusing: Array.isArray(serverState.progress?.confusing) ? serverState.progress.confusing : [],
        sessions: mappedSessions,
        activeExam: active.activeExam,
        activePractice: active.activePractice,
      }))
      setLastSyncedAt(new Date())
    } catch (e) {
      console.warn('Failed to sync with database:', e)
      if (restoredForUserRef.current !== user.id) restoreActiveOnly()
    } finally {
      setDbSyncing(false)
    }
  }, [user, drainOutbox])

  useEffect(() => {
    if (user) {
      queueMicrotask(() => { void syncWithDatabase() })
    }
  }, [user, syncWithDatabase])

  const clearGuestCache = useCallback(() => {
    try {
      localStorage.removeItem(STORAGE_KEY)
    } catch {}
  }, [])

  const handleLogout = useCallback(async () => {
    restoredForUserRef.current = null
    stopRetry()
    if (user) {
      clearActive(user.id)
      clearOutbox(String(user.id))
    }
    try {
      localStorage.removeItem(STORAGE_KEY)
    } catch {}
    setData(defaultData())
    await authLogout()
  }, [authLogout, user, stopRetry])

  const migrateGuestData = useCallback(async (guestSnapshot?: AppData) => {
    const current = guestSnapshot ?? loadData()
    const hasData =
      current.sessions.length > 0 ||
      current.bookmarks.length > 0 ||
      Object.keys(current.answers).length > 0 ||
      current.confusing.length > 0 ||
      Object.keys(current.flashReviews ?? {}).length > 0

    if (hasData) {
      try {
        await fetch('/api/user/sync', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            attempts: current.sessions,
            bookmarks: current.bookmarks,
            answers: current.answers,
            confusing: current.confusing,
            settings: current.settings,
            flashReviews: current.flashReviews ?? {},
          }),
        })
      } catch (err) {
        console.warn('Failed to migrate guest data on registration:', err)
      }
    }

    try {
      localStorage.removeItem(STORAGE_KEY)
    } catch {}

    await syncWithDatabase()
  }, [syncWithDatabase])

  const setSettings = useCallback(
    (patch: Partial<Settings>) => {
      setData((d) => ({ ...d, settings: { ...d.settings, ...patch } }))
      if (user) {
        enqueue(String(user.id), { kind: 'settings', patch: { ...patch } })
        void drainOutbox()
      }
    },
    [user, drainOutbox],
  )

  const recordAnswersBatch = useCallback(
    (records: { qid: string; selected: string[]; correct: boolean; mode: SessionMode }[]) => {
      if (records.length === 0) return
      const now = Date.now()
      setData((d) => {
        const nextAnswers = { ...d.answers }
        for (const r of records) {
          nextAnswers[r.qid] = [
            ...(nextAnswers[r.qid] ?? []),
            { ts: now, selected: r.selected, correct: r.correct, mode: r.mode },
          ]
        }
        return { ...d, answers: nextAnswers }
      })
      if (user) {
        enqueue(String(user.id), { kind: 'answers', records: records.map((r) => ({ ...r, ts: now })) })
        void drainOutbox()
      }
    },
    [user, drainOutbox],
  )

  const recordFlashReview = useCallback(
    (qid: string, knew: boolean) => {
      const now = Date.now()
      setData((d) => ({
        ...d,
        flashReviews: { ...d.flashReviews, [qid]: [...(d.flashReviews[qid] ?? []), { ts: now, knew }] },
      }))
      if (user) {
        enqueue(String(user.id), { kind: 'flash', records: [{ qid, knew, ts: now }] })
        void drainOutbox()
      }
    },
    [user, drainOutbox],
  )

  const recordAnswer = useCallback(
    (qid: string, selected: string[], correct: boolean, mode: SessionMode) => {
      recordAnswersBatch([{ qid, selected, correct, mode }])
    },
    [recordAnswersBatch],
  )

  const toggleBookmark = useCallback(
    (qid: string) => {
      setData((d) => {
        const next = toggle(d.bookmarks, qid)
        const isAdding = next.includes(qid)
        if (user) {
          fetch(`/api/user/bookmarks/${encodeURIComponent(qid)}`, {
            method: isAdding ? 'POST' : 'DELETE',
            credentials: 'include',
          }).catch(() => {})
        }
        return { ...d, bookmarks: next }
      })
    },
    [user],
  )

  const toggleConfusing = useCallback(
    (qid: string) => {
      setData((d) => {
        const next = toggle(d.confusing, qid)
        if (user) {
          fetch('/api/user/sync', {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ confusing: next }),
          }).catch(() => {})
        }
        return { ...d, confusing: next }
      })
    },
    [user],
  )

  const addSession = useCallback(
    (s: Session) => {
      setData((d) => ({ ...d, sessions: [s, ...d.sessions.filter((x) => x.id !== s.id)] }))
      if (user) {
        fetch('/api/user/attempts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            id: s.id,
            score: s.correctCount,
            total: s.total,
            answers: s.selections,
            domain_scores: s.domainStats,
            started_at: s.startedAt,
            finished_at: s.finishedAt,
          }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((resData) => {
            if (resData?.id && resData.id !== s.id) {
              setData((curr) => ({
                ...curr,
                sessions: curr.sessions.map((sess) => (sess.id === s.id ? { ...sess, id: resData.id } : sess)),
              }))
            }
          })
          .catch((err) => console.warn('Failed to persist attempt to database:', err))
      }
    },
    [user],
  )

  const deleteSession = useCallback(
    (id: string) => {
      setData((d) => {
        const session = d.sessions.find((s) => s.id === id)
        // Remove only the answer records that belong to this session
        const nextAnswers = session ? removeSessionAnswers(d.answers, session) : d.answers
        return {
          ...d,
          sessions: d.sessions.filter((s) => s.id !== id),
          answers: nextAnswers,
        }
      })
      if (user) {
        // Backend handles scrubbing answers & mistakes from user_progress too
        fetch(`/api/user/attempts/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          credentials: 'include',
        }).catch((err) => console.warn('Failed to delete attempt from database:', err))
      }
    },
    [user],
  )

  const setActiveExam = useCallback(
    (e: ActiveExam | null) => setData((d) => ({ ...d, activeExam: e })),
    [],
  )

  const setActivePractice = useCallback(
    (p: ActivePractice | null) => setData((d) => ({ ...d, activePractice: p })),
    [],
  )

  const discardExam = useCallback(() => {
    setData((d) => {
      const exam = d.activeExam
      if (!exam) return { ...d, activeExam: null }
      const startedAt = exam.startedAt
      const qidSet = new Set(exam.questionIds)
      const nextAnswers: Record<string, typeof d.answers[string]> = {}
      for (const [qid, records] of Object.entries(d.answers)) {
        if (qidSet.has(qid)) {
          const remaining = records.filter((r) => r.mode !== 'exam' || r.ts < startedAt)
          if (remaining.length > 0) {
            nextAnswers[qid] = remaining
          }
        } else {
          nextAnswers[qid] = records
        }
      }
      return {
        ...d,
        activeExam: null,
        answers: nextAnswers,
      }
    })
  }, [])

  const discardPractice = useCallback(() => {
    setData((d) => {
      const practice = d.activePractice
      if (!practice) return { ...d, activePractice: null }
      const startedAt = practice.startedAt
      const qidSet = new Set(practice.questionIds)
      const nextAnswers: Record<string, typeof d.answers[string]> = {}
      for (const [qid, records] of Object.entries(d.answers)) {
        if (qidSet.has(qid)) {
          const remaining = records.filter((r) => r.mode !== 'practice' || r.ts < startedAt)
          if (remaining.length > 0) {
            nextAnswers[qid] = remaining
          }
        } else {
          nextAnswers[qid] = records
        }
      }
      return {
        ...d,
        activePractice: null,
        answers: nextAnswers,
      }
    })
  }, [])

  const replaceData = useCallback((nd: AppData) => setData(nd), [])

  const resetData = useCallback(async () => {
    if (user) {
      stopRetry()
      clearOutbox(String(user.id))
      try {
        await fetch('/api/user/reset', { method: 'DELETE', credentials: 'include' })
      } catch (err) {
        console.error('Failed to reset DB data:', err)
      }
    }
    // Clear localStorage so guest data is wiped and DB users do not re-sync stale data.
    localStorage.removeItem(STORAGE_KEY)
    const clean = defaultData()
    setData(clean)
    setLastSyncedAt(null)
  }, [user, stopRetry])

  const value = useMemo(
    () => ({
      data,
      dbSyncing,
      lastSyncedAt,
      syncWithDatabase,
      setSettings,
      recordAnswer,
      recordAnswersBatch,
      recordFlashReview,
      toggleBookmark,
      toggleConfusing,
      addSession,
      deleteSession,
      setActiveExam,
      setActivePractice,
      discardExam,
      discardPractice,
      replaceData,
      resetData,
      migrateGuestData,
      clearGuestCache,
      handleLogout,
    }),
    [
      data,
      dbSyncing,
      lastSyncedAt,
      syncWithDatabase,
      migrateGuestData,
      clearGuestCache,
      handleLogout,
      setSettings,
      recordAnswer,
      recordAnswersBatch,
      recordFlashReview,
      toggleBookmark,
      toggleConfusing,
      addSession,
      deleteSession,
      setActiveExam,
      setActivePractice,
      discardExam,
      discardPractice,
      replaceData,
      resetData,
    ],
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

