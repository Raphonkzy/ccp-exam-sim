// Feature: clf02-improvements, Property 6: Validator struktur soal
// Validates: Requirements 2.12
import { describe, it, expect } from 'vitest'
import fc from 'fast-check'
import { checkStructure, type StructureInput } from '../structure'

const ids = ['A', 'B', 'C', 'D', 'E', 'F', 'G']

const arbQuestion: fc.Arbitrary<StructureInput> = fc.record({
  type: fc.constantFrom('single' as const, 'multiple' as const),
  options: fc
    .array(fc.constantFrom(...ids), { minLength: 2, maxLength: 7 })
    .map((a) => a.map((id) => ({ id }))),
  // 0-4 answers drawn from existing and non-existing ids, duplicates possible
  correctOptionIds: fc.array(fc.constantFrom(...ids, 'Z'), { minLength: 0, maxLength: 4 }),
})

// Valid unique-id questions so that the "valid" branch is hit often.
const arbValid: fc.Arbitrary<StructureInput> = fc
  .constantFrom('single' as const, 'multiple' as const)
  .chain((type) => {
    const n = type === 'single' ? 4 : 5
    const k = type === 'single' ? 1 : 2
    return fc
      .shuffledSubarray(ids, { minLength: n, maxLength: n })
      .chain((opt) =>
        fc.shuffledSubarray(opt, { minLength: k, maxLength: k }).map((c) => ({
          type,
          options: opt.map((id) => ({ id })),
          correctOptionIds: c,
        })),
      )
  })

// Reference rule: property text plus the real rule's extra conditions
// (unique option ids, unique answers, every answer references an existing option id).
function reference(q: StructureInput): boolean {
  const optIds = q.options.map((o) => o.id)
  const nOpts = q.type === 'single' ? 4 : 5
  const nCorrect = q.type === 'single' ? 1 : 2
  return (
    q.options.length === nOpts &&
    q.correctOptionIds.length === nCorrect &&
    new Set(optIds).size === optIds.length &&
    new Set(q.correctOptionIds).size === q.correctOptionIds.length &&
    q.correctOptionIds.every((c) => optIds.includes(c))
  )
}

describe('Property 6: Validator struktur soal', () => {
  it('accepts iff structure rule holds (arbitrary questions)', () => {
    fc.assert(
      fc.property(fc.oneof(arbQuestion, arbValid), (q) => {
        expect(checkStructure(q).length === 0).toBe(reference(q))
      }),
      { numRuns: 300 },
    )
  })

  it('always accepts well-formed questions', () => {
    fc.assert(fc.property(arbValid, (q) => checkStructure(q).length === 0), { numRuns: 100 })
  })
})
