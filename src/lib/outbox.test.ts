import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createSender, drain, enqueue, pending, type OutboxStorage } from './outbox'

function memStorage(): OutboxStorage & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  }
}

const ans = (qid: string, ts: number) => ({ qid, selected: ['a'], correct: false, mode: 'practice', ts })
const quiet = () => {}

describe('outbox', () => {
  let store: ReturnType<typeof memStorage>
  beforeEach(() => {
    store = memStorage()
  })

  it('persists the queue across reload', () => {
    enqueue('u1', { kind: 'answers', records: [ans('q1', 1)] }, store)
    expect(pending('u1', store)).toHaveLength(1)
    expect(pending('u2', store)).toHaveLength(0)
  })

  it('flush sends one batch to answers/batch and empties the queue', async () => {
    enqueue('u1', { kind: 'answers', records: [ans('q1', 1), ans('q2', 2)] }, store)
    const fetchFn = vi.fn(async () => ({ status: 200 }) as Response)
    const res = await drain('u1', createSender(fetchFn as unknown as typeof fetch), store, quiet)
    expect(fetchFn).toHaveBeenCalledTimes(1)
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/user/answers/batch')
    expect(JSON.parse(init.body as string).records).toHaveLength(2)
    expect(res).toMatchObject({ sent: 1, remaining: 0, retryable: false })
    expect(pending('u1', store)).toHaveLength(0)
  })

  it('splits more than 200 records into chunks of at most 200', async () => {
    enqueue('u1', { kind: 'flash', records: Array.from({ length: 450 }, (_, i) => ({ qid: 'q', knew: true, ts: i + 1 })) }, store)
    const sizes: number[] = []
    await drain('u1', async (it) => (sizes.push(it.kind === 'flash' ? it.records.length : 0), 200), store, quiet)
    expect(sizes).toEqual([200, 200, 50])
  })

  it('keeps items on 5xx and on network error, preserving order', async () => {
    enqueue('u1', { kind: 'answers', records: [ans('q1', 1)] }, store)
    enqueue('u1', { kind: 'flash', records: [{ qid: 'q1', knew: true, ts: 5 }] }, store)
    const r5 = await drain('u1', async () => 503, store, quiet)
    expect(r5).toMatchObject({ retryable: true, remaining: 2 })
    const rn = await drain('u1', async () => { throw new TypeError('offline') }, store, quiet)
    expect(rn).toMatchObject({ retryable: true, remaining: 2 })
    expect(pending('u1', store).map((i) => i.kind)).toEqual(['answers', 'flash'])
  })

  it('drops items on 4xx with a warning and continues', async () => {
    enqueue('u1', { kind: 'answers', records: [ans('q1', 1)] }, store)
    enqueue('u1', { kind: 'settings', patch: { dailyGoal: 5 } }, store)
    const warn = vi.fn()
    const statuses = [400, 200]
    const res = await drain('u1', async () => statuses.shift()!, store, warn)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(res).toMatchObject({ dropped: 1, sent: 1, remaining: 0 })
  })

  it('duplicate enqueue is a no-op; settings patches merge', () => {
    enqueue('u1', { kind: 'answers', records: [ans('q1', 1)] }, store)
    enqueue('u1', { kind: 'answers', records: [ans('q1', 1)] }, store)
    expect(pending('u1', store)).toHaveLength(1)
    enqueue('u1', { kind: 'settings', patch: { dailyGoal: 5 } }, store)
    enqueue('u1', { kind: 'settings', patch: { showIndonesian: true } }, store)
    const s = pending('u1', store).filter((i) => i.kind === 'settings')
    expect(s).toHaveLength(1)
    expect(s[0]).toMatchObject({ patch: { dailyGoal: 5, showIndonesian: true } })
  })
})
