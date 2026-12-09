// npm run suggest:related -- <card-id | "Service A" "Service B" ...> [--top N]
// Authoring helper: ranks questions that make the learner choose between the compared services.
// Output is a suggestion for human review; copy chosen ids into relatedQuestionIds by hand.
import { readdirSync, existsSync } from 'node:fs'
import { ROOT, readJson } from './lib/common'
import { REQUIRED_CARD_IDS } from './lib/comparison'
import type { Question } from '../src/types/question'

/** Service name -> regex source alternatives (matched case-insensitively on word boundaries). */
const ALIASES: Record<string, string[]> = {
  CloudTrail: ['CloudTrail'],
  CloudWatch: ['CloudWatch'],
  Config: ['AWS Config', 'Config rules?'],
  SQS: ['SQS', 'Simple Queue Service'],
  SNS: ['SNS', 'Simple Notification Service'],
  EventBridge: ['EventBridge', 'CloudWatch Events'],
  'Security Groups': ['security groups?'],
  'Network ACLs': ['network ACLs?', 'NACLs?', 'network access control lists?'],
  'S3 Standard': ['S3 Standard(?!-)'],
  'S3 Standard-IA': ['S3 Standard-IA', 'Standard-Infrequent Access'],
  'S3 One Zone-IA': ['One Zone-IA', 'One Zone-Infrequent Access'],
  'S3 Intelligent-Tiering': ['Intelligent-Tiering'],
  'S3 Glacier': ['Glacier'],
  EBS: ['EBS', 'Elastic Block Store'],
  EFS: ['EFS', 'Elastic File System'],
  S3: ['S3', 'Simple Storage Service'],
  RDS: ['RDS', 'Relational Database Service'],
  Aurora: ['Aurora'],
  DynamoDB: ['DynamoDB'],
  Shield: ['Shield'],
  WAF: ['WAF'],
  GuardDuty: ['GuardDuty'],
  Inspector: ['Inspector'],
  Budgets: ['AWS Budgets', 'Budgets'],
  'Cost Explorer': ['Cost Explorer'],
  CUR: ['Cost and Usage Reports?', 'CUR'],
  'Pricing Calculator': ['Pricing Calculator'],
  Basic: ['Basic Support', 'Basic support plan'],
  Developer: ['Developer Support', 'Developer support plan'],
  Business: ['Business Support', 'Business support plan'],
  Enterprise: ['Enterprise (?:On-Ramp |Support)', 'Enterprise support plan'],
  'Savings Plans': ['Savings Plans?'],
  'Reserved Instances': ['Reserved Instances?', 'Reserved'],
  Spot: ['Spot'],
}

const CARDS: Record<string, string[]> = {
  'cloudtrail-cloudwatch-config': ['CloudTrail', 'CloudWatch', 'Config'],
  'sqs-sns-eventbridge': ['SQS', 'SNS', 'EventBridge'],
  'security-groups-network-acls': ['Security Groups', 'Network ACLs'],
  's3-storage-classes': ['S3 Standard', 'S3 Standard-IA', 'S3 One Zone-IA', 'S3 Intelligent-Tiering', 'S3 Glacier'],
  'ebs-efs-s3': ['EBS', 'EFS', 'S3'],
  'rds-aurora-dynamodb': ['RDS', 'Aurora', 'DynamoDB'],
  'shield-waf-guardduty-inspector': ['Shield', 'WAF', 'GuardDuty', 'Inspector'],
  'budgets-cost-explorer-cur-pricing-calculator': ['Budgets', 'Cost Explorer', 'CUR', 'Pricing Calculator'],
  'support-plans': ['Basic', 'Developer', 'Business', 'Enterprise'],
  'savings-plans-reserved-spot': ['Savings Plans', 'Reserved Instances', 'Spot'],
}

const re = (name: string): RegExp => {
  const alts = ALIASES[name] ?? [name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')]
  return new RegExp(`(?<![A-Za-z0-9])(?:${alts.join('|')})(?![A-Za-z0-9])`, 'i')
}

function parseArgs(argv: string[]) {
  let top = 15
  const rest: string[] = []
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--top') top = Number(argv[++i])
    else rest.push(argv[i])
  }
  if (!Number.isInteger(top) || top < 1) throw new Error('--top needs a positive integer')
  return { top, rest }
}

const { top, rest } = parseArgs(process.argv.slice(2))
if (rest.length === 0) {
  console.error(`Usage: npm run suggest:related -- <card-id | "Service A" "Service B" ...> [--top N]\nCard ids: ${REQUIRED_CARD_IDS.join(', ')}`)
  process.exit(1)
}
let services: string[]
if (rest.length === 1 && REQUIRED_CARD_IDS.includes(rest[0])) services = CARDS[rest[0]] ?? []
else if (rest.length === 1 && !rest[0].includes(' ') && rest[0].includes('-') && !(rest[0] in ALIASES)) {
  console.error(`Unknown card id "${rest[0]}". Known: ${REQUIRED_CARD_IDS.join(', ')}`)
  process.exit(1)
} else services = rest
if (services.length < 2) {
  console.error('Need at least two services to compare.')
  process.exit(1)
}
const matchers = services.map((s) => ({ name: s, rx: re(s) }))

const qDir = `${ROOT}/src/data/questions`
const questions: Question[] = existsSync(qDir)
  ? readdirSync(qDir).filter((f) => /^d[1-4]\.json$/.test(f)).sort().flatMap((f) => readJson<Question[]>(`${qDir}/${f}`))
  : []

const found = (text: string) => matchers.filter((m) => m.rx.test(text)).map((m) => m.name)

interface Hit {
  q: Question
  correct: string[]
  distractor: string[]
  score: number
}
const hits: Hit[] = []
for (const q of questions) {
  const correctIds = new Set(q.correctOptionIds)
  const evidence = (id: string) =>
    `${q.options.find((o) => o.id === id)?.text ?? ''} ${q.optionExplanations?.[id] ?? ''}`
  const correct = new Set<string>()
  const distractor = new Set<string>()
  for (const o of q.options) {
    for (const s of found(evidence(o.id))) (correctIds.has(o.id) ? correct : distractor).add(s)
  }
  // A service named in both groups counts as correct only.
  for (const s of correct) distractor.delete(s)
  // Related means a choice between compared services: one in a correct option, another elsewhere.
  if (correct.size < 1 || distractor.size < 1) continue
  const stem = new Set(found(q.question))
  const expl = new Set(found(q.explanation))
  const meta = new Set(found(`${q.keyConcept} ${q.tags.join(' ')}`))
  const all = new Set([...correct, ...distractor])
  const score =
    4 * correct.size + 3 * distractor.size + 2 * stem.size + expl.size + meta.size + (all.size === services.length ? 3 : 0)
  hits.push({ q, correct: [...correct], distractor: [...distractor], score })
}
hits.sort((a, b) => b.score - a.score || a.q.id.localeCompare(b.q.id))

console.log(`Compared services: ${services.join(', ')}`)
console.log(`Candidates: ${hits.length} of ${questions.length} questions (showing ${Math.min(top, hits.length)})\n`)
hits.slice(0, top).forEach((h, i) => {
  const stem = h.q.question.replace(/\s+/g, ' ')
  console.log(`${String(i + 1).padStart(2)}. ${h.q.id}  [TS ${h.q.taskStatement}]  score ${h.score}`)
  console.log(`    ${stem.length > 110 ? `${stem.slice(0, 107)}...` : stem}`)
  console.log(`    correct: ${h.correct.join(', ') || '-'} | distractors: ${h.distractor.join(', ') || '-'}`)
})
if (hits.length > 0) console.log(`\nIds: ${hits.slice(0, top).map((h) => h.q.id).join(', ')}`)
