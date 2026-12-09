import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { authState, flush, probe, Probe, qids, stubFetch } from './helpers'

vi.mock('../../context/useAuth', () => ({
  useAuth: () => ({ user: authState.user, logout: async () => {} }),
}))

import { AppProvider } from '../../context/AppContext'
import { STORAGE_KEY, defaultData } from '../../lib/storage'
import type { ActiveExam, ActivePractice, AnswerRecord, Session } from '../../types/progress'

const user = { id: 'u1', email: 'a@b.c', role: 'user' as const }

const mount = () =>
  render(
    <MemoryRouter>
      <AppProvider>
        <Probe />
      </AppProvider>
    </MemoryRouter>,
  )

const exam = (): ActiveExam => ({
  id: 'exam-1',
  questionIds: qids(3),
  selections: { [qids(1)[0]]: ['a'] },
  flagged: [],
  startedAt: Date.now() - 1000,
  deadline: Date.now() + 3_600_000,
  index: 1,
})
const practice = (): ActivePractice => ({
  id: 'prac-1',
  questionIds: qids(2),
  selections: {},
  checked: [],
  startedAt: Date.now() - 1000,
  index: 0,
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  localStorage.clear()
})

/** **Validates: Requirements 2.7** — EXPECTED TO FAIL on unfixed code. */
describe('active session restore for logged-in user (2.7)', () => {
  beforeEach(() => {
    authState.user = user
    localStorage.clear()
    stubFetch()
  })

  it('syncWithDatabase keeps/restores activeExam and activePractice', async () => {
    mount()
    await act(async () => { await flush() })
    const e = exam()
    const p = practice()
    act(() => {
      probe.app!.setActiveExam(e)
      probe.app!.setActivePractice(p)
    })
    expect(probe.app!.data.activeExam).not.toBeNull()

    await act(async () => {
      await probe.app!.syncWithDatabase()
    })
    expect(probe.app!.data.activeExam).toEqual(e)
    expect(probe.app!.data.activePractice).toEqual(p)
  })

  it('restores active sessions after a page refresh (unmount + remount)', async () => {
    const first = mount()
    await act(async () => { await flush() })
    const e = exam()
    const p = practice()
    act(() => {
      probe.app!.setActiveExam(e)
      probe.app!.setActivePractice(p)
    })
    await act(async () => { await flush() })
    first.unmount()
    probe.app = null

    mount()
    await act(async () => { await flush() })
    expect(probe.app!.data.activeExam).toEqual(e)
    expect(probe.app!.data.activePractice).toEqual(p)
  })
})

/** **Validates: Requirements 2.8** — EXPECTED TO FAIL on unfixed code. */
describe('recordAnswersBatch for logged-in user (2.8)', () => {
  it('sends 65 records in exactly one POST /api/user/answers/batch', async () => {
    authState.user = user
    localStorage.clear()
    const calls = stubFetch()
    mount()
    await act(async () => { await flush() })
    calls.length = 0

    const ids = qids(65)
    act(() => {
      probe.app!.recordAnswersBatch(ids.map((qid) => ({ qid, selected: ['a'], correct: true, mode: 'exam' as const })))
    })
    await act(async () => { await flush() })

    const posts = calls.filter((c) => c.method === 'POST')
    expect(posts.filter((c) => c.url === '/api/user/answers/batch')).toHaveLength(1)
    expect(posts).toHaveLength(1)
    expect(posts.some((c) => c.url === '/api/user/answer')).toBe(false)
  })
})

/** **Validates: Requirements 2.10** — EXPECTED TO FAIL on unfixed code. */
describe('deleteSession keeps answers of other sessions (2.10)', () => {
  it('removes only records of the same mode and within [startedAt, finishedAt]', async () => {
    authState.user = null
    stubFetch()
    const [qid] = qids(1)
    const inSession: AnswerRecord = { ts: 1500, selected: ['a'], correct: false, mode: 'exam' }
    const otherMode: AnswerRecord = { ts: 1600, selected: ['b'], correct: true, mode: 'practice' }
    const otherTime: AnswerRecord = { ts: 9000, selected: ['c'], correct: false, mode: 'exam' }

    const session: Session = {
      id: 'X',
      mode: 'exam',
      startedAt: 1000,
      finishedAt: 2000,
      durationSec: 1,
      questionIds: [qid],
      selections: { [qid]: ['a'] },
      flagged: [],
      correctCount: 0,
      total: 1,
      domainStats: {},
    }
    const d = defaultData()
    d.sessions = [session]
    d.answers = { [qid]: [inSession, otherMode, otherTime] }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(d))

    mount()
    await act(async () => { await flush() })
    act(() => probe.app!.deleteSession('X'))

    expect(probe.app!.data.sessions).toHaveLength(0)
    expect(probe.app!.data.answers[qid]).toEqual([otherMode, otherTime])
  })
})
