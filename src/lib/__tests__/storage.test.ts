import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  STORAGE_KEY, defaultData, normalizeData, loadData, saveData, makeBackup, parseBackup,
} from '../storage'

const store = new Map<string, string>()
beforeEach(() => {
  store.clear()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  })
})
afterEach(() => vi.unstubAllGlobals())

describe('loadData / saveData', () => {
  it('returns defaults when the key is missing', () => {
    expect(loadData()).toEqual(defaultData())
  })

  it('falls back to defaults on corrupted JSON', () => {
    store.set(STORAGE_KEY, '{oops')
    expect(loadData()).toEqual(defaultData())
  })

  it('round-trips saved data', () => {
    const d = defaultData()
    d.bookmarks = ['d1-0001']
    d.settings.theme = 'dark'
    d.answers = { 'd1-0001': { selected: ['A'], correct: true } } as never
    saveData(d)
    expect(loadData()).toEqual(d)
  })

  it('does not crash when setItem throws (quota / private mode)', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => { throw new Error('QuotaExceededError') },
    })
    expect(() => saveData(defaultData())).not.toThrow()
  })

  it('returns defaults when getItem throws', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('denied') } })
    expect(loadData()).toEqual(defaultData())
  })
})

describe('normalizeData', () => {
  it('returns defaults for null, primitives and arrays-as-missing fields', () => {
    expect(normalizeData(null)).toEqual(defaultData())
    expect(normalizeData('x')).toEqual(defaultData())
    expect(normalizeData({})).toEqual(defaultData())
  })

  it('fills missing fields and rejects wrong types', () => {
    const out = normalizeData({ bookmarks: 'nope', sessions: [1], settings: { theme: 'neon', palette: 5 }, answers: 3 })
    expect(out.bookmarks).toEqual([])
    expect(out.sessions).toEqual([1])
    expect(out.settings.theme).toBe('system')
    expect(out.settings.palette).toBe('oxford-navy')
    expect(out.answers).toEqual({})
  })

  it('keeps valid theme/palette and forces version 1 and lang en', () => {
    const out = normalizeData({ version: 0, settings: { theme: 'light', palette: 'custom', lang: 'id' } })
    expect(out.version).toBe(1)
    expect(out.settings).toMatchObject({ theme: 'light', palette: 'custom', lang: 'en' })
  })
})

describe('backup', () => {
  it('makeBackup wraps data with app, version and ISO timestamp', () => {
    const b = makeBackup(defaultData())
    expect(b.app).toBe('clf02-practice')
    expect(b.version).toBe(1)
    expect(new Date(b.exportedAt).toISOString()).toBe(b.exportedAt)
  })

  it('parseBackup accepts a makeBackup output', () => {
    const d = defaultData()
    d.confusing = ['d2-0003']
    const r = parseBackup(JSON.stringify(makeBackup(d)))
    expect(r).toEqual({ ok: true, data: d })
  })

  it('parseBackup rejects bad input with a reason', () => {
    expect(parseBackup('nope')).toEqual({ ok: false, reason: 'not JSON' })
    expect(parseBackup(JSON.stringify({ app: 'other' }))).toEqual({ ok: false, reason: 'unknown app' })
    expect(parseBackup(JSON.stringify({ app: 'clf02-practice', version: 2 }))).toEqual({ ok: false, reason: 'unsupported version 2' })
    expect(parseBackup(JSON.stringify({ app: 'clf02-practice', version: 1 }))).toEqual({ ok: false, reason: 'missing data' })
  })
})
