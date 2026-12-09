import { describe, it, expect } from 'vitest'
import { sourceHash, checkTranslationEntry, checkTranslationFile, type TranslationSource } from '../translation'
import type { TranslationEntry } from '../../../src/types/question'

const q: TranslationSource = {
  id: 'd1-0001',
  explanation: 'Amazon S3 stores objects durably across multiple devices in one Availability Zone of a Region.',
  optionExplanations: { B: 'Wrong because EBS is block storage attached to one instance only.', A: 'Correct: Amazon S3 is object storage.' },
  keyConcept: 'Amazon S3 is object storage',
}
const glossary = ['Amazon S3', 'Region', 'Availability Zone']
const good = (): TranslationEntry => ({
  explanation: 'Amazon S3 menyimpan objek secara tahan lama di beberapa Availability Zone dalam satu Region.',
  optionExplanations: { A: 'Benar: Amazon S3 adalah penyimpanan objek.', B: 'Salah karena EBS adalah penyimpanan blok untuk satu instans.' },
  keyConcept: 'Amazon S3 adalah penyimpanan objek',
  translatedFromVersion: sourceHash(q),
})

describe('sourceHash', () => {
  it('is 12 hex chars and independent of optionExplanations key order', () => {
    const h = sourceHash(q)
    expect(h).toMatch(/^[0-9a-f]{12}$/)
    expect(sourceHash({ ...q, optionExplanations: { A: q.optionExplanations.A, B: q.optionExplanations.B } })).toBe(h)
  })
  it('changes when covered text changes and ignores question text', () => {
    expect(sourceHash({ ...q, keyConcept: 'x'.repeat(8) })).not.toBe(sourceHash(q))
    expect(sourceHash({ ...q, question: 'other' } as TranslationSource)).toBe(sourceHash(q))
  })
})

describe('checkTranslationEntry', () => {
  it('accepts a valid entry without question/options', () => {
    expect(checkTranslationEntry(q, good(), glossary)).toEqual([])
  })
  it('reports missing and extra optionExplanations keys', () => {
    const e = good()
    delete e.optionExplanations.B
    e.optionExplanations.Z = 'Tambahan'
    const errs = checkTranslationEntry(q, e, glossary)
    expect(errs).toContain('d1-0001: optionExplanations is missing key B')
    expect(errs).toContain('d1-0001: optionExplanations has unexpected key Z')
  })
  it('reports empty values', () => {
    expect(checkTranslationEntry(q, { ...good(), keyConcept: '  ' }, glossary)).toContain('d1-0001: keyConcept is empty')
  })
  it('reports stale hash', () => {
    const errs = checkTranslationEntry({ ...q, explanation: q.explanation + ' Changed.' }, good(), glossary)
    expect(errs.some((m) => m.includes('translatedFromVersion') && m.includes('stale'))).toBe(true)
  })
  it('reports a glossary term dropped from the translation', () => {
    const e = good()
    e.explanation = e.explanation.replace('Availability Zone', 'Zona Ketersediaan')
    expect(checkTranslationEntry(q, e, glossary)).toContain(
      'd1-0001: explanation must keep the term "Availability Zone" in English',
    )
  })
  it('reports untranslated long text', () => {
    const e = good()
    e.explanation = q.explanation
    expect(checkTranslationEntry(q, e, glossary)).toContain('d1-0001: explanation is identical to the English text')
  })
})

describe('checkTranslationFile', () => {
  it('reports unknown ids; requires coverage only when asked', () => {
    const entries = { 'd1-9999': good() }
    expect(checkTranslationFile(entries, [q], false, glossary)).toEqual([
      'd1-9999: translation key does not match any question id',
    ])
    expect(checkTranslationFile({}, [q], false, glossary)).toEqual([])
    expect(checkTranslationFile({}, [q], true, glossary)).toEqual([
      'd1-0001: translation is missing but the domain is marked complete',
    ])
  })
})
