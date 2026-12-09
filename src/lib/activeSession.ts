import type { ActiveExam, ActivePractice } from '../types/progress'

export type ActiveState = {
  activeExam: ActiveExam | null
  activePractice: ActivePractice | null
}

export const activeKey = (userId: string): string => `ccp.active.${userId}`

const empty = (): ActiveState => ({ activeExam: null, activePractice: null })

function isSessionShape(v: unknown): boolean {
  if (!v || typeof v !== 'object') return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'string' &&
    Array.isArray(o.questionIds) &&
    typeof o.startedAt === 'number' &&
    !!o.selections && typeof o.selections === 'object' && !Array.isArray(o.selections)
  )
}

function isExam(v: unknown): v is ActiveExam {
  if (!isSessionShape(v)) return false
  const o = v as Record<string, unknown>
  return Array.isArray(o.flagged) && typeof o.deadline === 'number' && typeof o.index === 'number'
}

function isPractice(v: unknown): v is ActivePractice {
  if (!isSessionShape(v)) return false
  const o = v as Record<string, unknown>
  return Array.isArray(o.checked) && typeof o.index === 'number'
}

export function saveActive(userId: string, state: ActiveState): void {
  try {
    const key = activeKey(userId)
    if (!state.activeExam && !state.activePractice) {
      localStorage.removeItem(key)
      return
    }
    localStorage.setItem(
      key,
      JSON.stringify({ activeExam: state.activeExam, activePractice: state.activePractice }),
    )
  } catch {
    // storage full or unavailable; keep running in memory
  }
}

/** Expired exams are returned as-is; ExamRun submits them. */
export function loadActive(userId: string): ActiveState {
  try {
    const txt = localStorage.getItem(activeKey(userId))
    if (!txt) return empty()
    const raw = JSON.parse(txt) as Partial<Record<keyof ActiveState, unknown>> | null
    if (!raw || typeof raw !== 'object') return empty()
    return {
      activeExam: isExam(raw.activeExam) ? raw.activeExam : null,
      activePractice: isPractice(raw.activePractice) ? raw.activePractice : null,
    }
  } catch {
    return empty()
  }
}

export function clearActive(userId: string): void {
  try {
    localStorage.removeItem(activeKey(userId))
  } catch {
    // ignore
  }
}
