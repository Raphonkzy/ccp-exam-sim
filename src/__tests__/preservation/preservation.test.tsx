import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { authState, flush, probe, Probe, qids, stubFetch } from '../exploration/helpers'

vi.mock('../../context/useAuth', () => ({
  useAuth: () => ({ user: authState.user, logout: async () => {} }),
}))

import { AppProvider } from '../../context/AppContext'
import ExamRun from '../../pages/ExamRun'
import PracticeSession from '../../pages/PracticeSession'
import PracticeSetup from '../../pages/PracticeSetup'
import Results from '../../pages/Results'
import { STORAGE_KEY, defaultData, loadData } from '../../lib/storage'
import type { Session } from '../../types/progress'

const user = { id: 'u1', email: 'a@b.c', role: 'user' as const }

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  localStorage.clear()
  authState.user = null
})

const mountAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppProvider>
        <Probe />
        <Routes>
          <Route path="/practice" element={<PracticeSetup />} />
          <Route path="/practice/run" element={<PracticeSession />} />
          <Route path="/results/:id" element={<Results />} />
          <Route path="/exam/run" element={<ExamRun />} />
          <Route path="*" element={<div data-testid="elsewhere" />} />
        </Routes>
      </AppProvider>
    </MemoryRouter>,
  )

const makeSession = (id: string, ids: string[], over: Partial<Session> = {}): Session => ({
  id,
  mode: 'exam',
  startedAt: 1000,
  finishedAt: 2000,
  durationSec: 1,
  questionIds: ids,
  selections: Object.fromEntries(ids.map((q) => [q, ['__none__']])),
  flagged: [],
  correctCount: 0,
  total: ids.length,
  domainStats: {},
  ...over,
})

/** **Validates: Requirements 3.6** */
describe('guest persistence (3.6)', () => {
  beforeEach(() => {
    authState.user = null
    stubFetch()
    localStorage.clear()
  })

  it('persists guest state to STORAGE_KEY and loads it back after remount', async () => {
    const first = mountAt('/nowhere')
    await act(async () => { await flush() })
    act(() => {
      probe.app!.toggleBookmark('d1-0001')
      probe.app!.recordAnswer('d1-0001', ['a'], false, 'practice')
    })
    await act(async () => { await flush() })

    const raw = localStorage.getItem(STORAGE_KEY)
    expect(raw).not.toBeNull()
    const stored = JSON.parse(raw!)
    expect(stored.bookmarks).toContain('d1-0001')
    expect(stored.answers['d1-0001']).toHaveLength(1)

    first.unmount()
    probe.app = null
    expect(loadData().bookmarks).toContain('d1-0001')

    mountAt('/nowhere')
    await act(async () => { await flush() })
    expect(probe.app!.data.bookmarks).toContain('d1-0001')
    expect(probe.app!.data.answers['d1-0001']).toHaveLength(1)
  })
})

/** **Validates: Requirements 3.7** */
describe('starting practice (3.7)', () => {
  beforeEach(() => {
    authState.user = null
    stubFetch()
    localStorage.clear()
  })

  it('Practice Setup start creates an activePractice and opens the session', async () => {
    mountAt('/practice')
    await act(async () => { await flush() })
    const startBtn = screen.getAllByRole('button').find((b) => /start/i.test(b.textContent ?? '') && !(b as HTMLButtonElement).disabled)!
    await act(async () => { fireEvent.click(startBtn) })

    expect(probe.app!.data.activePractice).not.toBeNull()
    expect(probe.app!.data.activePractice!.questionIds.length).toBe(10)
    expect(screen.getByRole('progressbar')).toBeTruthy()
  })

  it('Results "retry wrong" creates an activePractice with the wrong ids and opens the session', async () => {
    const ids = qids(3)
    const d = defaultData()
    d.sessions = [makeSession('S1', ids)]
    localStorage.setItem(STORAGE_KEY, JSON.stringify(d))

    mountAt('/results/S1')
    await act(async () => { await flush() })
    const btn = screen.getAllByRole('button').find((b) => /Retry only wrong questions \(3\)/.test(b.textContent ?? ''))!
    await act(async () => { fireEvent.click(btn) })

    expect(probe.app!.data.activePractice?.questionIds.slice().sort()).toEqual(ids.slice().sort())
    expect(screen.getByRole('progressbar')).toBeTruthy()
  })
})

/** **Validates: Requirements 3.10** */
describe('ExamRun auto-submit when still mounted (3.10)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    authState.user = null
    stubFetch()
    const d = defaultData()
    d.activeExam = {
      id: 'exam-1',
      questionIds: qids(3),
      selections: {},
      flagged: [],
      startedAt: Date.now() - 1000,
      deadline: Date.now() + 1000,
      index: 0,
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(d))
  })

  it('submits 1500 ms after time-up and not before', async () => {
    mountAt('/exam/run')
    // flush the (cached) question loading before time advances so the 1500 ms timer gets scheduled
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    act(() => { vi.advanceTimersByTime(1000) })
    act(() => { vi.advanceTimersByTime(1000) })
    expect(probe.app!.data.sessions).toHaveLength(0)
    expect(probe.app!.data.activeExam).not.toBeNull()

    act(() => { vi.advanceTimersByTime(1000) })
    expect(probe.app!.data.sessions).toHaveLength(1)
    expect(probe.app!.data.sessions[0].id).toBe('exam-1')
    expect(probe.app!.data.activeExam).toBeNull()
  })
})

/** **Validates: Requirements 3.11** */
describe('deleteSession (3.11)', () => {
  const [q1, q2] = qids(2)

  const seed = () => {
    const d = defaultData()
    d.sessions = [makeSession('X', [q1], { selections: { [q1]: ['a'] } })]
    d.answers = {
      [q1]: [{ ts: 1500, selected: ['a'], correct: false, mode: 'exam' }],
      [q2]: [{ ts: 5000, selected: ['b'], correct: true, mode: 'practice' }],
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(d))
  }

  it('guest: removes the session row and its own answers, keeps unrelated answers', async () => {
    authState.user = null
    const calls = stubFetch()
    seed()
    mountAt('/nowhere')
    await act(async () => { await flush() })
    act(() => probe.app!.deleteSession('X'))

    expect(probe.app!.data.sessions).toHaveLength(0)
    expect(probe.app!.data.answers[q1]).toBeUndefined()
    expect(probe.app!.data.answers[q2]).toHaveLength(1)
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false)
  })

  it('logged-in: removes the session row and calls DELETE /api/user/attempts/:id', async () => {
    authState.user = user
    const calls = stubFetch({
      attempts: [],
      bookmarks: [],
      progress: { answers: {} },
    })
    // Server state is empty, so seed state through the context after the initial sync.
    mountAt('/nowhere')
    await act(async () => { await flush() })
    // Records are stamped with Date.now(), so the session window must include "now" (2.10 only removes in-window records).
    const now = Date.now()
    const session = makeSession('X', [q1], {
      selections: { [q1]: ['a'] },
      startedAt: now - 1000,
      finishedAt: now + 1000,
    })
    act(() => {
      probe.app!.addSession(session)
      probe.app!.recordAnswer(q1, ['a'], false, 'exam')
      probe.app!.recordAnswer(q2, ['b'], true, 'practice')
    })
    await act(async () => { await flush() })
    expect(probe.app!.data.sessions).toHaveLength(1)
    calls.length = 0

    act(() => probe.app!.deleteSession('X'))
    await act(async () => { await flush() })

    expect(probe.app!.data.sessions).toHaveLength(0)
    expect(probe.app!.data.answers[q1]).toBeUndefined()
    expect(probe.app!.data.answers[q2]).toHaveLength(1)
    const del = calls.filter((c) => c.method === 'DELETE')
    expect(del).toHaveLength(1)
    expect(del[0].url).toBe('/api/user/attempts/X')
  })
})
