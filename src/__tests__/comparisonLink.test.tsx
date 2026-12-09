import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const cardsForQuestion = vi.hoisted(() => vi.fn())
vi.mock('../lib/comparisonService', () => ({ cardsForQuestion }))

import { ComparisonLink } from '../components/ComparisonLink'
import type { ComparisonCard } from '../types/comparison'

const card = { id: 's3-vs-ebs', title: 'S3 vs EBS vs EFS' } as ComparisonCard

const mount = () =>
  render(
    <MemoryRouter>
      <ComparisonLink questionId="d1-0001" />
    </MemoryRouter>,
  )

describe('ComparisonLink', () => {
  beforeEach(() => {
    cardsForQuestion.mockReset()
  })
  afterEach(() => {
    cleanup()
  })

  it('links to /compare/:id with the card title for a matching card', async () => {
    cardsForQuestion.mockResolvedValue([card])
    mount()
    const link = await screen.findByRole('link', { name: /S3 vs EBS vs EFS/ })
    expect(link.getAttribute('href')).toBe('/compare/s3-vs-ebs')
    expect(cardsForQuestion).toHaveBeenCalledWith('d1-0001')
  })

  it('renders nothing when no card matches', async () => {
    cardsForQuestion.mockResolvedValue([])
    const { container } = mount()
    await waitFor(() => expect(cardsForQuestion).toHaveBeenCalled())
    expect(container.innerHTML).toBe('')
  })

  it('renders nothing when loading fails', async () => {
    cardsForQuestion.mockRejectedValue(new Error('chunk failed'))
    const { container } = mount()
    await waitFor(() => expect(cardsForQuestion).toHaveBeenCalled())
    await Promise.resolve()
    expect(container.innerHTML).toBe('')
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
