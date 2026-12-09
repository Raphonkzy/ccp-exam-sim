import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { authState, stubFetch } from './exploration/helpers'
import type { Question, TranslationEntry } from '../types/question'

vi.mock('../context/useAuth', () => ({
  useAuth: () => ({ user: authState.user, logout: async () => {} }),
}))

const tr = vi.hoisted(() => ({
  state: { entry: undefined, status: 'idle', retry: () => {} } as {
    entry: TranslationEntry | undefined
    status: 'idle' | 'loading' | 'ready' | 'error'
    retry: () => void
  },
  enabledArgs: [] as boolean[],
}))
vi.mock('../lib/translationService', () => ({
  useTranslation: (_q: unknown, enabled: boolean) => {
    tr.enabledArgs.push(enabled)
    return enabled ? tr.state : { entry: undefined, status: 'idle', retry: () => {} }
  },
}))

import { AppProvider } from '../context/AppContext'
import { ReviewPanel } from '../components/ReviewPanel'
import { loadAllQuestions } from '../lib/questionService'

let q: Question
beforeAll(async () => {
  q = (await loadAllQuestions()).find((x) => x.type === 'single')!
})

const mount = (selected: string[] = []) =>
  render(
    <MemoryRouter>
      <AppProvider>
        <ReviewPanel question={q} selected={selected} />
      </AppProvider>
    </MemoryRouter>,
  )

const fakeEntry = (): TranslationEntry => ({
  explanation: 'PENJELASAN-ID',
  optionExplanations: Object.fromEntries(q.options.map((o) => [o.id, `OPSI-${o.id}-ID`])),
  keyConcept: 'KONSEP-ID',
  translatedFromVersion: 'x',
})

describe('ReviewPanel Indonesian translation', () => {
  beforeEach(() => {
    authState.user = null
    stubFetch()
    tr.state = { entry: undefined, status: 'idle', retry: () => {} }
    tr.enabledArgs.length = 0
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('shows English and requests no translation while the toggle is off', () => {
    mount()
    const btn = screen.getByRole('button', { name: 'Tampilkan dalam Bahasa Indonesia' })
    expect(btn.getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByText(q.explanation)).toBeTruthy()
    expect(tr.enabledArgs.every((e) => e === false)).toBe(true)
  })

  it('toggle switches explanation, option explanations and key concept to Indonesian with lang="id"; question and options stay English', () => {
    tr.state = { entry: fakeEntry(), status: 'ready', retry: () => {} }
    const wrong = q.options.find((o) => !q.correctOptionIds.includes(o.id))!
    mount([wrong.id])
    fireEvent.click(screen.getByRole('button', { name: 'Tampilkan dalam Bahasa Indonesia' }))
    expect(screen.getByRole('button', { name: 'Tampilkan dalam Bahasa Indonesia' }).getAttribute('aria-pressed')).toBe('true')
    const expl = screen.getByText('PENJELASAN-ID')
    expect(expl.getAttribute('lang')).toBe('id')
    expect(screen.getByText('KONSEP-ID').getAttribute('lang')).toBe('id')
    expect(screen.getAllByText(`OPSI-${wrong.id}-ID`).length).toBeGreaterThanOrEqual(2)
    expect(screen.queryByText(q.explanation)).toBeNull()
    expect(screen.getAllByText(wrong.text).length).toBeGreaterThan(0)
    expect(screen.getByRole('region', { name: 'Why your answer is wrong' })).toBeTruthy()
  })

  it('shows a loading indicator and English text while loading', () => {
    tr.state = { entry: undefined, status: 'loading', retry: () => {} }
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'Tampilkan dalam Bahasa Indonesia' }))
    expect(screen.getByText('Loading translation…')).toBeTruthy()
    expect(screen.getByText(q.explanation)).toBeTruthy()
  })

  it('shows the error with a retry button', () => {
    const retry = vi.fn()
    tr.state = { entry: undefined, status: 'error', retry }
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'Tampilkan dalam Bahasa Indonesia' }))
    expect(screen.getByRole('alert')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Coba lagi' }))
    expect(retry).toHaveBeenCalled()
    expect(screen.getByText(q.explanation)).toBeTruthy()
  })

  it('missing entry: English fallback with the "Terjemahan belum tersedia" label', () => {
    tr.state = { entry: undefined, status: 'ready', retry: () => {} }
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'Tampilkan dalam Bahasa Indonesia' }))
    expect(screen.getByText('Terjemahan belum tersedia')).toBeTruthy()
    expect(screen.getByText(q.explanation)).toBeTruthy()
  })
})
