// Per-user outbox of sync requests that have not reached the backend (task 6.8).
// Storage key: clf02:outbox:<userId>. Storage, fetch and logger are injectable.
//
// Semantics:
//  - 2xx: item removed.
//  - 4xx: item dropped with a console warning (retrying cannot succeed).
//  - 5xx or thrown network error: item kept, drain stops so order is preserved.
//  - Items are processed in queue order; each carries at most MAX_BATCH records.
//  - Duplicate answer/flash records are not queued twice; settings patches merge.
import { recordKey } from './mergeRecords'

export const MAX_BATCH = 200

export interface OutboxAnswer {
  qid: string
  selected: string[]
  correct: boolean
  mode: string
  ts: number
}
export interface OutboxFlash {
  qid: string
  knew: boolean
  ts: number
}

export type OutboxPayload =
  | { kind: 'answers'; records: OutboxAnswer[] }
  | { kind: 'flash'; records: OutboxFlash[] }
  | { kind: 'settings'; patch: Record<string, unknown> }

export type OutboxItem = OutboxPayload & { id: string }

export interface OutboxStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

/** Resolves with the HTTP status; rejects on network failure. */
export type SendFn = (item: OutboxItem) => Promise<number>

export interface DrainResult {
  sent: number
  dropped: number
  remaining: number
  /** True when drain stopped on a 5xx or network error; caller should retry later. */
  retryable: boolean
}

export const outboxKey = (userId: string | number) => `clf02:outbox:${userId}`

function defaultStorage(): OutboxStorage {
  return localStorage
}

function load(userId: string | number, storage: OutboxStorage): OutboxItem[] {
  try {
    const raw = storage.getItem(outboxKey(userId))
    const parsed: unknown = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? (parsed as OutboxItem[]).filter((i) => i && typeof i === 'object') : []
  } catch {
    return []
  }
}

function save(userId: string | number, items: OutboxItem[], storage: OutboxStorage): void {
  try {
    if (items.length === 0) storage.removeItem(outboxKey(userId))
    else storage.setItem(outboxKey(userId), JSON.stringify(items))
  } catch {
    // Quota or privacy mode: nothing more we can do.
  }
}

let idCounter = 0
const newId = () => `${Date.now().toString(36)}-${(idCounter++).toString(36)}-${Math.random().toString(36).slice(2, 6)}`

const answerKey = (r: OutboxAnswer) => `${r.qid}|${recordKey(r)}`
const flashKey = (r: OutboxFlash) => `${r.qid}|${r.ts}`

function chunk<T>(arr: T[]): T[][] {
  const out: T[][] = []
  for (let i = 0; i < arr.length; i += MAX_BATCH) out.push(arr.slice(i, i + MAX_BATCH))
  return out
}

/** Appends an item. Duplicates are skipped; settings patches merge into the queued one. */
export function enqueue(userId: string | number, payload: OutboxPayload, storage: OutboxStorage = defaultStorage()): void {
  const items = load(userId, storage)

  if (payload.kind === 'settings') {
    if (!payload.patch || Object.keys(payload.patch).length === 0) return
    const existing = items.find((i) => i.kind === 'settings')
    if (existing && existing.kind === 'settings') existing.patch = { ...existing.patch, ...payload.patch }
    else items.push({ id: newId(), kind: 'settings', patch: { ...payload.patch } })
    save(userId, items, storage)
    return
  }

  const seen = new Set<string>()
  for (const it of items) {
    if (it.kind === 'answers' && payload.kind === 'answers') it.records.forEach((r) => seen.add(answerKey(r)))
    if (it.kind === 'flash' && payload.kind === 'flash') it.records.forEach((r) => seen.add(flashKey(r)))
  }
  const fresh: Array<OutboxAnswer | OutboxFlash> = []
  for (const r of payload.records ?? []) {
    const k = payload.kind === 'answers' ? answerKey(r as OutboxAnswer) : flashKey(r as OutboxFlash)
    if (seen.has(k)) continue
    seen.add(k)
    fresh.push(r)
  }
  if (fresh.length === 0) return
  for (const records of chunk(fresh)) {
    items.push({ id: newId(), kind: payload.kind, records } as OutboxItem)
  }
  save(userId, items, storage)
}

/** Queued items in send order. */
export function pending(userId: string | number, storage: OutboxStorage = defaultStorage()): OutboxItem[] {
  return load(userId, storage)
}

/** Removes the user's outbox (logout, reset). */
export function clear(userId: string | number, storage: OutboxStorage = defaultStorage()): void {
  try {
    storage.removeItem(outboxKey(userId))
  } catch {
    // ignore
  }
}

const inFlight = new Set<string>()

/** Exponential backoff delay in ms for the nth consecutive retryable drain (0-based), capped at 60s. */
export function backoffMs(attempt: number): number {
  return Math.min(60_000, 1000 * 2 ** Math.max(0, attempt))
}

/**
 * Sends queued items in order. Stops at the first 5xx or network error and
 * keeps that item and everything after it. A concurrent drain for the same
 * user returns immediately with the current state.
 */
export async function drain(
  userId: string | number,
  send: SendFn,
  storage: OutboxStorage = defaultStorage(),
  warn: (msg: string, ...args: unknown[]) => void = console.warn,
): Promise<DrainResult> {
  const lockKey = outboxKey(userId)
  const result: DrainResult = { sent: 0, dropped: 0, remaining: 0, retryable: false }
  if (inFlight.has(lockKey)) {
    result.remaining = load(userId, storage).length
    return result
  }
  inFlight.add(lockKey)
  try {
    for (;;) {
      const head = load(userId, storage)[0]
      if (!head) break
      let status: number
      try {
        status = await send(head)
      } catch {
        result.retryable = true
        break
      }
      if (status >= 500) {
        result.retryable = true
        break
      }
      if (status >= 200 && status < 300) {
        result.sent++
      } else {
        warn('[outbox] dropping rejected item', status, head.kind)
        result.dropped++
      }
      // Re-read so items enqueued during the request are preserved.
      save(userId, load(userId, storage).filter((i) => i.id !== head.id), storage)
    }
  } finally {
    inFlight.delete(lockKey)
  }
  result.remaining = load(userId, storage).length
  return result
}

/** Builds a SendFn that maps items to the /api/user endpoints. */
export function createSender(fetchFn: typeof fetch = (...a) => fetch(...a), base = '/api/user'): SendFn {
  return async (item) => {
    const json = (body: unknown, method: string) => ({
      method,
      credentials: 'include' as const,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    let res: Response
    if (item.kind === 'answers') res = await fetchFn(`${base}/answers/batch`, json({ records: item.records }, 'POST'))
    else if (item.kind === 'flash') res = await fetchFn(`${base}/flash/batch`, json({ records: item.records }, 'POST'))
    else res = await fetchFn(`${base}/settings`, json(item.patch, 'PATCH'))
    return res.status
  }
}
