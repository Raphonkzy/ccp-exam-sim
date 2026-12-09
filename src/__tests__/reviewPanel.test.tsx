import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { authState, stubFetch } from './exploration/helpers'

vi.mock('../context/useAuth', () => ({
  useAuth: () => ({ user: authState.user, logout: async () => {} }),
}))

import { AppProvider } from '../context/AppContext'
import { ReviewPanel } from '../components/ReviewPanel'
import type { Question } from '../types/question'
import { loadAllQuestions } from '../lib/questionService'

let single: Question
let multi: Question
beforeAll(async () => {
  const allQuestions = await loadAllQuestions()
  single = allQuestions.find((q) => q.type === 'single')!
  multi = allQuestions.find((q) => q.type === 'multiple' && q.options.length > q.correctOptionIds.length + 1)!
})
const mount = (q: Question, selected: string[]) =>
  render(
    <MemoryRouter>
      <AppProvider>
        <ReviewPanel question={q} selected={selected} />
      </AppProvider>
    </MemoryRouter>,
  )

describe('ReviewPanel personal feedback', () => {
  beforeEach(() => {
    authState.user = null
    stubFetch()
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('wrong single answer: shows "Why your answer is wrong" with the picked option explanation', () => {
    const wrongId = single.options.find((o) => !single.correctOptionIds.includes(o.id))!.id
    mount(single, [wrongId])
    const block = screen.getByRole('region', { name: 'Why your answer is wrong' })
    expect(block.textContent).toContain(single.optionExplanations[wrongId])
    expect(screen.getByRole('heading', { name: 'Why the correct answer is right' })).toBeTruthy()
    expect(screen.getAllByText('Your answer').length).toBeGreaterThan(0)
  })

  it('right single answer: shows "Why your answer is right"', () => {
    const id = single.correctOptionIds[0]
    mount(single, [id])
    const block = screen.getByRole('region', { name: 'Why your answer is right' })
    expect(block.textContent).toContain(single.optionExplanations[id])
    expect(screen.queryByText('Why your answer is wrong')).toBeNull()
  })

  it('partial multiple answer: shows picked-right, picked-wrong and missed groups', () => {
    const [c1, c2] = multi.correctOptionIds
    const w = multi.options.find((o) => !multi.correctOptionIds.includes(o.id))!.id
    mount(multi, [c1, w])
    const block = screen.getByRole('region', { name: 'Why your answer is wrong' })
    expect(block.textContent).toContain('Picked and correct')
    expect(block.textContent).toContain('Picked but wrong')
    expect(block.textContent).toContain('Correct but not picked')
    for (const id of [c1, w, c2]) expect(block.textContent).toContain(multi.optionExplanations[id])
  })

  it('unanswered: no personal block', () => {
    mount(single, [])
    expect(screen.queryByText('Why your answer is wrong')).toBeNull()
    expect(screen.queryByText('Why your answer is right')).toBeNull()
    expect(screen.getByText('Not answered')).toBeTruthy()
  })
})
