/**
 * Export one translation batch.
 *   npm run translate:extract -- T1
 *   npm run translate:extract -- 1 1 55          (domain, from, to; ids like d1-0055 also accepted)
 *   add --force to overwrite an existing <batch>.json work file
 *
 * Writes to scripts/out/translate/:
 *   <batch>.source.json  read-only reference: English fields, question text/options, glossary terms per question
 *   <batch>.json         work file to fill in (empty strings); feed it to translate:merge
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { sourceHash } from './lib/translation'
import { WORK_DIR, glossaryHits, idOf, loadBank, loadGlossary, resolveBatch } from './lib/translateBatch'

const args = process.argv.slice(2)
const force = args.includes('--force')
const batch = resolveBatch(args.filter((a) => a !== '--force'))
const glossary = loadGlossary()
const lo = idOf(batch.domain, batch.from)
const hi = idOf(batch.domain, batch.to)
const questions = loadBank(batch.domain).filter((q) => q.id >= lo && q.id <= hi)
if (questions.length === 0) throw new Error(`No questions found for ${lo}..${hi}`)

const source = {
  batch: batch.name,
  domain: batch.domain,
  range: [lo, hi],
  instructions:
    'Translate explanation, optionExplanations and keyConcept into clear Bahasa Indonesia for beginners. Keep glossaryTerms exactly as written (English). Do not change ids or option keys. question/options are context only.',
  questions: questions.map((q) => {
    const terms = glossaryHits(
      [q.explanation, q.keyConcept, ...Object.values(q.optionExplanations)],
      glossary,
    )
    return {
      id: q.id,
      sourceHash: sourceHash(q),
      question: q.question,
      options: Object.fromEntries(q.options.map((o) => [o.id, o.text])),
      correctOptionIds: q.correctOptionIds,
      explanation: q.explanation,
      optionExplanations: q.optionExplanations,
      keyConcept: q.keyConcept,
      glossaryTerms: terms,
    }
  }),
}

const work = Object.fromEntries(
  questions.map((q) => [
    q.id,
    {
      explanation: '',
      optionExplanations: Object.fromEntries(Object.keys(q.optionExplanations).sort().map((k) => [k, ''])),
      keyConcept: '',
    },
  ]),
)

mkdirSync(WORK_DIR, { recursive: true })
const sourcePath = resolve(WORK_DIR, `${batch.name}.source.json`)
const workPath = resolve(WORK_DIR, `${batch.name}.json`)
writeFileSync(sourcePath, JSON.stringify(source, null, 2) + '\n')
if (existsSync(workPath) && !force) {
  console.log(`Kept existing work file (use --force to overwrite): ${workPath}`)
} else {
  writeFileSync(workPath, JSON.stringify(work, null, 2) + '\n')
  console.log(`Wrote work file:   ${workPath}`)
}
console.log(`Wrote source file: ${sourcePath}`)
console.log(`${questions.length} questions (${lo}..${hi}), ${new Set(source.questions.flatMap((q) => q.glossaryTerms)).size} distinct glossary terms`)
