import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { authState, probe, Probe, qids, stubFetch } from './helpers'

vi.mock('../../context/useAuth', () => ({
  useAuth: () => ({ user: authState.user, logout: async () => {} }),
}))

import { AppProvider } from '../../context/AppContext'
import ExamRun from '../../pages/ExamRun'
import { STORAGE_KEY, defaultData } from '../../lib/storage'

/**
 * Bug condition exploration for clause 1.11 / 2.11.
 * **Validates: Requirements 2.11**
 * EXPECTED TO FAIL on unfixed code.
 */
describe('ExamRun auto-submit timer cleanup (2.11)', () => {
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
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('does not submit when ExamRun unmounts before the 1500 ms delay elapses', async () => {
    render(
      <MemoryRouter initialEntries={['/exam/run']}>
        <AppProvider>
          <Probe />
          <Routes>
            <Route path="/exam/run" element={<ExamRun />} />
            <Route path="*" element={<div>elsewhere</div>} />
          </Routes>
        </AppProvider>
      </MemoryRouter>,
    )

    // let the exam finish loading (questions are cached, so microtasks suffice) before the deadline passes
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(document.querySelector('[role="status"]')).toBeNull()
    // deadline reached: countdown fires onExpire, which schedules submit in 1500 ms
    act(() => { vi.advanceTimersByTime(1000) })
    // unmount ExamRun by navigating away at t+500 ms into the delay
    act(() => { vi.advanceTimersByTime(500) })
    act(() => { (window as unknown as { __nav: (p: string) => void }).__nav('/elsewhere') })
    // let the pending timer's due time pass
    act(() => { vi.advanceTimersByTime(3000) })

    // Expected: no submission happened (exam still active, no session added)
    expect(probe.app!.data.sessions).toHaveLength(0)
    expect(probe.app!.data.activeExam).not.toBeNull()
  })
})
