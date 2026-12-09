import type { ComparisonCard, ComparisonCardText } from '../../src/types/comparison'

/** Card ids that must exist once all three comparison files are populated (Requirement 4.1). */
export const REQUIRED_CARD_IDS: readonly string[] = [
  'cloudtrail-cloudwatch-config',
  'sqs-sns-eventbridge',
  'security-groups-network-acls',
  's3-storage-classes',
  'ebs-efs-s3',
  'rds-aurora-dynamodb',
  'shield-waf-guardduty-inspector',
  'budgets-cost-explorer-cur-pricing-calculator',
  'support-plans',
  'savings-plans-reserved-spot',
]

export const MIN_RELATED_QUESTIONS = 3

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/** Official AWS hosts for sources: aws.amazon.com and any subdomain (including docs.aws.amazon.com). */
export function isAwsSourceHost(url: string): boolean {
  let host: string
  try {
    host = new URL(url).hostname.toLowerCase()
  } catch {
    return false
  }
  return host === 'aws.amazon.com' || host.endsWith('.aws.amazon.com')
}

function isRealDate(s: string): boolean {
  if (!DATE_RE.test(s)) return false
  const d = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

const blank = (s: unknown) => typeof s !== 'string' || s.trim() === ''

/**
 * Returns error messages for one Comparison_Card that already passed comparisonCardSchema.
 * Empty list means valid. `questionIds` is the set of ids in the question bank.
 */
export function checkComparisonCard(card: ComparisonCard, questionIds: ReadonlySet<string>): string[] {
  const errors: string[] = []
  const at = `${card.id}:`

  if (!card.sources?.length) errors.push(`${at} has no sources`)
  for (const s of card.sources ?? []) {
    if (!isAwsSourceHost(s.url)) errors.push(`${at} source url is not an official AWS URL: ${s.url}`)
  }

  const names = card.services.map((s) => s.name)
  if (names.length !== new Set(names).size) errors.push(`${at} services contain duplicate names`)
  errors.push(...checkCardText(card))
  const related = card.relatedQuestionIds
  if (related.length < MIN_RELATED_QUESTIONS)
    errors.push(`${at} has ${related.length} relatedQuestionIds, at least ${MIN_RELATED_QUESTIONS} required`)
  if (related.length !== new Set(related).size) errors.push(`${at} relatedQuestionIds contain duplicates`)
  for (const q of related) {
    if (!questionIds.has(q)) errors.push(`${at} relatedQuestionIds has unknown question id ${q}`)
  }

  if (!isRealDate(card.verifiedAt)) errors.push(`${at} verifiedAt "${card.verifiedAt}" is not a valid YYYY-MM-DD date`)

  return errors
}

/** Structural checks shared by the English card and its Indonesian overlay. */
export function checkCardText(card: ComparisonCardText): string[] {
  const errors: string[] = []
  const at = `${card.id}:`
  const names = card.services.map((s) => s.name)
  if (names.length !== new Set(names).size) errors.push(`${at} services contain duplicate names`)
  for (const s of card.services) {
    if (blank(s.name) || blank(s.role) || blank(s.tagline) || s.useWhen.some(blank) || s.keywords.some(blank))
      errors.push(`${at} service "${s.name}" has an empty field`)
  }
  for (const d of card.dimensions) {
    for (const n of names) {
      if (blank(d.values[n])) errors.push(`${at} dimension "${d.label}" has no value for service "${n}"`)
    }
    for (const k of Object.keys(d.values)) {
      if (!names.includes(k)) errors.push(`${at} dimension "${d.label}" has value for unknown service "${k}"`)
    }
  }
  for (const sc of card.scenarios) {
    if (!names.includes(sc.answer)) errors.push(`${at} scenario answer "${sc.answer}" is not one of the services`)
  }
  if (card.tips.some(blank)) errors.push(`${at} tips contains an empty entry`)
  if (card.mistakes.some((m) => blank(m.myth) || blank(m.fact))) errors.push(`${at} mistakes contains an empty entry`)
  return errors
}

/** The Indonesian overlay must mirror the English card: same services (names and order) and same counts. */
export function checkOverlay(base: ComparisonCard, id: ComparisonCardText): string[] {
  const errors = checkCardText(id).map((m) => `[id] ${m}`)
  const at = `${base.id}: [id]`
  const bn = base.services.map((s) => s.name).join('|')
  const on = id.services.map((s) => s.name).join('|')
  if (bn !== on) errors.push(`${at} service names or order differ from the English card`)
  for (const [field, a, b] of [
    ['dimensions', base.dimensions.length, id.dimensions.length],
    ['scenarios', base.scenarios.length, id.scenarios.length],
    ['mistakes', base.mistakes.length, id.mistakes.length],
    ['tips', base.tips.length, id.tips.length],
  ] as const) {
    if (a !== b) errors.push(`${at} has ${b} ${field}, English card has ${a}`)
  }
  base.scenarios.forEach((sc, i) => {
    const o = id.scenarios[i]
    if (o && o.answer !== sc.answer) errors.push(`${at} scenario ${i + 1} answer differs from the English card`)
  })
  return errors
}

/** Returns error messages for duplicate card ids across all cards. */
export function checkDuplicateCardIds(cards: readonly Pick<ComparisonCard, 'id'>[]): string[] {
  const seen = new Set<string>()
  const errors: string[] = []
  for (const c of cards) {
    if (seen.has(c.id)) errors.push(`${c.id}: duplicate comparison card id`)
    seen.add(c.id)
  }
  return errors
}

/** Returns one message per required card id that is absent. */
export function checkRequiredCards(cards: readonly Pick<ComparisonCard, 'id'>[]): string[] {
  const ids = new Set(cards.map((c) => c.id))
  return REQUIRED_CARD_IDS.filter((id) => !ids.has(id)).map((id) => `required comparison card "${id}" is missing`)
}
