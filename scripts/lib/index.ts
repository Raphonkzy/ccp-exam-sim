import type { Question } from '../../src/types/question'

export type IndexTuple = [id: string, taskStatement: string, type: 's' | 'm', difficulty: 'e' | 'm' | 'h']

export interface QuestionIndexFile {
  version: 1
  total: number
  items: IndexTuple[]
}

type IndexSource = Pick<Question, 'id' | 'taskStatement' | 'type' | 'difficulty'>

const TYPE: Record<string, 's' | 'm'> = { single: 's', multiple: 'm' }
const DIFFICULTY: Record<string, 'e' | 'm' | 'h'> = { easy: 'e', medium: 'm', hard: 'h' }

/** Projects the question bank onto the lightweight Question_Index (order preserved). */
export function buildIndex(bank: readonly IndexSource[]): QuestionIndexFile {
  const items = bank.map((q): IndexTuple => [q.id, q.taskStatement, TYPE[q.type], DIFFICULTY[q.difficulty]])
  return { version: 1, total: items.length, items }
}

export function serializeIndex(index: QuestionIndexFile): string {
  return JSON.stringify(index) + '\n'
}

/** Loads the bank in domain order d1..d4. */
export function loadBank(root: string, read: (p: string) => unknown): Question[] {
  const bank: Question[] = []
  for (const d of [1, 2, 3, 4]) bank.push(...(read(`${root}/src/data/questions/d${d}.json`) as Question[]))
  return bank
}
