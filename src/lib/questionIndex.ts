import raw from '../data/questionIndex.json'
import type { DomainId } from '../types/question'

export type IndexType = 's' | 'm'
export type IndexDifficulty = 'e' | 'm' | 'h'

export interface IndexEntry {
  id: string
  taskStatement: string
  type: IndexType
  difficulty: IndexDifficulty
}

export const questionIndex: readonly IndexEntry[] = (raw.items as [string, string, IndexType, IndexDifficulty][]).map(
  ([id, taskStatement, type, difficulty]) => ({ id, taskStatement, type, difficulty }),
)

export const indexById: ReadonlyMap<string, IndexEntry> = new Map(questionIndex.map((e) => [e.id, e]))

export function taskStatementOf(qid: string): string | undefined {
  return indexById.get(qid)?.taskStatement
}

/** Domain derived from the id prefix; undefined when the id is not in the index. */
export function domainOf(qid: string): DomainId | undefined {
  if (!indexById.has(qid)) return undefined
  return Number(qid[1]) as DomainId
}

function countBy(key: (e: IndexEntry) => string): Record<string, number> {
  const out: Record<string, number> = {}
  for (const e of questionIndex) out[key(e)] = (out[key(e)] ?? 0) + 1
  return out
}

export const indexCounts = {
  total: questionIndex.length,
  byDomain: countBy((e) => e.id[1]),
  byTaskStatement: countBy((e) => e.taskStatement),
}
