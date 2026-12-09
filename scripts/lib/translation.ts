import { sha256Hex } from '../../src/lib/hash'
import type { TranslationEntry } from '../../src/types/question'

/** English fields a translation depends on. */
export interface TranslationSource {
  id: string
  explanation: string
  optionExplanations: Record<string, string>
  keyConcept: string
}

/**
 * Version hash of the English source text a translation was made from: the first 12 hex chars of the
 * SHA-256 of JSON.stringify({ explanation, optionExplanations (keys sorted), keyConcept }).
 * Question text, options, answers, tags and metadata are not covered.
 */
export function sourceHash(q: Pick<TranslationSource, 'explanation' | 'optionExplanations' | 'keyConcept'>): string {
  const optionExplanations: Record<string, string> = {}
  for (const k of Object.keys(q.optionExplanations).sort()) optionExplanations[k] = q.optionExplanations[k]
  const canonical = JSON.stringify({
    explanation: q.explanation,
    optionExplanations,
    keyConcept: q.keyConcept,
  })
  return sha256Hex(canonical).slice(0, 12)
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** True when `term` occurs in `text` as a whole word, case-sensitive. */
function hasWholeWord(text: string, term: string): boolean {
  return new RegExp(`(?<![A-Za-z0-9])${escapeRe(term)}(?![A-Za-z0-9])`).test(text)
}

const blank = (s: unknown) => typeof s !== 'string' || s.trim() === ''

/** Returns error messages for one translation entry against its English question. Empty list means valid. */
export function checkTranslationEntry(
  q: TranslationSource,
  entry: TranslationEntry,
  glossary: readonly string[],
): string[] {
  const errors: string[] = []
  const at = `${q.id}:`

  const sourceKeys = Object.keys(q.optionExplanations).sort()
  const entryOptionExplanations = entry.optionExplanations ?? {}
  const entryKeys = Object.keys(entryOptionExplanations).sort()
  for (const k of sourceKeys) {
    if (!(k in entryOptionExplanations)) errors.push(`${at} optionExplanations is missing key ${k}`)
  }
  for (const k of entryKeys) {
    if (!(k in q.optionExplanations)) errors.push(`${at} optionExplanations has unexpected key ${k}`)
  }

  const fields: { name: string; en: string | undefined; id: string | undefined }[] = [
    { name: 'explanation', en: q.explanation, id: entry.explanation },
    { name: 'keyConcept', en: q.keyConcept, id: entry.keyConcept },
    ...sourceKeys
      .filter((k) => k in entryOptionExplanations)
      .map((k) => ({ name: `optionExplanations.${k}`, en: q.optionExplanations[k], id: entryOptionExplanations[k] })),
  ]

  for (const f of fields) {
    if (blank(f.id)) {
      errors.push(`${at} ${f.name} is empty`)
      continue
    }
    const idText = f.id as string
    const enText = f.en ?? ''
    if (idText === enText && enText.length > 30) {
      errors.push(`${at} ${f.name} is identical to the English text`)
    }
    for (const term of glossary) {
      if (hasWholeWord(enText, term) && !idText.includes(term)) {
        errors.push(`${at} ${f.name} must keep the term "${term}" in English`)
      }
    }
  }

  if (entry.question !== undefined && blank(entry.question)) errors.push(`${at} question is empty`)
  if (entry.options !== undefined) {
    for (const [k, v] of Object.entries(entry.options)) {
      if (blank(v)) errors.push(`${at} options.${k} is empty`)
    }
  }

  if (blank(entry.translatedFromVersion)) {
    errors.push(`${at} translatedFromVersion is empty`)
  } else if (entry.translatedFromVersion !== sourceHash(q)) {
    errors.push(
      `${at} translatedFromVersion ${entry.translatedFromVersion} is stale (current English hash is ${sourceHash(q)})`,
    )
  }

  return errors
}

/**
 * Checks one domain's translation file against the bank: every key must be an existing question id of
 * that domain, every entry must pass checkTranslationEntry, and when `requireComplete` is true every
 * question of the domain needs an entry.
 */
export function checkTranslationFile(
  entries: Record<string, TranslationEntry>,
  bank: readonly TranslationSource[],
  requireComplete: boolean,
  glossary: readonly string[],
): string[] {
  const errors: string[] = []
  const byId = new Map(bank.map((q) => [q.id, q]))
  for (const [id, entry] of Object.entries(entries)) {
    const q = byId.get(id)
    if (!q) {
      errors.push(`${id}: translation key does not match any question id`)
      continue
    }
    errors.push(...checkTranslationEntry(q, entry, glossary))
  }
  if (requireComplete) {
    for (const q of bank) {
      if (!(q.id in entries)) errors.push(`${q.id}: translation is missing but the domain is marked complete`)
    }
  }
  return errors
}
