// Pure idempotent union merge for answer and flash records (task 6.3).
// Mirrors backend/src/services/progress.js; keep the two in sync.
// Local structural types so this file does not depend on src/types changes;
// unify with AnswerRecord / FlashRecord once task 6.1 lands.

export interface AnswerRecordLike {
  ts: number
  selected: string[]
  correct: boolean
  mode: string
}

export interface FlashRecordLike {
  ts: number
  knew: boolean
}

export interface MergeResult<T> {
  merged: T[]
  added: number
}

/** Dedupe key of an answer record: ts, mode and sorted selected. */
export function recordKey(r: { ts: number; mode: string; selected: string[] }): string {
  const sel = Array.isArray(r?.selected) ? [...r.selected].map(String).sort() : []
  return JSON.stringify([r?.ts, r?.mode, sel])
}

function flashKey(r: { ts: number }): string {
  return String(r?.ts)
}

function isValidRecord(r: unknown): boolean {
  return !!r && typeof r === 'object' && Number.isFinite((r as { ts: number }).ts)
}

// Deterministic tie-break for equal keys so merge is commutative.
function pick<T extends object>(a: T, b: T, field: keyof T): T {
  if (a[field] !== b[field]) return a[field] === false ? a : b
  return JSON.stringify(a) <= JSON.stringify(b) ? a : b
}

function unionRecords<T extends { ts: number }>(
  existing: readonly T[] | null | undefined,
  incoming: readonly T[] | null | undefined,
  keyOf: (r: T) => string,
  field: keyof T,
): MergeResult<T> {
  const byKey = new Map<string, T>()
  const put = (r: T) => {
    const k = keyOf(r)
    const prev = byKey.get(k)
    byKey.set(k, prev ? pick(prev, r, field) : r)
  }
  const ex = Array.isArray(existing) ? existing.filter(isValidRecord) : []
  const inc = Array.isArray(incoming) ? incoming.filter(isValidRecord) : []
  ex.forEach(put)
  const existingKeys = new Set(byKey.keys())
  const addedKeys = new Set<string>()
  for (const r of inc) {
    const k = keyOf(r)
    if (!existingKeys.has(k)) addedKeys.add(k)
    put(r)
  }
  const merged = [...byKey.entries()]
    .sort((x, y) => x[1].ts - y[1].ts || (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0))
    .map(([, r]) => r)
  return { merged, added: addedKeys.size }
}

/**
 * Union of two answer record arrays for one qid, deduped by recordKey and
 * sorted by ts. `added` counts incoming records whose key was not in
 * `existing`. Records without a finite ts are dropped.
 */
export function mergeAnswerRecords<T extends AnswerRecordLike>(
  existing: readonly T[] | null | undefined,
  incoming: readonly T[] | null | undefined,
): MergeResult<T> {
  return unionRecords(existing, incoming, recordKey, 'correct')
}

/** Same as mergeAnswerRecords for flash records, keyed by ts. */
export function mergeFlashRecords<T extends FlashRecordLike>(
  existing: readonly T[] | null | undefined,
  incoming: readonly T[] | null | undefined,
): MergeResult<T> {
  return unionRecords(existing, incoming, flashKey, 'knew')
}
