import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { authState, probe, Probe, qids, stubFetch } from './helpers'

vi.mock('../../context/useAuth', () => ({
  useAuth: () => ({ user: authState.user, logout: async () => {} }),
}))

import { AppProvider } from '../../context/AppContext'
import MistakeBank from '../../pages/MistakeBank'
import PracticeSession from '../../pages/PracticeSession'
import { STORAGE_KEY, defaultData } from '../../lib/storage'

/**
 * Bug condition exploration for clause 1.6 / 2.6.
 * **Validates: Requirements 2.6**
 * EXPECTED TO FAIL on unfixed code.
 */
describe('Practice All in MistakeBank (2.6)', () => {
  const wrong = qids(3)

  beforeEach(() => {
    authState.user = null
    stubFetch()
    const d = defaultData()
    for (const id of wrong) d.answers[id] = [{ ts: 1000, selected: ['a'], correct: false, mode: 'practice' }]
    localStorage.setItem(STORAGE_KEY, JSON.stringify(d))
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('sets activePractice with all wrong ids and opens a session at /practice/run', async () => {
    render(
      <MemoryRouter initialEntries={['/mistakes']}>
        <AppProvider>
          <Probe />
          <Routes>
            <Route path="/mistakes" element={<MistakeBank />} />
            <Route path="/practice/run" element={<PracticeSession />} />
            <Route path="/practice" element={<div data-testid="practice-setup" />} />
          </Routes>
        </AppProvider>
      </MemoryRouter>,
    )

    const btn = await waitFor(() => {
      const b = screen.getAllByRole('button').find((x) => /practice/i.test(x.textContent ?? ''))
      expect(b).toBeTruthy()
      return b!
    })
    await act(async () => {
      fireEvent.click(btn)
    })

    // Expected: a new session containing every wrong id is active
    expect(probe.app!.data.activePractice?.questionIds.slice().sort()).toEqual(wrong.slice().sort())
    // Expected: not redirected to the setup page, a running session is shown
    expect(screen.queryByTestId('practice-setup')).toBeNull()
    expect(await screen.findByRole('progressbar')).toBeTruthy()
  })
})
