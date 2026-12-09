import blueprint from '../data/blueprint.json'
import type { AppData, AnswerRecord } from '../types/progress'
import type { DomainId } from '../types/question'
import { indexById, indexCounts } from './questionIndex'

/** Minimum number of answer records before an area can be called weak (A9). */
export const MIN_ATTEMPTS = 5
/** An area with enough data is weak when its rounded accuracy is below this percentage (A9). */
export const WEAK_PCT = 70

export type AreaStatus = 'insufficient' | 'weak' | 'ok'

export interface AreaStat {
  /** Task statement id ('1.1') or domain id ('1'). */
  id: string
  domain: DomainId
  title: string
  /** Number of Answer_Records (every attempt counts). */
  attempts: number
  correct: number
  /** Distinct questions with at least one record. */
  uniqueAnswered: number
  totalQuestions: number
  /** round(correct / attempts * 100); null when attempts = 0. */
  pct: number | null
  status: AreaStatus
}

type AnswersData = Pick<AppData, 'answers'>

export function statusOf(attempts: number, pct: number | null): AreaStatus {
  if (attempts < MIN_ATTEMPTS || pct === null) return 'insufficient'
  return pct < WEAK_PCT ? 'weak' : 'ok'
}

function makeStat(
  id: string,
  domain: DomainId,
  title: string,
  attempts: number,
  correct: number,
  uniqueAnswered: number,
  totalQuestions: number,
): AreaStat {
  const pct = attempts > 0 ? Math.round((correct / attempts) * 100) : null
  return { id, domain, title, attempts, correct, uniqueAnswered, totalQuestions, pct, status: statusOf(attempts, pct) }
}

/**
 * Accuracy for each of the 19 blueprint task statements, in blueprint order,
 * including those with no answers. Every Answer_Record (practice or exam) of a
 * question in the Question_Index counts; ids outside the index are ignored.
 */
export function taskStatementStats(data: AnswersData): AreaStat[] {
  const acc = new Map<string, { attempts: number; correct: number; unique: number }>()
  for (const [qid, recs] of Object.entries(data.answers)) {
    const ts = indexById.get(qid)?.taskStatement
    if (ts === undefined || !recs || recs.length === 0) continue
    const a = acc.get(ts) ?? { attempts: 0, correct: 0, unique: 0 }
    a.attempts += recs.length
    for (const r of recs) if (r.correct) a.correct++
    a.unique++
    acc.set(ts, a)
  }
  const out: AreaStat[] = []
  for (const d of blueprint.domains) {
    for (const t of d.taskStatements) {
      const a = acc.get(t.id)
      out.push(
        makeStat(t.id, d.id as DomainId, t.title, a?.attempts ?? 0, a?.correct ?? 0, a?.unique ?? 0, indexCounts.byTaskStatement[t.id] ?? 0),
      )
    }
  }
  return out
}

/** Accuracy per domain (1..4): the aggregate of its task statements. */
export function domainStats(data: AnswersData): AreaStat[] {
  const tasks = taskStatementStats(data)
  return blueprint.domains.map((d) => {
    const own = tasks.filter((t) => t.domain === d.id)
    const sum = (f: (t: AreaStat) => number) => own.reduce((s, t) => s + f(t), 0)
    return makeStat(
      String(d.id),
      d.id as DomainId,
      d.name,
      sum((t) => t.attempts),
      sum((t) => t.correct),
      sum((t) => t.uniqueAnswered),
      sum((t) => t.totalQuestions),
    )
  })
}

const byIdAsc = (a: AreaStat, b: AreaStat) => a.id.localeCompare(b.id, 'en', { numeric: true })

/**
 * Display order: areas with enough data first by pct ascending (ties: more
 * attempts first, then id ascending), then insufficient areas (more attempts
 * first, then id ascending). Does not mutate the input.
 */
export function sortAreas(stats: readonly AreaStat[]): AreaStat[] {
  const enough = (s: AreaStat) => s.status !== 'insufficient'
  return [...stats].sort((a, b) => {
    const ea = enough(a)
    const eb = enough(b)
    if (ea !== eb) return ea ? -1 : 1
    if (ea && a.pct !== b.pct) return (a.pct as number) - (b.pct as number)
    return b.attempts - a.attempts || byIdAsc(a, b)
  })
}

/** The area with enough data and the lowest pct (ties as in `sortAreas`), or undefined. */
export function weakest(stats: readonly AreaStat[]): AreaStat | undefined {
  const first = sortAreas(stats)[0]
  return first && first.status !== 'insufficient' ? first : undefined
}

/** Latest record by ts; on equal ts the later array entry wins. */
function latest(recs: readonly AnswerRecord[]): AnswerRecord | undefined {
  let best: AnswerRecord | undefined
  for (const r of recs) if (!best || r.ts >= best.ts) best = r
  return best
}

function shuffle<T>(items: T[], rng: () => number): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(rng() * (i + 1)))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/**
 * Picks up to `n` question ids for a practice session on one task statement.
 * `questions` are that task statement's questions (duplicates and ids outside
 * the Question_Index are dropped). Order: (1) latest answer wrong, shuffled;
 * (2) never answered, shuffled; (3) the rest by latest answer ts ascending
 * (ties: id ascending). Only the shuffles use `rng`.
 */
export function pickPracticeSet(
  questions: readonly { id: string }[],
  data: AnswersData,
  n: number,
  rng: () => number = Math.random,
): string[] {
  const limit = Math.max(0, Math.floor(n))
  const seen = new Set<string>()
  const wrong: string[] = []
  const unseen: string[] = []
  const rest: { id: string; ts: number }[] = []
  for (const { id } of questions) {
    if (seen.has(id) || !indexById.has(id)) continue
    seen.add(id)
    const last = latest(data.answers[id] ?? [])
    if (!last) unseen.push(id)
    else if (!last.correct) wrong.push(id)
    else rest.push({ id, ts: last.ts })
  }
  rest.sort((a, b) => a.ts - b.ts || a.id.localeCompare(b.id))
  return [...shuffle(wrong, rng), ...shuffle(unseen, rng), ...rest.map((r) => r.id)].slice(0, limit)
}
