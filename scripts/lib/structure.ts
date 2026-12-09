export interface StructureInput {
  type: 'single' | 'multiple'
  options: { id: string }[]
  correctOptionIds: string[]
}

/** Returns structure error messages (without label prefix); empty when valid. */
export function checkStructure(q: StructureInput): string[] {
  const errs: string[] = []
  const optIds = q.options.map((o) => o.id)
  if (new Set(optIds).size !== optIds.length) errs.push('duplicate option ids')
  const expectedOpts = q.type === 'single' ? 4 : 5
  if (q.options.length !== expectedOpts) errs.push(`${q.type} needs ${expectedOpts} options, has ${q.options.length}`)
  const expectedCorrect = q.type === 'single' ? 1 : 2
  if (q.correctOptionIds.length !== expectedCorrect)
    errs.push(`${q.type} needs exactly ${expectedCorrect} correct option(s), has ${q.correctOptionIds.length}`)
  if (new Set(q.correctOptionIds).size !== q.correctOptionIds.length) errs.push('duplicate correctOptionIds')
  for (const c of q.correctOptionIds) if (!optIds.includes(c)) errs.push(`correctOptionId "${c}" not in options`)
  return errs
}
