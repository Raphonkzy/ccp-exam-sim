import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { authState, stubFetch } from './exploration/helpers'

vi.mock('../context/useAuth', () => ({
  useAuth: () => ({ user: authState.user, logout: async () => {} }),
}))

import { AppProvider } from '../context/AppContext'
import { useApp } from '../context/useApp'
import Settings from '../pages/Settings'

function Probe() {
  const { data } = useApp()
  return <output data-testid="flag">{String(data.settings.showIndonesian)}</output>
}

describe('Settings translation default', () => {
  beforeEach(() => {
    authState.user = null
    stubFetch()
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('toggles settings.showIndonesian from the Study tab', () => {
    render(
      <MemoryRouter>
        <AppProvider>
          <Settings />
          <Probe />
        </AppProvider>
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Study' }))
    const box = screen.getByRole('checkbox', { name: 'Show Indonesian explanations by default' }) as HTMLInputElement
    expect(box.checked).toBe(false)
    expect(screen.getByTestId('flag').textContent).toBe('false')
    fireEvent.click(box)
    expect(screen.getByTestId('flag').textContent).toBe('true')
    expect(box.checked).toBe(true)
    fireEvent.click(box)
    expect(screen.getByTestId('flag').textContent).toBe('false')
  })
})
