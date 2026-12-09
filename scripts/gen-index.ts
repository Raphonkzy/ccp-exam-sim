// npm run gen:index - writes src/data/questionIndex.json from the question bank.
import { writeFileSync } from 'node:fs'
import { ROOT, readJson } from './lib/common'
import { buildIndex, loadBank, serializeIndex } from './lib/index'

const index = buildIndex(loadBank(ROOT, readJson))
const text = serializeIndex(index)
writeFileSync(`${ROOT}/src/data/questionIndex.json`, text)
console.log(`Wrote src/data/questionIndex.json: ${index.total} questions, ${Buffer.byteLength(text)} bytes.`)
