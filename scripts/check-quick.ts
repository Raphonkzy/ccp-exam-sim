// npm run check:quick -- [--ids d1-0023,d1-0039] [--domain 1] [--ts 1.3] [--changed] [--all]
// Fast, per-question verdict equal to scripts/validate.ts for the questions it checks:
//   same schema / structure / explanation / host / "all of the above" rules, and the same
//   similarity() function + 0.80 threshold, compared against the WHOLE bank.
// Selection (union): --ids, --domain, --ts; --changed (default when nothing else given) = questions whose
// content differs from scripts/out/quick-cache.json; --all = every question.
// Distribution / letter-share / i18n checks are bank-wide and stay in validate.ts.
// The cache stores a content hash and the precomputed tokens/bigrams of each question text; it is
// refreshed only for questions that pass, so a failing question stays "changed" until fixed.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { ROOT, blueprint } from './lib/common'
import { questionSchema, type Question } from '../src/types/question'
import { checkStructure } from './lib/structure'
import { features, similarityOfFeatures, normalize, type Features } from '../src/lib/similarity'

const SIM_THRESHOLD = 0.8 // keep in sync with validate.ts
const args = process.argv.slice(2)
const opt = (name: string) => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}
const idsArg = opt('--ids')?.split(',').map((s) => s.trim()).filter(Boolean)
const domainArg = opt('--domain')
const tsArg = opt('--ts')
const all = args.includes('--all')

const bp = blueprint()
const tsByDomain = new Map(bp.domains.map((d) => [d.id, new Set(d.taskStatements.map((t) => t.id))]))
const errors: string[] = []

interface Entry { q: Question; label: string; raw: unknown; hash: string; f?: Features }
const entries: Entry[] = []
const seenIds = new Map<string, number>()
for (const d of [1, 2, 3, 4]) {
  const file = `d${d}.json`
  const raw = JSON.parse(readFileSync(`${ROOT}/src/data/questions/${file}`, 'utf8')) as unknown[]
  raw.forEach((item, idx) => {
    const id = (item as { id?: string })?.id
    const label = `[${file}#${idx}${id ? ' ' + id : ''}]`
    const parsed = questionSchema.safeParse(item)
    const hash = createHash('sha1').update(JSON.stringify(item)).digest('hex')
    if (!parsed.success) {
      entries.push({ q: { id } as Question, label, raw: item, hash })
      return
    }
    entries.push({ q: parsed.data, label, raw: item, hash })
  })
}

// ---- cache
const cachePath = `${ROOT}/scripts/out/quick-cache.json`
type CacheRow = { hash: string; textHash: string; tokens: string[]; bigrams: [string, number][] }
const cache: Record<string, CacheRow> = existsSync(cachePath) ? JSON.parse(readFileSync(cachePath, 'utf8')) : {}
const textHash = (t: string) => createHash('sha1').update(t).digest('hex')
for (const e of entries) {
  if (!e.q.question) continue
  const th = textHash(e.q.question)
  const c = cache[e.q.id]
  if (c && c.textHash === th) {
    const bg = new Map(c.bigrams)
    let bigramTotal = 0
    for (const v of bg.values()) bigramTotal += v
    e.f = { tokens: new Set(c.tokens), bigrams: bg, bigramTotal }
  } else {
    e.f = features(e.q.question)
  }
}

// ---- selection
const selected = new Set<number>()
const noFilter = !idsArg && !domainArg && !tsArg && !all
entries.forEach((e, i) => {
  const c = cache[e.q.id]
  if (
    all ||
    (idsArg && idsArg.includes(e.q.id)) ||
    (domainArg && e.q.domain === Number(domainArg)) ||
    (tsArg && e.q.taskStatement === tsArg) ||
    ((noFilter || args.includes('--changed')) && (!c || c.hash !== e.hash))
  )
    selected.add(i)
})
if (idsArg) for (const id of idsArg) if (!entries.some((e) => e.q.id === id)) errors.push(`--ids: unknown id ${id}`)

// ---- per-question checks (mirrors validate.ts)
const err = (e: Entry, m: string) => errors.push(`${e.label} ${m}`)
const parseFailed = new Set<number>()
entries.forEach((e, i) => { if (e.q.id) seenIds.set(e.q.id, (seenIds.get(e.q.id) ?? 0) + 1); void i })
const firstSeen = new Set<string>()
entries.forEach((e, i) => {
  const first = !firstSeen.has(e.q.id)
  if (e.q.id) firstSeen.add(e.q.id)
  if (!selected.has(i)) return
  const parsed = questionSchema.safeParse(e.raw)
  if (!parsed.success) {
    parseFailed.add(i)
    for (const issue of parsed.error.issues) errors.push(`${e.label} schema: ${issue.path.join('.')} - ${issue.message}`)
    return
  }
  const q = e.q
  if (!first) err(e, 'duplicate id')
  const fileDomain = Number(e.label.match(/d(\d)\.json/)![1])
  if (q.domain !== fileDomain) err(e, `domain ${q.domain} does not match file d${fileDomain}.json`)
  if (!q.id.startsWith(`d${q.domain}-`)) err(e, `id prefix does not match domain ${q.domain}`)
  if (!tsByDomain.get(q.domain)?.has(q.taskStatement))
    err(e, `taskStatement ${q.taskStatement} is not in domain ${q.domain} of the exam guide`)
  const optIds = q.options.map((o) => o.id)
  for (const m of checkStructure(q)) err(e, m)
  for (const o of optIds) if (!q.optionExplanations[o]) err(e, `missing optionExplanations for "${o}"`)
  for (const k of Object.keys(q.optionExplanations)) if (!optIds.includes(k)) err(e, `optionExplanations has unknown key "${k}"`)
  let host = ''
  try { host = new URL(q.sourceUrl).hostname } catch { /* schema already reports */ }
  const awsHost = host === 'aws.amazon.com' || host.endsWith('.aws.amazon.com') || host === 'awsstatic.com' || host.endsWith('.awsstatic.com')
  if (!awsHost) err(e, `sourceUrl is not an official AWS URL: ${q.sourceUrl}`)
  if (q.options.map((o) => o.text.toLowerCase()).some((t) => /all of the above|none of the above/.test(t)))
    err(e, 'uses "all/none of the above"')
})

// ---- similarity: each selected question vs the whole bank (pairs reported once, i<j order like validate)
const valid = entries.map((e, i) => ({ e, i })).filter(({ e, i }) => e.f && !parseFailed.has(i) && questionSchema.safeParse(e.raw).success)
const norm = new Map(valid.map(({ e, i }) => [i, normalize(e.q.question)]))
const t0 = Date.now()
for (const { e: a, i } of valid) {
  if (!selected.has(i)) continue
  for (const { e: b, i: j } of valid) {
    if (i === j) continue
    if (selected.has(j) && j < i) continue // both selected: report once
    const [lo, hi] = i < j ? [a, b] : [b, a]
    if (norm.get(i) === norm.get(j)) { errors.push(`duplicate question text: ${lo.q.id} and ${hi.q.id}`); continue }
    const s = similarityOfFeatures(a.f!, b.f!)
    if (s >= SIM_THRESHOLD) errors.push(`near-duplicate (${s.toFixed(2)}): ${lo.q.id} and ${hi.q.id}`)
  }
}

// ---- refresh cache for passing questions
const badIds = new Set<string>()
for (const m of errors) for (const id of m.match(/d[1-4]-\d{4}/g) ?? []) badIds.add(id)
mkdirSync(`${ROOT}/scripts/out`, { recursive: true })
for (const { e, i } of valid) {
  const id = e.q.id
  if (selected.has(i) && badIds.has(id)) continue
  if (!selected.has(i) && cache[id]?.hash !== e.hash) continue // never verified; keep as "changed"
  cache[id] = { hash: e.hash, textHash: textHash(e.q.question), tokens: [...e.f!.tokens], bigrams: [...e.f!.bigrams] }
}
writeFileSync(cachePath, JSON.stringify(cache))

const label = `${selected.size} selected of ${entries.length} (${Date.now() - t0}ms compare)`
if (errors.length) {
  for (const m of errors) console.error(`ERROR ${m}`)
  console.error(`\nQuick check FAILED: ${errors.length} error(s); ${label}.`)
  process.exit(1)
}
console.log(`Quick check passed: ${label}.`)
