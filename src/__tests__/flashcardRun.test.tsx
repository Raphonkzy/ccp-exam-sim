import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const h = vi.hoisted(() => ({ record: vi.fn() }))

vi.mock('../context/useApp', () => ({
  useApp: () => ({
    data: { flashReviews: {}, settings: { showIndonesian: false } },
    recordFlashReview: h.record,
  }),
}))
vi.mock('../lib/translationService', () => ({
  useTranslation: () => ({ entry: undefined, status: 'idle', retry: () => {} }),
}))

import FlashcardRun from '../pages/FlashcardRun'

const mount = (search = '?domain=4') =>
  render(
    <MemoryRouter initialEntries={[`/flashcards/run${search}`]}>
      <FlashcardRun />
    </MemoryRouter>,
  )

const flipButton = () => screen.findByRole('button', { name: 'Show answer' })

describe('FlashcardRun', () => {
  beforeEach(() => h.record.mockReset())
  afterEach(cleanup)

  it('flips with a click and shows the back with both rating buttons', async () => {
    mount()
    const flip = await flipButton()
    expect(flip.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('button', { name: 'I knew it' })).toBeNull()
    fireEvent.click(flip)
    expect(flip.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText('Remember this')).toBeTruthy()
    expect(screen.getByText('Correct answer')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'I knew it' })).toBeTruthy()
    expect(screen.getByRole('button', { name: "I didn't know" })).toBeTruthy()
  })

  it('flips with Space when no control has focus', async () => {
    mount()
    const flip = await flipButton()
    // The mount effects (autofocus + window keydown listener) run in the same flush; wait for them.
    await waitFor(() => expect(document.activeElement).toBe(flip))
    flip.blur()
    fireEvent.keyDown(document.body, { key: ' ' })
    await waitFor(() => expect(flip.getAttribute('aria-expanded')).toBe('true'))
  })

  it('records knew=true / knew=false for the current card and advances', async () => {
    mount()
    fireEvent.click(await flipButton())
    expect(screen.getByText(/^Card 1 of \d+$/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'I knew it' }))
    expect(h.record).toHaveBeenCalledTimes(1)
    expect(h.record).toHaveBeenLastCalledWith(expect.stringMatching(/^d4-/), true)
    expect(screen.getByText(/^Card 2 of \d+$/)).toBeTruthy()
    // the next card starts unflipped
    fireEvent.click(await flipButton())
    fireEvent.click(screen.getByRole('button', { name: "I didn't know" }))
    expect(h.record).toHaveBeenLastCalledWith(expect.stringMatching(/^d4-/), false)
    expect(h.record).toHaveBeenCalledTimes(2)
    expect(screen.getByText(/^Card 3 of \d+$/)).toBeTruthy()
  })

  it('shows a summary with knew / did not know counts and can start another deck', async () => {
    mount()
    await flipButton()
    const total = Number(/of (\d+)$/.exec(screen.getByText(/^Card 1 of \d+$/).textContent ?? '')?.[1])
    expect(total).toBeGreaterThan(0)
    for (let i = 0; i < total; i++) {
      fireEvent.click(await flipButton())
      fireEvent.click(screen.getByRole('button', { name: i < 3 ? 'I knew it' : "I didn't know" }))
    }
    expect(screen.getByText('Deck complete')).toBeTruthy()
    expect(screen.getByText('Knew it: 3')).toBeTruthy()
    expect(screen.getByText(`Didn't know: ${total - 3}`)).toBeTruthy()
    expect(h.record).toHaveBeenCalledTimes(total)
    fireEvent.click(screen.getByRole('button', { name: 'Start another deck' }))
    await waitFor(() => expect(screen.getByText(/^Card 1 of \d+$/)).toBeTruthy())
  })

  it('shows an empty state with a way back when the choice has no cards', async () => {
    mount('?task=9.9')
    expect(await screen.findByText('No cards here')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Back to decks' }).getAttribute('href')).toBe('/flashcards')
  })
})
