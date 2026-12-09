import { describe, it, expect, vi } from 'vitest'
import { selectReviewIds, startSession, REVIEW_MAX } from '../reviewSession'
import { questionIndex } from '../questionIndex'

const ids = questionIndex.slice(0, 30).map((e) => e.id)

describe('selectReviewIds', () => {
  it('keeps order and caps at 20 by default', () => {
    const out = selectReviewIds(ids.map((id) => ({ id })))
    expect(REVIEW_MAX).toBe(20)
    expect(out).toEqual(ids.slice(0, 20))
  })

  it('skips ids outside the index and duplicates', () => {
    const out = selectReviewIds([{ id: 'zz-none' }, { id: ids[0] }, { id: ids[0] }, { id: ids[1] }])
    expect(out).toEqual([ids[0], ids[1]])
  })

  it('honours a custom max, including 0', () => {
    expect(selectReviewIds(ids.map((id) => ({ id })), 3)).toEqual(ids.slice(0, 3))
    expect(selectReviewIds(ids.map((id) => ({ id })), 0)).toEqual([])
  })
})

describe('startSession', () => {
  it('sets a fresh ActivePractice and navigates to /practice/run', () => {
    const setActivePractice = vi.fn()
    const navigate = vi.fn()
    const p = startSession(ids.slice(0, 2), { setActivePractice, navigate, now: () => 123, makeId: () => 'rid' })
    expect(p).toEqual({ id: 'rid', questionIds: ids.slice(0, 2), selections: {}, checked: [], startedAt: 123, index: 0 })
    expect(setActivePractice).toHaveBeenCalledWith(p)
    expect(navigate).toHaveBeenCalledWith('/practice/run')
  })

  it('does nothing for an empty list', () => {
    const setActivePractice = vi.fn()
    const navigate = vi.fn()
    expect(startSession([], { setActivePractice, navigate })).toBeNull()
    expect(setActivePractice).not.toHaveBeenCalled()
    expect(navigate).not.toHaveBeenCalled()
  })
})
