import { describe, expect, it, vi } from 'vitest'
import { createTranslationStore, getTranslationSync, loadTranslations, localizeLoaded } from './translationService'
import type { Question, TranslationEntry, TranslationFile } from '../types/question'

const entry: TranslationEntry = {
  explanation: 'Penjelasan',
  optionExplanations: { A: 'Opsi A' },
  keyConcept: 'Konsep',
  translatedFromVersion: 'abc',
}
const KEY = '../data/translations/id/d1.json'

describe('createTranslationStore', () => {
  it('caches a loaded domain and returns entries by id', async () => {
    const loader = vi.fn(async (): Promise<TranslationFile> => ({ 'd1-0001': entry }))
    const s = createTranslationStore({ [KEY]: loader })
    expect(s.getSync('d1-0001')).toBeUndefined()
    expect(await s.get('d1-0001')).toEqual(entry)
    expect(await s.get('d1-0002')).toBeUndefined()
    expect(s.getSync('d1-0001')).toEqual(entry)
    expect(s.isLoaded('d1-0002')).toBe(true)
    expect(loader).toHaveBeenCalledTimes(1)
  })

  it('shares one in-flight import between concurrent calls', async () => {
    const loader = vi.fn(async (): Promise<TranslationFile> => ({}))
    const s = createTranslationStore({ [KEY]: loader })
    await Promise.all([s.load(1), s.load(1)])
    expect(loader).toHaveBeenCalledTimes(1)
  })

  it('does not cache failures and maps stale-chunk errors to ChunkLoadError', async () => {
    const loader = vi
      .fn<() => Promise<TranslationFile>>()
      .mockRejectedValueOnce(new Error('Failed to fetch dynamically imported module'))
      .mockResolvedValueOnce({ 'd1-0001': entry })
    const s = createTranslationStore({ [KEY]: loader })
    await expect(s.load(1)).rejects.toMatchObject({ name: 'ChunkLoadError' })
    expect(s.isLoaded('d1-0001')).toBe(false)
    expect(await s.get('d1-0001')).toEqual(entry)
  })

  it('rejects for a domain without a file and returns undefined for unknown ids', async () => {
    const s = createTranslationStore({})
    await expect(s.load(2)).rejects.toThrow()
    expect(await s.get('nope')).toBeUndefined()
  })
})

describe('shipped translation files', () => {
  const q: Question = {
    id: 'd1-0001',
    question: 'Q',
    options: [{ id: 'A', text: 'a' }],
    explanation: 'Expl',
    optionExplanations: { A: 'oa' },
    keyConcept: 'KC',
  } as unknown as Question

  it('load lazily and fall back to English when there is no entry', async () => {
    await loadTranslations(1)
    expect(getTranslationSync('d1-9999')).toBeUndefined()
    const l = localizeLoaded({ ...q, id: 'd1-9999' } as Question, 'id')
    expect(l.explanation).toBe('Expl')
    expect(l.translated).toBe(false)
    expect(l.missingTranslation).toBe(true)
  })
})
