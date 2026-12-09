// npm run audit:explanations
// Read-only audit of the question bank. Writes scripts/out/explanation-audit.json and prints a summary.
// Heuristic: flags are triage signals for manual review, not verdicts.
import { readdirSync, writeFileSync, mkdirSync } from 'node:fs'
import { ROOT, blueprint, readJson } from './lib/common'
import type { Question } from '../src/types/question'

type Flag = { code: string; severity: number; detail: string }
interface Row {
  id: string
  domain: number
  createdBatch: string
  score: number
  tier: 'rewrite' | 'light' | 'none'
  flags: Flag[]
}

const qDir = `${ROOT}/src/data/questions`
const questions: Question[] = readdirSync(qDir)
  .filter((f) => /^d[1-4]\.json$/.test(f))
  .sort()
  .flatMap((f) => readJson<Question[]>(`${qDir}/${f}`))

const strip = (s: string) => s.replace(/[.\s]+$/, '').trim()
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9+ ]/g, ' ').replace(/\s+/g, ' ').trim()
const tokens = (s: string) => norm(s).split(' ').filter((w) => w.length > 3)

// ---- stale / retired names (stem, options, explanations) ----
const STALE: { code: string; re: RegExp; sev: number }[] = [
  { code: 'stale:SimpleMonthlyCalculator', re: /Simple Monthly Calculator/i, sev: 6 },
  { code: 'stale:TCOCalculator', re: /\bTCO Calculator/i, sev: 6 },
  { code: 'stale:PersonalHealthDashboard', re: /Personal Health Dashboard/i, sev: 6 },
  { code: 'stale:AWSSSO', re: /AWS Single Sign-On|AWS SSO\b/i, sev: 6 },
  { code: 'stale:ElasticsearchService', re: /Amazon Elasticsearch Service/i, sev: 6 },
  { code: 'legacy-plan:DeveloperSupport', re: /\bDeveloper Support\b/, sev: 3 },
  { code: 'legacy-plan:BusinessSupport', re: /\bBusiness Support(?!\+)/, sev: 3 },
  { code: 'legacy-plan:EnterpriseOnRamp', re: /Enterprise On-Ramp/i, sev: 3 },
  { code: 'pentest-approval', re: /penetration[- ]test\w*[^.]{0,120}(approval|authoriz|permission|request)|(approval|authoriz|permission|request)[^.]{0,120}penetration[- ]test/i, sev: 6 },
]
// CodeCommit is not listed: it returned to general availability on 24 Nov 2025 (aws.amazon.com/blogs/devops/aws-codecommit-returns-to-general-availability/).
const RETIRED_RECOMMENDED = /AWS CodeStar|AWS Cloud9|AWS OpsWorks/i

// A stale or legacy name inside a sentence that says it was retired or replaced is deliberate, so those sentences are not scanned.
const RETIREMENT_SENTENCE = /\b(retire[ds]?|retiring|replac\w*|discontinu\w*|deprecat\w*|no longer|formerly|renamed|succeed\w*|earlier|older|legacy|previous|old)\b/i
const withoutRetirementSentences = (t: string) => t.split(/(?<=[.!?])\s+|\n/).filter((x) => !RETIREMENT_SENTENCE.test(x)).join('\n')
// Correct pen-test statement: customers may test permitted services WITHOUT prior approval.
const PENTEST_OK = /without (?:prior |first |requesting |asking for )?(?:approval|authori[sz]ation|permission)|no (?:prior )?(?:approval|authori[sz]ation)|not (?:need|require)\w*/i

// ---- weak-text patterns ----
const TERSE = /^\s*(incorrect|not related|this is wrong|correct|wrong|not correct|not applicable)[.!]?\s*$/i
const BOILERPLATE = /does not satisfy the specific requirement in this question/i

// ---- known service names: blueprint + names seen in >= 3 questions ----
const bp = blueprint()
const known = new Set<string>()
for (const list of Object.values(bp.inScopeServices ?? {})) for (const n of list) known.add(norm(n))
for (const list of Object.values(bp.outOfScopeServices ?? {})) for (const n of list) known.add(norm(n))
const SVC = /\b(?:Amazon|AWS) [A-Z][A-Za-z0-9+]*(?: (?:[A-Z][A-Za-z0-9+]*|for|and|of))*/g
const svcCount = new Map<string, number>()
const svcOf = (q: Question) => {
  const text = [q.question, ...q.options.map((o) => o.text)].join(' \n ')
  return new Set((text.match(SVC) ?? []).map(norm))
}
for (const q of questions) for (const s of svcOf(q)) svcCount.set(s, (svcCount.get(s) ?? 0) + 1)
const isKnown = (s: string) => {
  if ((svcCount.get(s) ?? 0) >= 3) return true
  for (const k of known) if (k === s || k.includes(s) || s.includes(k)) return true
  return false
}

// Capitalised phrases that start with "AWS"/"Amazon" but are concepts or sentence fragments, not services.
const GENERIC_AWS_PHRASE = /^(aws (shared|region|cloud|total|well|global|account|management console)|amazon (web services|s)\b)|^aws \w+ (and|or|of|for)$|^aws cloud\b/

let quickSightSpaced = 0
let quickSightJoined = 0
const rows: Row[] = []

for (const q of questions) {
  const flags: Flag[] = []
  const add = (code: string, severity: number, detail: string) => flags.push({ code, severity, detail })
  const allText = [q.question, ...q.options.map((o) => o.text), q.explanation, q.keyConcept, ...Object.values(q.optionExplanations)].join('\n')

  const staleText = withoutRetirementSentences(allText)
  for (const s of STALE) {
    if (s.code === 'pentest-approval') {
      // only a correct option or the explanation can assert a wrong policy; wrong options legitimately describe the myth
      const claim = [q.explanation, ...q.correctOptionIds.map((id) => q.options.find((o) => o.id === id)?.text ?? '')].join('\n')
      const pm = claim.match(s.re)
      if (pm && !PENTEST_OK.test(claim)) add(s.code, s.sev, `"${pm[0].slice(0, 60)}"`)
      continue
    }
    const m = staleText.match(s.re)
    if (m) add(s.code, s.sev, `"${m[0].slice(0, 60)}"`)
  }
  if (/Kinesis Data Firehose/i.test(allText) && !/Amazon Data Firehose/i.test(allText)) {
    add('stale:KinesisDataFirehose', 4, 'uses Kinesis Data Firehose without Amazon Data Firehose')
  }
  for (const id of q.correctOptionIds) {
    const t = q.options.find((o) => o.id === id)?.text ?? ''
    if (RETIRED_RECOMMENDED.test(t)) add('retired-as-answer', 6, `correct option "${strip(t)}"`)
  }
  if (/Quick Sight/.test(allText)) quickSightSpaced++
  if (/QuickSight/.test(allText)) quickSightJoined++

  for (const s of svcOf(q)) {
    if (!isKnown(s) && !GENERIC_AWS_PHRASE.test(s)) add('unrecognized-service', 2, `"${s}" (not in blueprint, <3 uses): verify it exists`)
  }

  // ---- weak explanations ----
  const correctTexts = q.correctOptionIds.map((id) => strip(q.options.find((o) => o.id === id)?.text ?? ''))
  if (q.explanation.length < 80) add('short-explanation', 2, `${q.explanation.length} chars`)
  const covered = correctTexts.every((t) => {
    if (norm(q.explanation).includes(norm(t))) return true
    const tk = tokens(t)
    if (tk.length === 0) return true
    const ex = norm(q.explanation)
    // 5-letter prefixes so "applications"/"application" and "servers"/"server" match; 0.4 because options are often paraphrased
    return tk.filter((w) => ex.includes(w.slice(0, 5))).length / tk.length >= 0.4
  })
  if (!covered) add('explanation-misses-correct-option', 3, `correct: ${correctTexts.join(' | ').slice(0, 80)}`)

  if (q.keyConcept.length < 25 || /^[\w &/,()-]+: [^.]{0,50}$/.test(q.keyConcept)) {
    add('keyconcept-label-only', 1, q.keyConcept.slice(0, 70))
  }

  let boiler = 0
  let terse = 0
  let short = 0
  let restate = 0
  let vague = 0
  for (const o of q.options) {
    const e = q.optionExplanations[o.id]
    const right = q.correctOptionIds.includes(o.id)
    if (e === undefined) {
      add('missing-option-explanation', 5, `option ${o.id}`)
      continue
    }
    if (TERSE.test(e)) { terse++; add('terse-option-explanation', 4, `${o.id}: "${e}"`); continue }
    if (BOILERPLATE.test(e)) boiler++
    // "Correct. <mechanism>" entries are backed by the main explanation, so only flag them when really tiny
    const shortLimit = right ? 45 : 60
    if (e.length < shortLimit) short++
    const rest = norm(e).replace(norm(o.text), '').trim()
    if (norm(o.text).length > 3 && rest.length < 25) restate++
    if (!right) {
      const contrast = /\b(because|instead|rather|whereas|while|but|not|only|cannot|does not|doesn't|unlike|designed|used (to|for)|is a|is an|are)\b/i.test(e)
      const doesWhat = /\b(provides?|helps?|lets?|enables?|allows?|offers?|stores?|monitors?|manages?|scans?|records?|tracks?|delivers?|runs?|automates?|analy[sz]es?|encrypts?|protects?|measures?|estimates?|creates?|hosts?|connects?|routes?|distributes?|translates?|detects?|audits?|checks?|gives?|supports?|controls?|sends?|processes?|builds?|deploys?|executes?|reports?|identif\w+)\b/i.test(e)
      // names the owner or the real home of the idea ("AWS Config does that", "is the customer's job"), which tells the learner why it misses
      const redirects = /\b(responsib\w+|remains?|belongs?|handled|done|provided|comes? from|covers?|wastes?|spread\w*|opposite|reverse|no role|exists?|same|one of the|threat\w*|should|job)\b/i.test(e)
      if (!contrast && !doesWhat && !redirects) vague++
    }
  }
  if (boiler) add('boilerplate-wrong-option', Math.min(12, boiler * 3), `${boiler} option(s) end with the generic "does not satisfy the specific requirement" tail`)
  if (short) add('short-option-explanation', Math.min(8, short * 2), `${short} entries < 60 chars`)
  if (restate) add('restates-option', Math.min(6, restate * 2), `${restate} entries only restate the option`)
  if (vague) add('wrong-option-no-function', Math.min(6, vague), `${vague} wrong-option entries do not say what the option does or why it misses`)

  // correct option's explanation duplicates the main explanation verbatim
  const first = q.optionExplanations[q.correctOptionIds[0]]
  if (first && norm(first) === norm(q.explanation)) add('duplicate-explanation', 2, 'option explanation equals main explanation')

  const score = flags.reduce((a, f) => a + f.severity, 0)
  rows.push({ id: q.id, domain: q.domain, createdBatch: q.createdBatch, score, tier: score >= 10 ? 'rewrite' : score >= 4 ? 'light' : 'none', flags })
}

rows.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))

const count = <T,>(items: T[], key: (t: T) => string) => {
  const m: Record<string, number> = {}
  for (const i of items) m[key(i)] = (m[key(i)] ?? 0) + 1
  return Object.fromEntries(Object.entries(m).sort())
}
const flagCounts: Record<string, number> = {}
for (const r of rows) for (const c of new Set(r.flags.map((f) => f.code))) flagCounts[c] = (flagCounts[c] ?? 0) + 1

const group = (key: (r: Row) => string) => {
  const g: Record<string, { total: number; rewrite: number; light: number; none: number; avgScore: number }> = {}
  for (const r of rows) {
    const k = key(r)
    const e = (g[k] ??= { total: 0, rewrite: 0, light: 0, none: 0, avgScore: 0 })
    e.total++
    e[r.tier]++
    e.avgScore += r.score
  }
  for (const e of Object.values(g)) e.avgScore = Math.round((e.avgScore / e.total) * 10) / 10
  return Object.fromEntries(Object.entries(g).sort())
}

const out = {
  generatedAt: new Date().toISOString(),
  total: rows.length,
  tiers: count(rows, (r) => r.tier),
  flagCounts: Object.fromEntries(Object.entries(flagCounts).sort((a, b) => b[1] - a[1])),
  quickSight: { 'Quick Sight (spaced)': quickSightSpaced, QuickSight: quickSightJoined },
  byDomain: group((r) => `d${r.domain}`),
  byBatch: group((r) => r.createdBatch),
  byDomainAndBatch: group((r) => `d${r.domain} | ${r.createdBatch}`),
  ranked: rows,
}
mkdirSync(`${ROOT}/scripts/out`, { recursive: true })
writeFileSync(`${ROOT}/scripts/out/explanation-audit.json`, JSON.stringify(out, null, 2))

console.log(`Audited ${rows.length} questions -> scripts/out/explanation-audit.json`)
console.log('Tiers:', out.tiers)
console.log('QuickSight spelling:', out.quickSight)
console.log('\nFlag counts (questions):')
for (const [k, v] of Object.entries(out.flagCounts)) console.log(`  ${String(v).padStart(5)}  ${k}`)
console.log('\nBy domain:')
for (const [k, v] of Object.entries(out.byDomain)) console.log(`  ${k}`, JSON.stringify(v))
console.log('\nBy createdBatch:')
for (const [k, v] of Object.entries(out.byBatch)) console.log(`  ${k.padEnd(24)}`, JSON.stringify(v))
console.log('\nTop 30:')
for (const r of rows.slice(0, 30)) console.log(`  ${r.id} [${r.score}] ${r.createdBatch}: ${[...new Set(r.flags.map((f) => f.code))].join(', ')}`)
