import type { AppData } from '../types/progress'
import { domainOf, indexById } from './questionIndex'
import { DOMAINS } from './scoring'

export function latestWrongIds(data: AppData): string[] {
  return Object.entries(data.answers)
    .filter(([, recs]) => recs.length > 0 && !recs[recs.length - 1].correct)
    .map(([id]) => id)
    .filter((id) => indexById.has(id))
}

export function wrongCount(data: AppData, qid: string): number {
  return (data.answers[qid] ?? []).filter((r) => !r.correct).length
}

export interface DomainAccuracy {
  domain: number
  correct: number
  total: number
  pct: number | null
}

export function domainAccuracy(data: AppData): DomainAccuracy[] {
  return DOMAINS.map((d) => {
    let correct = 0
    let total = 0
    for (const [qid, recs] of Object.entries(data.answers)) {
      if (domainOf(qid) !== d) continue
      for (const r of recs) {
        total++
        if (r.correct) correct++
      }
    }
    return { domain: d, correct, total, pct: total ? Math.round((correct / total) * 100) : null }
  })
}

export function overall(data: AppData) {
  let correct = 0
  let total = 0
  let answeredUnique = 0
  for (const [qid, recs] of Object.entries(data.answers)) {
    if (!indexById.has(qid)) continue
    if (recs.length) answeredUnique++
    for (const r of recs) {
      total++
      if (r.correct) correct++
    }
  }
  return { correct, total, answeredUnique, pct: total ? Math.round((correct / total) * 100) : null }
}

export function formatDuration(sec: number): string {
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  const mm = String(m).padStart(h ? 2 : 1, '0')
  const ss = String(s).padStart(2, '0')
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}
