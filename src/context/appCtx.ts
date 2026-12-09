import { createContext } from 'react'
import type { ActiveExam, ActivePractice, AppData, SessionMode, Session, Settings } from '../types/progress'

export interface AppContextValue {
  data: AppData
  dbSyncing: boolean
  lastSyncedAt: Date | null
  syncWithDatabase: () => Promise<void>
  migrateGuestData: (guestSnapshot?: AppData) => Promise<void>
  clearGuestCache: () => void
  handleLogout: () => Promise<void>
  setSettings: (patch: Partial<Settings>) => void
  recordAnswer: (qid: string, selected: string[], correct: boolean, mode: SessionMode) => void
  recordAnswersBatch: (records: { qid: string; selected: string[]; correct: boolean; mode: SessionMode }[]) => void
  recordFlashReview: (qid: string, knew: boolean) => void
  toggleBookmark: (qid: string) => void
  toggleConfusing: (qid: string) => void
  addSession: (s: Session) => void
  deleteSession: (id: string) => void
  setActiveExam: (e: ActiveExam | null) => void
  setActivePractice: (p: ActivePractice | null) => void
  discardExam: () => void
  discardPractice: () => void
  replaceData: (d: AppData) => void
  resetData: () => Promise<void>
}

export const Ctx = createContext<AppContextValue | null>(null)
