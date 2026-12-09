// npm run validate [-- --partial]
// --partial: skip distribution / answer-position checks (used while the bank is incomplete).
import { readdirSync, existsSync } from 'node:fs'
import { ROOT, blueprint, readJson } from './lib/common'
import { questionSchema, translationEntrySchema, type Question, type TranslationEntry } from '../src/types/question'
import { checkTranslationFile } from './lib/translation'
import { checkStructure } from './lib/structure'
import { comparisonCardSchema, comparisonCardTextSchema, type ComparisonCard } from '../src/types/comparison'
import { checkComparisonCard, checkDuplicateCardIds, checkOverlay, checkRequiredCards } from './lib/comparison'
import { buildIndex } from './lib/index'
import { similarity, normalize } from '../src/lib/similarity'
import { en } from '../src/i18n/en'

const partial = process.argv.includes('--partial')
const SIM_THRESHOLD = 0.8
const DIST_TOLERANCE = 5 // percentage points
const MAX_LETTER_SHARE = 35

const errors: string[] = []
const warnings: string[] = []
const err = (m: string) => errors.push(m)

const bp = blueprint()
const tsByDomain = new Map(bp.domains.map((d) => [d.id, new Set(d.taskStatements.map((t) => t.id))]))

const questions: Question[] = []
const seenIds = new Set<string>()
const qDir = `${ROOT}/src/data/questions`
const qFiles = existsSync(qDir) ? readdirSync(qDir).filter((f) => /^d[1-4]\.json$/.test(f)) : []

for (const file of qFiles) {
  const domainFromFile = Number(file[1])
  let raw: unknown
  try {
    raw = readJson<unknown>(`${qDir}/${file}`)
  } catch (e) {
    err(`[${file}] invalid JSON: ${(e as Error).message}`)
    continue
  }
  if (!Array.isArray(raw)) {
    err(`[${file}] must contain a JSON array`)
    continue
  }
  raw.forEach((item, idx) => {
    const label = `[${file}#${idx}${(item as { id?: string })?.id ? ' ' + (item as { id: string }).id : ''}]`
    const parsed = questionSchema.safeParse(item)
    if (!parsed.success) {
      for (const issue of parsed.error.issues) err(`${label} schema: ${issue.path.join('.')} - ${issue.message}`)
      return
    }
    const q = parsed.data
    if (seenIds.has(q.id)) err(`${label} duplicate id`)
    seenIds.add(q.id)
    if (q.domain !== domainFromFile) err(`${label} domain ${q.domain} does not match file ${file}`)
    if (!q.id.startsWith(`d${q.domain}-`)) err(`${label} id prefix does not match domain ${q.domain}`)
    if (!tsByDomain.get(q.domain)?.has(q.taskStatement))
      err(`${label} taskStatement ${q.taskStatement} is not in domain ${q.domain} of the exam guide`)

    const optIds = q.options.map((o) => o.id)
    for (const m of checkStructure(q)) err(`${label} ${m}`)
    for (const o of optIds) if (!q.optionExplanations[o]) err(`${label} missing optionExplanations for "${o}"`)
    for (const k of Object.keys(q.optionExplanations)) if (!optIds.includes(k)) err(`${label} optionExplanations has unknown key "${k}"`)

    let host = ''
    try { host = new URL(q.sourceUrl).hostname } catch { /* schema already reports */ }
    const awsHost = host === 'aws.amazon.com' || host.endsWith('.aws.amazon.com') || host === 'awsstatic.com' || host.endsWith('.awsstatic.com')
    if (!awsHost) err(`${label} sourceUrl is not an official AWS URL: ${q.sourceUrl}`)

    const lower = q.options.map((o) => o.text.toLowerCase())
    if (lower.some((t) => /all of the above|none of the above/.test(t))) err(`${label} uses "all/none of the above"`)
    questions.push(q)
  })
}

// near-duplicates
const norm = questions.map((q) => normalize(q.question))
for (let i = 0; i < questions.length; i++) {
  for (let j = i + 1; j < questions.length; j++) {
    if (norm[i] === norm[j]) {
      err(`duplicate question text: ${questions[i].id} and ${questions[j].id}`)
      continue
    }
    const s = similarity(questions[i].question, questions[j].question)
    if (s >= SIM_THRESHOLD) err(`near-duplicate (${s.toFixed(2)}): ${questions[i].id} and ${questions[j].id}`)
  }
}

// target splits must each sum to 1.00
const SPLIT_EPSILON = 0.001
for (const name of ['typeSplit', 'difficultySplit'] as const) {
  const sum = Object.values(bp.targets[name]).reduce((a, b) => a + b, 0)
  if (Math.abs(sum - 1) > SPLIT_EPSILON) err(`blueprint: targets.${name} sums to ${sum.toFixed(4)}, expected 1.00`)
}

// distributions
const total = questions.length
const pct = (n: number) => (total ? (n / total) * 100 : 0)
if (!partial) {
  if (total !== bp.targets.totalQuestions) err(`total questions ${total} != target ${bp.targets.totalQuestions}`)
  const check = (name: string, actual: number, target: number) => {
    const dev = Math.abs(pct(actual) - target * 100)
    if (dev > DIST_TOLERANCE) err(`distribution: ${name} is ${pct(actual).toFixed(1)}% (target ${(target * 100).toFixed(1)}%, tolerance +/-${DIST_TOLERANCE})`)
  }
  for (const d of bp.domains)
    check(`domain ${d.id}`, questions.filter((q) => q.domain === d.id).length, bp.targets.perDomain[String(d.id)] / bp.targets.totalQuestions)
  for (const t of ['single', 'multiple'] as const)
    check(`type ${t}`, questions.filter((q) => q.type === t).length, bp.targets.typeSplit[t])
  for (const df of ['easy', 'medium', 'hard'] as const)
    check(`difficulty ${df}`, questions.filter((q) => q.difficulty === df).length, bp.targets.difficultySplit[df])
  for (const d of bp.domains)
    for (const ts of d.taskStatements)
      if (!questions.some((q) => q.taskStatement === ts.id)) err(`task statement ${ts.id} has no questions`)

  const letters: Record<string, number> = {}
  let totalCorrect = 0
  for (const q of questions) for (const c of q.correctOptionIds) { letters[c] = (letters[c] ?? 0) + 1; totalCorrect++ }
  for (const [l, n] of Object.entries(letters)) {
    const share = (n / totalCorrect) * 100
    if (share > MAX_LETTER_SHARE) err(`correct-answer position skew: "${l}" is ${share.toFixed(1)}% (max ${MAX_LETTER_SHARE}%)`)
  }
}

// Question_Index must equal the projection of the current bank (bank order d1..d4)
{
  const indexPath = `${ROOT}/src/data/questionIndex.json`
  const expected = JSON.stringify(buildIndex([...questions].sort((a, b) => a.domain - b.domain)))
  let actual = ''
  try {
    actual = JSON.stringify(readJson<unknown>(indexPath))
  } catch (e) {
    err(`questionIndex.json missing or invalid (${(e as Error).message}); run: npm run gen:index`)
  }
  if (actual && actual !== expected) err('questionIndex.json is stale: it differs from the question bank projection; run: npm run gen:index')
}

const enKeys = new Set(Object.keys(en))
for (const [k, v] of Object.entries(en)) if (!String(v).trim()) err(`i18n: en value for "${k}" is empty`)

// Indonesian translations (src/data/translations/id)
const trDir = `${ROOT}/src/data/translations/id`
const trCounts: Record<number, number> = {}
{
  const readTr = <T>(name: string, check: (raw: unknown) => T | null): T | null => {
    try {
      const raw = readJson<unknown>(`${trDir}/${name}`)
      const v = check(raw)
      if (v === null) err(`[translations/id/${name}] unexpected shape`)
      return v
    } catch (e) {
      err(`[translations/id/${name}] missing or invalid JSON: ${(e as Error).message}`)
      return null
    }
  }
  const glossary = readTr<string[]>('glossary.json', (r) =>
    Array.isArray(r) && r.every((t) => typeof t === 'string' && t.trim() !== '') ? (r as string[]) : null)
  const complete = readTr<number[]>('complete.json', (r) => {
    const d = (r as { domains?: unknown } | null)?.domains
    return Array.isArray(d) && d.every((n) => Number.isInteger(n) && n >= 1 && n <= 4) ? (d as number[]) : null
  })
  if (glossary && glossary.length !== new Set(glossary).size) err('[translations/id/glossary.json] contains duplicate terms')

  for (const d of [1, 2, 3, 4]) {
    const file = `d${d}.json`
    const label = `translations/id/${file}`
    const raw = readTr<Record<string, unknown>>(file, (r) =>
      r && typeof r === 'object' && !Array.isArray(r) ? (r as Record<string, unknown>) : null)
    if (!raw) continue
    trCounts[d] = Object.keys(raw).length
    const entries: Record<string, TranslationEntry> = {}
    for (const [id, item] of Object.entries(raw)) {
      if (!id.startsWith(`d${d}-`)) {
        err(`[${label}] ${id}: key domain does not match file ${file}`)
        continue
      }
      const parsed = translationEntrySchema.safeParse(item)
      if (!parsed.success) {
        for (const issue of parsed.error.issues) err(`[${label}] ${id}: schema: ${issue.path.join('.')} - ${issue.message}`)
        continue
      }
      entries[id] = parsed.data
    }
    if (!glossary || !complete) continue
    const bank = questions.filter((q) => q.domain === d)
    for (const m of checkTranslationFile(entries, bank, complete.includes(d), glossary)) err(`[${label}] ${m}`)
  }
}
// Comparison cards (src/data/comparisons)
const cmpFiles = ['monitoring-security.json', 'integration-storage-db.json', 'cost-support.json']
const cmpCards: ComparisonCard[] = []
{
  const qIds = new Set(questions.map((q) => q.id))
  let populated = 0
  for (const file of cmpFiles) {
    const label = `comparisons/${file}`
    let raw: unknown
    try {
      raw = readJson<unknown>(`${ROOT}/src/data/comparisons/${file}`)
    } catch (e) {
      err(`[${label}] missing or invalid JSON: ${(e as Error).message}`)
      continue
    }
    if (!Array.isArray(raw)) {
      err(`[${label}] must contain a JSON array`)
      continue
    }
    if (raw.length > 0) populated++
    raw.forEach((item, idx) => {
      const id = (item as { id?: string })?.id
      const tag = `[${label}#${idx}${id ? ' ' + id : ''}]`
      const parsed = comparisonCardSchema.safeParse(item)
      if (!parsed.success) {
        for (const issue of parsed.error.issues) err(`${tag} schema: ${issue.path.join('.')} - ${issue.message}`)
        return
      }
      for (const m of checkComparisonCard(parsed.data, qIds)) err(`[${label}] ${m}`)
      cmpCards.push(parsed.data)
    })
  }
  for (const m of checkDuplicateCardIds(cmpCards)) err(`[comparisons] ${m}`)
  if (populated === cmpFiles.length) for (const m of checkRequiredCards(cmpCards)) err(`[comparisons] ${m}`)

  // Indonesian overlay (src/data/comparisons/id/<same file>): every English card needs one.
  const byId = new Map(cmpCards.map((c) => [c.id, c]))
  const seen = new Set<string>()
  for (const file of cmpFiles) {
    const label = `comparisons/id/${file}`
    let raw: unknown
    try {
      raw = readJson<unknown>(`${ROOT}/src/data/comparisons/id/${file}`)
    } catch (e) {
      err(`[${label}] missing or invalid JSON: ${(e as Error).message}`)
      continue
    }
    if (!Array.isArray(raw)) {
      err(`[${label}] must contain a JSON array`)
      continue
    }
    raw.forEach((item, idx) => {
      const parsed = comparisonCardTextSchema.safeParse(item)
      if (!parsed.success) {
        for (const issue of parsed.error.issues) err(`[${label}#${idx}] schema: ${issue.path.join('.')} - ${issue.message}`)
        return
      }
      const base = byId.get(parsed.data.id)
      if (!base) return err(`[${label}] ${parsed.data.id}: no English card with this id`)
      seen.add(parsed.data.id)
      for (const m of checkOverlay(base, parsed.data)) err(`[${label}] ${m}`)
    })
  }
  for (const c of cmpCards) if (!seen.has(c.id)) err(`[comparisons/id] ${c.id}: Indonesian version is missing`)
}

const trSummary = [1, 2, 3, 4].map((d) => `d${d}=${trCounts[d] ?? 0}`).join(' ')

for (const w of warnings) console.warn(`WARN  ${w}`)
if (errors.length) {
  for (const e of errors) console.error(`ERROR ${e}`)
  console.error(`\nValidation FAILED: ${errors.length} error(s).`)
  process.exit(1)
}
console.log(`Validation passed${partial ? ' (partial mode: distribution checks skipped)' : ''}: ${total} questions, ${enKeys.size} i18n keys, translations: ${trSummary}, comparison cards: ${cmpCards.length}.`)

