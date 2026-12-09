const STALE_RE = /MIME type|dynamically imported module|Importing a module script failed/i

/** True for failures typical of a missing or outdated chunk after a deploy (wrong MIME, HTML served as JS). */
export function isStaleChunkError(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  return error.name === 'ChunkLoadError' || error.name === 'SyntaxError' || STALE_RE.test(error.message)
}

/** Wraps a stale-chunk failure as a `ChunkLoadError`; other errors pass through unchanged. */
export function toChunkLoadError(error: unknown): unknown {
  if (!isStaleChunkError(error) || (error as Error).name === 'ChunkLoadError') return error
  const e = new Error((error as Error).message, { cause: error })
  e.name = 'ChunkLoadError'
  return e
}

interface Env {
  navigator?: { connection?: { saveData?: boolean } }
  requestIdleCallback?: (cb: () => void) => unknown
  setTimeout: (cb: () => void, ms: number) => unknown
}

/** Runs `task` once the browser is idle, unless the user asked to save data. Returns whether it was scheduled. */
export function scheduleIdle(task: () => void, env: Env = globalThis as unknown as Env): boolean {
  if (env.navigator?.connection?.saveData === true) return false
  if (typeof env.requestIdleCallback === 'function') env.requestIdleCallback(task)
  else env.setTimeout(task, 2000)
  return true
}
