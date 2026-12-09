/**
 * Validate and merge a filled translation work file, or report status.
 *   npm run translate:merge -- T1                 (reads scripts/out/translate/T1.json; a path also works)
 *   npm run translate:merge -- T1 --check         (validate only, write nothing)
 *   npm run translate:merge -- --status           (stale entries + coverage per domain and batch)
 *
 * Work file entries need explanation, optionExplanations, keyConcept (translatedFromVersion is stamped here).
 * Entries still left empty are reported as errors. The whole file is rejected if any entry fails;
 * nothing is written then. Entries of the domain file that are not in the work file stay untouched.
 */
import { existsSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { checkTranslationEntry, sourceHash } from './lib/translation'
import {
  BATCHES,
  WORK_DIR,
  idOf,
  loadBank,
  loadGlossary,
  loadTranslations,
  readJson,
  sortKeys,
  translationPath,
} from './lib/translateBatch'
import type { TranslationEntry } from '../src/types/question'

const args = process.argv.slice(2)
const glossary = loadGlossary()

function status(): number {
  let stale = 0
  console.log('Coverage per domain:')
  for (const d of [1, 2, 3, 4]) {
    const bank = loadBank(d)
    const tr = loadTranslations(d)
    const byId = new Map(bank.map((q) => [q.id, q]))
    const done = bank.filter((q) => q.id in tr).length
    const unknown = Object.keys(tr).filter((id) => !byId.has(id))
    const staleIds = bank.filter((q) => tr[q.id] && tr[q.id].translatedFromVersion !== sourceHash(q)).map((q) => q.id)
    stale += staleIds.length
    console.log(`  d${d}: ${done}/${bank.length} (${((100 * done) / bank.length).toFixed(1)}%)`)
    for (const b of BATCHES.filter((x) => x.domain === d)) {
      const ids = bank.filter((q) => q.id >= idOf(d, b.from) && q.id <= idOf(d, b.to)).map((q) => q.id)
      console.log(`    ${b.name.padEnd(3)} ${ids.filter((id) => id in tr).length}/${ids.length}`)
    }
    if (staleIds.length) console.log(`  d${d} stale (hash mismatch): ${staleIds.join(', ')}`)
    if (unknown.length) console.log(`  d${d} unknown ids: ${unknown.join(', ')}`)
  }
  console.log(stale ? `${stale} stale entries` : 'No stale entries')
  return 0
}

function merge(target: string, checkOnly: boolean): number {
  const path = /[\\/]|\.json$/.test(target) ? resolve(target) : resolve(WORK_DIR, `${target}.json`)
  if (!existsSync(path)) {
    console.error(`Work file not found: ${path}`)
    return 1
  }
  const work = readJson<Record<string, Partial<TranslationEntry>>>(path)
  const ids = Object.keys(work)
  if (ids.length === 0) {
    console.error('Work file is empty')
    return 1
  }
  const domains = new Set(ids.map((id) => /^d([1-4])-\d{4}$/.exec(id)?.[1] ?? `?${id}`))
  if (domains.size !== 1 || [...domains][0].startsWith('?')) {
    console.error(`Work file must contain ids of exactly one domain (found: ${[...domains].join(', ')})`)
    return 1
  }
  const domain = Number([...domains][0])
  const byId = new Map(loadBank(domain).map((q) => [q.id, q]))

  const errors: string[] = []
  const stamped: Record<string, TranslationEntry> = {}
  for (const id of ids) {
    const q = byId.get(id)
    if (!q) {
      errors.push(`${id}: unknown question id`)
      continue
    }
    const w = work[id]
    const entry: TranslationEntry = {
      explanation: w.explanation ?? '',
      optionExplanations: sortKeys(w.optionExplanations ?? {}),
      keyConcept: w.keyConcept ?? '',
      translatedFromVersion: sourceHash(q),
    }
    if (w.question !== undefined) entry.question = w.question
    if (w.options !== undefined) entry.options = w.options
    errors.push(...checkTranslationEntry(q, entry, glossary))
    stamped[id] = entry
  }

  if (errors.length) {
    const failing = new Set(errors.map((e) => e.split(':')[0]))
    console.error(`Rejected: ${failing.size} of ${ids.length} entries invalid, nothing written`)
    const perId = new Map<string, string[]>()
    for (const e of errors) {
      const id = e.split(':')[0]
      perId.set(id, [...(perId.get(id) ?? []), e.slice(id.length + 1).trim()])
    }
    for (const [id, list] of perId) {
      console.error(`  ${id}`)
      for (const m of list) console.error(`    - ${m}`)
    }
    return 1
  }
  if (checkOnly) {
    console.log(`OK: ${ids.length} entries valid (not written)`)
    return 0
  }

  const existing = loadTranslations(domain)
  const merged = sortKeys({ ...existing, ...stamped })
  writeFileSync(translationPath(domain), JSON.stringify(merged, null, 2) + '\n')
  console.log(`Merged ${ids.length} entries into ${translationPath(domain)} (${Object.keys(merged).length} total)`)
  return 0
}

const positional = args.filter((a) => !a.startsWith('--'))
if (args.includes('--status')) process.exit(status())
if (positional.length !== 1) {
  console.error('Usage: translate:merge -- <batch|file> [--check]   or   translate:merge -- --status')
  process.exit(1)
}
process.exit(merge(positional[0], args.includes('--check')))
