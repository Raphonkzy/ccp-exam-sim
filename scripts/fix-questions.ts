// npm run fix:report
// READ-ONLY analysis: duplicate clusters + distribution plan. Writes scripts/out/fix-report.json.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { ROOT, blueprint } from './lib/common'
import { similarity, normalize } from '../src/lib/similarity'
import { checkStructure } from './lib/structure'
import type { Question } from '../src/types/question'

const SIM_THRESHOLD = 0.8 // keep in sync with validate.ts
const bp = blueprint()
const questions: Question[] = []
for (const d of [1, 2, 3, 4])
  questions.push(...(JSON.parse(readFileSync(`${ROOT}/src/data/questions/d${d}.json`, 'utf8')) as Question[]))

const n = questions.length
const norm = questions.map((q) => normalize(q.question))
const parent = questions.map((_, i) => i)
const find = (x: number): number => (parent[x] === x ? x : (parent[x] = find(parent[x])))
const pairs: { a: number; b: number; s: number }[] = []
for (let i = 0; i < n; i++)
  for (let j = i + 1; j < n; j++) {
    const s = norm[i] === norm[j] ? 1 : similarity(questions[i].question, questions[j].question)
    if (s >= SIM_THRESHOLD) {
      pairs.push({ a: i, b: j, s })
      parent[find(i)] = find(j)
    }
  }

const score = (q: Question) =>
  (checkStructure(q).length === 0 ? 10000 : 0) +
  q.explanation.length +
  Object.values(q.optionExplanations).reduce((a, s) => a + s.length, 0) +
  (q.verified ? 500 : 0) -
  (q.needsReview ? 500 : 0)

const groups = new Map<number, number[]>()
for (let i = 0; i < n; i++) groups.set(find(i), [...(groups.get(find(i)) ?? []), i])
const clusters = [...groups.values()]
  .filter((g) => g.length > 1)
  .map((g) => {
    const keeper = g.reduce((best, i) => (score(questions[i]) > score(questions[best]) ? i : best))
    return {
      keeper: questions[keeper].id,
      members: g.map((i) => ({
        id: questions[i].id,
        domain: questions[i].domain,
        taskStatement: questions[i].taskStatement,
        type: questions[i].type,
        difficulty: questions[i].difficulty,
        keeper: i === keeper,
        question: questions[i].question,
      })),
      pairs: pairs
        .filter((p) => g.includes(p.a))
        .map((p) => ({ a: questions[p.a].id, b: questions[p.b].id, score: +p.s.toFixed(3) })),
    }
  })
const nonKeepers = new Set(clusters.flatMap((c) => c.members.filter((m) => !m.keeper).map((m) => m.id)))
const kept = questions.filter((q) => !nonKeepers.has(q.id))

const count = <T>(arr: Question[], f: (q: Question) => T) => {
  const m: Record<string, number> = {}
  for (const q of arr) m[String(f(q))] = (m[String(f(q))] ?? 0) + 1
  return m
}
const T = bp.targets
const typeTarget = { single: Math.round(T.typeSplit.single * T.totalQuestions), multiple: Math.round(T.typeSplit.multiple * T.totalQuestions) }
const diffTarget = {
  easy: Math.round(T.difficultySplit.easy * T.totalQuestions),
  medium: Math.round(T.difficultySplit.medium * T.totalQuestions),
  hard: T.totalQuestions - Math.round(T.difficultySplit.easy * T.totalQuestions) - Math.round(T.difficultySplit.medium * T.totalQuestions),
}

// per domain / task statement rewrite slots
const perDomain: Record<string, unknown> = {}
const perTs: Record<string, { current: number; keptAfterRemoval: number; nonKeepers: number; fairShare: number; rewriteTo: number }> = {}
for (const d of bp.domains) {
  const target = T.perDomain[String(d.id)]
  const tss = d.taskStatements.map((t) => t.id)
  const share = target / tss.length
  const freed = questions.filter((q) => q.domain === d.id && nonKeepers.has(q.id)).length
  const rows = tss.map((id) => {
    const cur = questions.filter((q) => q.taskStatement === id).length
    const nk = questions.filter((q) => q.taskStatement === id && nonKeepers.has(q.id)).length
    return { id, cur, nk, left: cur - nk, deficit: Math.max(0, share - (cur - nk)), add: 0 }
  })
  // greedy: give each freed slot to the ts with the largest remaining deficit
  for (let k = 0; k < freed; k++) {
    const r = rows.reduce((b, x) => (x.deficit - x.add > b.deficit - b.add ? x : b))
    r.add++
  }
  for (const r of rows)
    perTs[r.id] = { current: r.cur, keptAfterRemoval: r.left, nonKeepers: r.nk, fairShare: +share.toFixed(1), rewriteTo: r.add }
  const have = questions.filter((q) => q.domain === d.id).length
  perDomain[d.id] = { current: have, target, delta: have - target, freedByNonKeepers: freed, afterRewriteTotal: have }
}

const keptType = count(kept, (q) => q.type)
const keptDiff = count(kept, (q) => q.difficulty)
const slots = nonKeepers.size
const need = {
  type: { single: typeTarget.single - (keptType.single ?? 0), multiple: typeTarget.multiple - (keptType.multiple ?? 0) },
  difficulty: {
    easy: diffTarget.easy - (keptDiff.easy ?? 0),
    medium: diffTarget.medium - (keptDiff.medium ?? 0),
    hard: diffTarget.hard - (keptDiff.hard ?? 0),
  },
}
const over = (o: Record<string, number>) => Object.values(o).reduce((a, v) => a + Math.max(0, -v), 0)
const plan = {
  totalQuestions: n,
  rewriteSlots: slots,
  newQuestionsMustHaveType: need.type,
  newQuestionsMustHaveDifficulty: need.difficulty,
  keeperTypeChangesNeeded: over(need.type),
  keeperDifficultyChangesNeeded: over(need.difficulty),
  note: 'Negative need = kept questions already exceed target; that many keepers must be converted. Changing a type requires restructuring options (single 4 opts/1 correct, multiple 5 opts/2 correct).',
}

const report = {
  threshold: SIM_THRESHOLD,
  current: { perDomain, type: count(questions, (q) => q.type), difficulty: count(questions, (q) => q.difficulty), perTaskStatement: perTs },
  targets: { perDomain: T.perDomain, type: typeTarget, difficulty: diffTarget },
  clusterCount: clusters.length,
  nonKeeperCount: slots,
  plan,
  clusters,
}
mkdirSync(`${ROOT}/scripts/out`, { recursive: true })
writeFileSync(`${ROOT}/scripts/out/fix-report.json`, JSON.stringify(report, null, 2))

console.log(`questions=${n} similarPairs=${pairs.length} clusters=${clusters.length} nonKeepers=${slots}`)
console.log('type now', report.current.type, 'target', typeTarget)
console.log('difficulty now', report.current.difficulty, 'target', diffTarget)
console.log('plan', JSON.stringify(plan, null, 1))
console.log('per task statement (current -> afterRemoval + rewriteTo):')
for (const [id, v] of Object.entries(perTs)) console.log(`  ${id}: ${v.current} -> ${v.keptAfterRemoval} +${v.rewriteTo} (share ${v.fairShare})`)
console.log('report: scripts/out/fix-report.json')
