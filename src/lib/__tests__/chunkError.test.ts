import { describe, expect, it, vi } from 'vitest'
import { isStaleChunkError, scheduleIdle, toChunkLoadError } from '../chunkError'

describe('isStaleChunkError / toChunkLoadError', () => {
  it('detects MIME, SyntaxError, and failed dynamic import', () => {
    expect(isStaleChunkError(new Error('Expected a JavaScript module script but the server responded with a MIME type of "text/html"'))).toBe(true)
    expect(isStaleChunkError(new SyntaxError('Unexpected token <'))).toBe(true)
    expect(isStaleChunkError(new Error('Failed to fetch dynamically imported module: /a.js'))).toBe(true)
    expect(isStaleChunkError(new Error('network down'))).toBe(false)
    expect(isStaleChunkError('x')).toBe(false)
  })

  it('maps stale errors to ChunkLoadError and leaves others untouched', () => {
    const mapped = toChunkLoadError(new SyntaxError('Unexpected token <')) as Error
    expect(mapped.name).toBe('ChunkLoadError')
    expect(isStaleChunkError(mapped)).toBe(true)
    const other = new Error('boom')
    expect(toChunkLoadError(other)).toBe(other)
  })
})

describe('scheduleIdle', () => {
  it('skips when saveData is true', () => {
    const task = vi.fn()
    const ric = vi.fn()
    expect(scheduleIdle(task, { navigator: { connection: { saveData: true } }, requestIdleCallback: ric, setTimeout: vi.fn() })).toBe(false)
    expect(ric).not.toHaveBeenCalled()
  })

  it('uses requestIdleCallback, else falls back to setTimeout', () => {
    const task = vi.fn()
    const ric = vi.fn()
    const st = vi.fn()
    expect(scheduleIdle(task, { requestIdleCallback: ric, setTimeout: st })).toBe(true)
    expect(ric).toHaveBeenCalledWith(task)
    expect(st).not.toHaveBeenCalled()
    expect(scheduleIdle(task, { setTimeout: st })).toBe(true)
    expect(st).toHaveBeenCalledWith(task, 2000)
  })
})
