import { describe, it, expect, beforeEach, vi } from 'vitest'
import { saveActive, loadActive, clearActive, activeKey } from '../activeSession'
import type { ActiveExam, ActivePractice } from '../../types/progress'

const store = new Map<string, string>()
beforeEach(() => {
  store.clear()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  })
})

const exam: ActiveExam = {
  id: 'e1', questionIds: ['d1-0001'], selections: { 'd1-0001': ['A'] },
  flagged: [], startedAt: 1000, deadline: 1, index: 0, // deadline already passed
}
const practice: ActivePractice = {
  id: 'p1', questionIds: ['d2-0001'], selections: {}, checked: [], startedAt: 2000, index: 0,
}

describe('activeSession', () => {
  it('returns empty state for a missing key', () => {
    expect(loadActive('u1')).toEqual({ activeExam: null, activePractice: null })
  })

  it('returns empty state for corrupt JSON or wrong shape', () => {
    store.set(activeKey('u1'), '{not json')
    expect(loadActive('u1')).toEqual({ activeExam: null, activePractice: null })
    store.set(activeKey('u1'), JSON.stringify({ activeExam: { questionIds: 'x' }, activePractice: 5 }))
    expect(loadActive('u1')).toEqual({ activeExam: null, activePractice: null })
  })

  it('round-trips state, including an expired exam', () => {
    saveActive('u1', { activeExam: exam, activePractice: practice })
    expect(store.has('ccp.active.u1')).toBe(true)
    expect(loadActive('u1')).toEqual({ activeExam: exam, activePractice: practice })
  })

  it('removes the key when both fields are null', () => {
    saveActive('u1', { activeExam: exam, activePractice: null })
    saveActive('u1', { activeExam: null, activePractice: null })
    expect(store.has(activeKey('u1'))).toBe(false)
  })

  it('isolates users and clearActive only clears one', () => {
    saveActive('u1', { activeExam: exam, activePractice: null })
    saveActive('u2', { activeExam: null, activePractice: practice })
    expect(loadActive('u1').activePractice).toBeNull()
    expect(loadActive('u2').activeExam).toBeNull()
    clearActive('u1')
    expect(loadActive('u1').activeExam).toBeNull()
    expect(loadActive('u2').activePractice).toEqual(practice)
  })

  it('never throws when storage fails', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('denied') },
      setItem: () => { throw new Error('quota') },
      removeItem: () => { throw new Error('denied') },
    })
    expect(() => saveActive('u1', { activeExam: exam, activePractice: null })).not.toThrow()
    expect(() => clearActive('u1')).not.toThrow()
    expect(loadActive('u1')).toEqual({ activeExam: null, activePractice: null })
  })
})
