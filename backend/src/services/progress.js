// backend/src/services/progress.js
// Pure helpers for deriving mistake counts from stored answer records.

/** Number of entries with correct === false. Non-arrays give 0. */
export function countWrong(records) {
  if (!Array.isArray(records)) return 0;
  return records.filter((r) => r && r.correct === false).length;
}

/** Map qid -> countWrong(records) for an answers object. */
export function wrongCountsByQid(answers) {
  const out = {};
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) return out;
  for (const [qid, records] of Object.entries(answers)) {
    out[qid] = countWrong(records);
  }
  return out;
}

export const ATTEMPT_TS_TOLERANCE_MS = 5000;

/**
 * Remove the answer records that belong to one deleted attempt.
 *
 * exam_attempts has no `mode` column and the frontend saves both exam and
 * practice sessions as attempts, so records are matched by time range only
 * (unless a `mode` option is given): a record belongs to the attempt when its
 * `ts` is within [startMs - tol, endMs + tol]. The tolerance covers
 * recordAnswersBatch stamping Date.now() at submit time, slightly after
 * finished_at. When startMs is null/invalid, the range collapses to
 * [endMs - tol, endMs + tol].
 *
 * Only qids in `qids` are touched. Records outside the range are kept; a qid
 * whose array becomes empty is dropped. Records without a numeric `ts` are
 * kept. Returns { answers, removedWrongByQid } (removedWrongByQid only has
 * entries with removed wrong records > 0). Does not mutate the input.
 */
export function removeAttemptRecords(answers, qids, { startMs, endMs, mode, toleranceMs = ATTEMPT_TS_TOLERANCE_MS } = {}) {
  const src = answers && typeof answers === 'object' && !Array.isArray(answers) ? answers : {};
  const next = { ...src };
  const removedWrongByQid = {};
  if (!Number.isFinite(endMs)) return { answers: next, removedWrongByQid };
  const lo = (Number.isFinite(startMs) ? startMs : endMs) - toleranceMs;
  const hi = endMs + toleranceMs;

  for (const qid of qids || []) {
    const records = src[qid];
    if (!Array.isArray(records)) continue;
    const kept = [];
    let removedWrong = 0;
    for (const r of records) {
      const inRange =
        r && typeof r.ts === 'number' && r.ts >= lo && r.ts <= hi && (!mode || r.mode === mode);
      if (inRange) {
        if (r.correct === false) removedWrong++;
      } else {
        kept.push(r);
      }
    }
    if (kept.length === records.length) continue;
    if (kept.length > 0) next[qid] = kept;
    else delete next[qid];
    if (removedWrong > 0) removedWrongByQid[qid] = removedWrong;
  }
  return { answers: next, removedWrongByQid };
}

// ---------------------------------------------------------------------------
// Idempotent union merge (clf02-learning-features task 6.3).
// Mirrors src/lib/mergeRecords.ts; keep the two in sync.
// ---------------------------------------------------------------------------

/** Dedupe key of an answer record: ts, mode and sorted selected. */
export function recordKey(r) {
  const sel = Array.isArray(r?.selected) ? [...r.selected].map(String).sort() : [];
  return JSON.stringify([r?.ts, r?.mode, sel]);
}

function flashKey(r) {
  return String(r?.ts);
}

function isValidRecord(r) {
  return !!r && typeof r === 'object' && Number.isFinite(r.ts);
}

// Deterministic tie-break for records sharing a key, so merge is commutative.
// Prefers the "wrong"/"not known" one (false), then the smaller JSON text.
function pick(a, b, field) {
  if (a[field] !== b[field]) return a[field] === false ? a : b;
  return JSON.stringify(a) <= JSON.stringify(b) ? a : b;
}

function unionRecords(existing, incoming, keyOf, field) {
  const byKey = new Map();
  const put = (r) => {
    const k = keyOf(r);
    const prev = byKey.get(k);
    byKey.set(k, prev ? pick(prev, r, field) : r);
  };
  const ex = Array.isArray(existing) ? existing.filter(isValidRecord) : [];
  const inc = Array.isArray(incoming) ? incoming.filter(isValidRecord) : [];
  ex.forEach(put);
  const existingKeys = new Set(byKey.keys());
  const addedKeys = new Set();
  for (const r of inc) {
    const k = keyOf(r);
    if (!existingKeys.has(k)) addedKeys.add(k);
    put(r);
  }
  const merged = [...byKey.entries()]
    .sort((x, y) => x[1].ts - y[1].ts || (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0))
    .map(([, r]) => r);
  return { merged, added: addedKeys.size };
}

/**
 * Union of two answer record arrays for one qid, deduped by recordKey and
 * sorted by ts. Returns { merged, added } where added is the number of
 * incoming records whose key was not in `existing`. Records without a finite
 * numeric ts are dropped.
 */
export function mergeAnswerRecords(existing, incoming) {
  return unionRecords(existing, incoming, recordKey, 'correct');
}

/** Same as mergeAnswerRecords for flash records ({ ts, knew }), keyed by ts. */
export function mergeFlashRecords(existing, incoming) {
  return unionRecords(existing, incoming, flashKey, 'knew');
}

export const SETTINGS_ALLOWLIST = ['theme', 'palette', 'dailyGoal', 'showIndonesian'];
const THEMES = ['light', 'dark', 'system'];

/** Shallow merge: keys absent from patch are kept. Does not mutate inputs. */
export function mergeSettings(current, patch) {
  const base = current && typeof current === 'object' && !Array.isArray(current) ? current : {};
  const p = patch && typeof patch === 'object' && !Array.isArray(patch) ? patch : {};
  return { ...base, ...p };
}

/**
 * Validate a settings patch against the allowlist.
 * Returns { ok: true, patch } or { ok: false, error }.
 */
export function validateSettingsPatch(patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    return { ok: false, error: 'patch must be an object' };
  }
  const out = {};
  for (const [k, v] of Object.entries(patch)) {
    if (!SETTINGS_ALLOWLIST.includes(k)) return { ok: false, error: `unknown setting: ${k}` };
    if (k === 'theme' && !THEMES.includes(v)) return { ok: false, error: 'invalid theme' };
    if (k === 'palette' && !(typeof v === 'string' && v.length > 0 && v.length <= 64)) {
      return { ok: false, error: 'invalid palette' };
    }
    if (k === 'dailyGoal' && !(Number.isInteger(v) && v >= 0 && v <= 200)) {
      return { ok: false, error: 'invalid dailyGoal' };
    }
    if (k === 'showIndonesian' && typeof v !== 'boolean') {
      return { ok: false, error: 'invalid showIndonesian' };
    }
    out[k] = v;
  }
  return { ok: true, patch: out };
}
