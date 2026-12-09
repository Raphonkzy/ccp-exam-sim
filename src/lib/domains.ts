import { indexCounts } from './questionIndex'

export type DomainId = 1 | 2 | 3 | 4

/** Weights come from the CLF-C02 exam guide (scored content share per domain). */
export const DOMAINS: { id: DomainId; weight: number }[] = [
  { id: 1, weight: 24 },
  { id: 2, weight: 30 },
  { id: 3, weight: 34 },
  { id: 4, weight: 12 },
]

export function domainQuestionCount(d: number): number {
  return indexCounts.byDomain[String(d)] ?? 0
}

export function domainTaskCount(d: number): number {
  return Object.keys(indexCounts.byTaskStatement).filter((ts) => ts.startsWith(`${d}.`)).length
}

export function domainOfTask(taskStatement: string): number {
  return Number(taskStatement.split('.')[0])
}
