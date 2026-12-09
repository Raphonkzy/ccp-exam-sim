import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Question, TranslationEntry } from '../../src/types/question'

export const ROOT = resolve(import.meta.dirname, '..', '..')
export const WORK_DIR = resolve(ROOT, 'scripts', 'out', 'translate')
export const TRANSLATIONS_DIR = resolve(ROOT, 'src', 'data', 'translations', 'id')

export interface Batch {
  name: string
  domain: 1 | 2 | 3 | 4
  from: number
  to: number
}

/** Batch plan from the design (T1-T20). Ranges are inclusive and numeric (the 4-digit id suffix). */
const PLAN: [string, 1 | 2 | 3 | 4, number, number][] = [
  ['T1', 1, 1, 55], ['T2', 1, 56, 110], ['T3', 1, 111, 166],
  ['T4', 2, 1, 56], ['T5', 2, 57, 112], ['T6', 2, 113, 168], ['T7', 2, 169, 224], ['T8', 2, 225, 280], ['T9', 2, 281, 334],
  ['T10', 3, 1, 58], ['T11', 3, 59, 116], ['T12', 3, 117, 174], ['T13', 3, 175, 232], ['T14', 3, 233, 290],
  ['T15', 3, 291, 348], ['T16', 3, 349, 404],
  ['T17', 4, 1, 60], ['T18', 4, 61, 120], ['T19', 4, 121, 180], ['T20', 4, 181, 238],
]
export const BATCHES: Batch[] = PLAN.map(([name, domain, from, to]) => ({ name, domain, from, to }))

export const idOf = (domain: number, n: number) => `d${domain}-${String(n).padStart(4, '0')}`

function parseNum(s: string): number {
  const m = /^(?:d[1-4]-)?(\d{1,4})$/.exec(s)
  if (!m) throw new Error(`Invalid id or number: ${s}`)
  return Number(m[1])
}

/** Resolves "T1" or "<domain> <from> <to>" (domain as 1 or d1, bounds as 55 or d1-0055). */
export function resolveBatch(args: string[]): Batch {
  if (args.length === 1) {
    const b = BATCHES.find((x) => x.name.toLowerCase() === args[0].toLowerCase())
    if (!b) throw new Error(`Unknown batch ${args[0]} (expected T1..T${BATCHES.length})`)
    return b
  }
  if (args.length === 3) {
    const dm = /^d?([1-4])$/.exec(args[0])
    if (!dm) throw new Error(`Invalid domain: ${args[0]}`)
    const domain = Number(dm[1]) as 1 | 2 | 3 | 4
    const from = parseNum(args[1])
    const to = parseNum(args[2])
    if (from > to) throw new Error(`Range start ${from} is after end ${to}`)
    return { name: `d${domain}-${String(from).padStart(4, '0')}-${String(to).padStart(4, '0')}`, domain, from, to }
  }
  throw new Error('Expected a batch name (T1) or <domain> <from> <to>')
}

export function readJson<T>(path: string, fallback?: T): T {
  if (!existsSync(path)) {
    if (fallback !== undefined) return fallback
    throw new Error(`File not found: ${path}`)
  }
  return JSON.parse(readFileSync(path, 'utf8')) as T
}

export const loadBank = (domain: number) => readJson<Question[]>(resolve(ROOT, 'src', 'data', 'questions', `d${domain}.json`))
export const loadGlossary = () => readJson<string[]>(resolve(TRANSLATIONS_DIR, 'glossary.json'), [])
export const translationPath = (domain: number) => resolve(TRANSLATIONS_DIR, `d${domain}.json`)
export const loadTranslations = (domain: number) =>
  readJson<Record<string, TranslationEntry>>(translationPath(domain), {})

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Glossary terms that occur as whole words (case-sensitive) in the given texts. */
export function glossaryHits(texts: string[], glossary: readonly string[]): string[] {
  const joined = texts.join('\n')
  return glossary.filter((t) => new RegExp(`(?<![A-Za-z0-9])${escapeRe(t)}(?![A-Za-z0-9])`).test(joined))
}

export function sortKeys<T>(obj: Record<string, T>): Record<string, T> {
  return Object.fromEntries(Object.keys(obj).sort().map((k) => [k, obj[k]]))
}
