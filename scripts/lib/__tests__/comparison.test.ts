import { describe, it, expect } from 'vitest'
import { comparisonCardSchema, type ComparisonCard } from '../../../src/types/comparison'
import { checkComparisonCard, checkDuplicateCardIds, checkOverlay, checkRequiredCards, REQUIRED_CARD_IDS } from '../comparison'

const ids = new Set(['d1-0001', 'd1-0002', 'd2-0003', 'd3-0004'])

const valid = (): ComparisonCard => ({
  id: 'sqs-sns-eventbridge',
  title: 'SQS vs SNS vs EventBridge',
  summary: 'Messaging services that look alike in answer choices.',
  services: [
    { name: 'SQS', role: 'Holds messages', tagline: 'Fully managed message queue.', keywords: ['queue', 'decouple'], useWhen: ['Decouple components'] },
    { name: 'SNS', role: 'Pushes to many', tagline: 'Fully managed pub/sub.', keywords: ['fan-out', 'topic'], useWhen: ['Notify many subscribers'] },
  ],
  dimensions: [
    { label: 'Model', values: { SQS: 'Queue', SNS: 'Pub/sub' } },
    { label: 'Receivers', values: { SQS: 'One consumer', SNS: 'Many subscribers' } },
    { label: 'Delivery', values: { SQS: 'Polling', SNS: 'Push' } },
  ],
  scenarios: [
    { prompt: 'Workers must process orders at their own pace.', answer: 'SQS', why: 'A queue holds messages until a consumer pulls them.' },
    { prompt: 'One event must reach email and SMS at once.', answer: 'SNS', why: 'A topic pushes each message to every subscriber.' },
    { prompt: 'Messages must wait while workers are down.', answer: 'SQS', why: 'The queue stores messages until they are processed.' },
  ],
  mistakes: [
    { myth: 'SNS stores messages for later.', fact: 'SNS pushes and does not keep messages; SQS stores them.' },
    { myth: 'SQS pushes to subscribers.', fact: 'Consumers poll SQS.' },
  ],
  tips: ['A queue stores, a topic broadcasts.'],
  relatedQuestionIds: ['d1-0001', 'd1-0002', 'd2-0003'],
  sources: [{ title: 'Dokumentasi SQS', url: 'https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/welcome.html' }],
  verifiedAt: '2025-01-15',
})

describe('checkComparisonCard', () => {
  it('accepts a valid card', () => {
    expect(comparisonCardSchema.safeParse(valid()).success).toBe(true)
    expect(checkComparisonCard(valid(), ids)).toEqual([])
  })

  it('reports an unknown question id', () => {
    const c = valid()
    c.relatedQuestionIds = ['d1-0001', 'd1-0002', 'd4-9999']
    expect(checkComparisonCard(c, ids)).toEqual([
      'sqs-sns-eventbridge: relatedQuestionIds has unknown question id d4-9999',
    ])
  })

  it('reports too few related questions', () => {
    const c = valid()
    c.relatedQuestionIds = ['d1-0001', 'd1-0002']
    expect(checkComparisonCard(c, ids)).toContain(
      'sqs-sns-eventbridge: has 2 relatedQuestionIds, at least 3 required',
    )
  })

  it('reports a non-AWS source host', () => {
    const c = valid()
    c.sources = [{ title: 'Blog', url: 'https://example.com/aws.amazon.com' }]
    expect(checkComparisonCard(c, ids)).toEqual([
      'sqs-sns-eventbridge: source url is not an official AWS URL: https://example.com/aws.amazon.com',
    ])
  })

  it('reports a dimension missing a service value', () => {
    const c = valid()
    c.dimensions[0].values = { SQS: 'Queue' }
    expect(checkComparisonCard(c, ids)).toEqual([
      'sqs-sns-eventbridge: dimension "Model" has no value for service "SNS"',
    ])
  })

  it('reports an empty (whitespace) field and a bad verifiedAt', () => {
    const c = valid()
    c.dimensions[1].values.SNS = '   '
    c.verifiedAt = '2025-02-30'
    const out = checkComparisonCard(c, ids)
    expect(out).toContain('sqs-sns-eventbridge: dimension "Receivers" has no value for service "SNS"')
    expect(out).toContain('sqs-sns-eventbridge: verifiedAt "2025-02-30" is not a valid YYYY-MM-DD date')
  })
})

describe('v2 rules', () => {
  it('reports a scenario answer that is not one of the services', () => {
    const c = valid()
    c.scenarios[0].answer = 'EventBridge'
    expect(checkComparisonCard(c, ids)).toEqual([
      'sqs-sns-eventbridge: scenario answer "EventBridge" is not one of the services',
    ])
  })

  it('rejects a grid value that is too long for a cell', () => {
    const c = valid()
    c.dimensions[0].values.SQS = 'x'.repeat(71)
    expect(comparisonCardSchema.safeParse(c).success).toBe(false)
  })

  it('accepts a matching Indonesian overlay and reports mismatches', () => {
    const base = valid()
    const { relatedQuestionIds: _r, sources: _s, verifiedAt: _v, ...text } = structuredClone(base)
    void _r; void _s; void _v
    expect(checkOverlay(base, text)).toEqual([])
    text.services = [text.services[1], text.services[0]]
    text.mistakes = text.mistakes.slice(0, 1)
    const out = checkOverlay(base, text)
    expect(out).toContain('sqs-sns-eventbridge: [id] service names or order differ from the English card')
    expect(out).toContain('sqs-sns-eventbridge: [id] has 1 mistakes, English card has 2')
  })
})

describe('card set checks', () => {
  it('reports duplicate card ids', () => {
    expect(checkDuplicateCardIds([valid(), valid()])).toEqual(['sqs-sns-eventbridge: duplicate comparison card id'])
  })

  it('reports every required card missing from an empty set', () => {
    expect(checkRequiredCards([])).toHaveLength(REQUIRED_CARD_IDS.length)
    expect(checkRequiredCards(REQUIRED_CARD_IDS.map((id) => ({ id })))).toEqual([])
  })
})
