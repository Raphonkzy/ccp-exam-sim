import type { AnswerRecord, Session } from '../types/progress'

/**
 * Removes the answer records that belong to `session`: same mode, timestamp within
 * [startedAt - toleranceMs, finishedAt + toleranceMs], and qid part of the session.
 * Other records keep their order; qids left with no records are dropped. Pure.
 * The 5 s default mirrors backend/src/services/progress.js removeAttemptRecords.
 */
export function removeSessionAnswers(
  answers: Record<string, AnswerRecord[]>,
  session: Pick<Session, 'mode' | 'startedAt' | 'finishedAt' | 'questionIds' | 'selections'>,
  toleranceMs = 5000,
): Record<string, AnswerRecord[]> {
  const qids = new Set([...(session.questionIds ?? []), ...Object.keys(session.selections ?? {})])
  const from = session.startedAt - toleranceMs
  const to = session.finishedAt + toleranceMs
  const next: Record<string, AnswerRecord[]> = {}
  for (const [qid, records] of Object.entries(answers)) {
    if (!qids.has(qid)) {
      next[qid] = records
      continue
    }
    const kept = records.filter((r) => !(r.mode === session.mode && r.ts >= from && r.ts <= to))
    if (kept.length > 0) next[qid] = kept
  }
  return next
}
