import { vi } from 'vitest'
import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../../context/useApp'
import { loadAllQuestions } from '../../lib/questionService'
import type { AuthUser } from '../../context/AuthContext'

/** Mutable auth state read by the mocked `useAuth`. */
export const authState: { user: AuthUser | null } = { user: null }

/** Loaded once per test file (top-level await) because some suites call qids() at module scope. */
const allQuestions = await loadAllQuestions()

export const qids = (n: number) => allQuestions.slice(0, n).map((q) => q.id)

export interface FetchCall {
  url: string
  method: string
  body: unknown
}

/** Stubs global fetch. `/api/user/full-state` returns `fullState`; everything else returns `{ ok: true }`. */
export function stubFetch(fullState: unknown = { attempts: [], bookmarks: [], progress: { answers: {} } }) {
  const calls: FetchCall[] = []
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    let body: unknown = undefined
    try {
      body = init?.body ? JSON.parse(String(init.body)) : undefined
    } catch {
      body = init?.body
    }
    calls.push({ url, method: init?.method ?? 'GET', body })
    const payload = url.endsWith('/api/user/full-state') ? fullState : { ok: true }
    return new Response(JSON.stringify(payload), { status: 200, headers: { 'Content-Type': 'application/json' } })
  })
  vi.stubGlobal('fetch', fn)
  return calls
}

type AppApi = ReturnType<typeof useApp>
export const probe: { app: AppApi | null } = { app: null }

/** Exposes the AppContext value to tests and a `navigate` helper. */
export function Probe() {
  const app = useApp()
  const navigate = useNavigate()
  probe.app = app
  useEffect(() => {
    ;(window as unknown as { __nav: typeof navigate }).__nav = navigate
  })
  return null
}

export const flush = () => new Promise<void>((r) => setTimeout(r, 0))
