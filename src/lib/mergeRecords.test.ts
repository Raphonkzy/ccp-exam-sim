import { describe, it, expect } from 'vitest'
import { mergeAnswerRecords, mergeFlashRecords, recordKey } from './mergeRecords'

const a = (ts: number, sel: string[], correct = true) => ({ ts, selected: sel, correct, mode: 'practice' })

describe('mergeRecords', () => {
  it('dedupes by ts, mode and sorted selected, and counts added', () => {
    const ex = [a(1, ['A', 'B'])]
    const r = mergeAnswerRecords(ex, [a(1, ['B', 'A']), a(2, ['C'], false)])
    expect(r.added).toBe(1)
    expect(r.merged.map((x) => x.ts)).toEqual([1, 2])
    expect(recordKey(a(1, ['B', 'A']))).toBe(recordKey(a(1, ['A', 'B'])))
  })
  it('is idempotent and commutative', () => {
    const x = [a(3, ['A']), a(1, ['B'])]
    const y = [a(2, ['C']), a(1, ['B'])]
    expect(mergeAnswerRecords(x, x).merged).toEqual(mergeAnswerRecords(x, []).merged)
    expect(mergeAnswerRecords(x, y).merged).toEqual(mergeAnswerRecords(y, x).merged)
    expect(mergeAnswerRecords(x, x).added).toBe(0)
  })
  it('merges flash records by ts', () => {
    const r = mergeFlashRecords([{ ts: 1, knew: true }], [{ ts: 1, knew: true }, { ts: 2, knew: false }])
    expect(r.added).toBe(1)
    expect(r.merged).toHaveLength(2)
  })
})
