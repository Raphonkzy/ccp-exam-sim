/**
 * Bundle size gate. Run after `npm run build`.
 *
 * Main_Chunk = the module script referenced by dist/index.html.
 * Limits: 460,800 bytes raw (450 KB) and 143,360 bytes gzip (140 KB).
 * Exits 1 when the Main_Chunk exceeds either limit.
 *
 * Use `--report` to print sizes and always exit 0.
 *
 * Baseline (before lazy loading, task 1.1): Main_Chunk 2,264,777 bytes raw,
 * 515,083 bytes gzip.
 *
 * Final sizes (task 4.4, raw / gzip bytes):
 *   Main_Chunk  index-*.js  385,883 / 113,908  (headroom 74,917 raw, 29,452 gzip)
 *   Domain_Chunk d1         265,869 /  56,839
 *   Domain_Chunk d2         514,132 / 109,352
 *   Domain_Chunk d3         621,643 / 137,192
 *   Domain_Chunk d4         370,727 /  80,431
 * Before the extra route splitting the Main_Chunk was 457,984 / 127,990.
 * Lazy routes: PracticeSetup, PracticeSession, ExamIntro, ExamRun, Results,
 * History, MistakeBank, Browse, Settings, DevDashboard, DevReview.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { join, basename } from 'node:path'
import { evaluateBundle, MAIN_CHUNK_LIMITS } from './lib/bundle.ts'

const dist = join(process.cwd(), 'dist')
const assets = join(dist, 'assets')
const reportOnly = process.argv.includes('--report')

const fmt = (n: number) => n.toLocaleString('en-US').padStart(10)
const measure = (file: string) => {
  const buf = readFileSync(file)
  return { raw: buf.length, gzip: gzipSync(buf).length }
}

let html: string
try {
  html = readFileSync(join(dist, 'index.html'), 'utf8')
} catch {
  console.error('dist/index.html not found. Run `npm run build` first.')
  process.exit(1)
}

const m = html.match(/<script[^>]*type="module"[^>]*src="([^"]+)"/)
  ?? html.match(/<script[^>]*src="([^"]+)"[^>]*type="module"/)
if (!m) {
  console.error('Main_Chunk script not found in dist/index.html.')
  process.exit(1)
}
const mainName = basename(m[1])

console.log('Chunks in dist/assets (raw / gzip bytes):')
for (const f of readdirSync(assets).sort()) {
  const p = join(assets, f)
  if (!statSync(p).isFile() || !f.endsWith('.js')) continue
  const s = measure(p)
  console.log(`  ${f === mainName ? '*' : ' '} ${f.padEnd(40)} ${fmt(s.raw)} ${fmt(s.gzip)}`)
}

const main = measure(join(assets, mainName))
console.log(`\nMain_Chunk ${mainName}: raw ${main.raw}, gzip ${main.gzip}`)
console.log(`Limits: raw ${MAIN_CHUNK_LIMITS.maxRaw}, gzip ${MAIN_CHUNK_LIMITS.maxGzip}`)

const verdict = evaluateBundle(main, MAIN_CHUNK_LIMITS)
if (verdict.ok) {
  console.log('OK: Main_Chunk within budget.')
} else {
  for (const v of verdict.violations) console.error(`FAIL: ${v}`)
  if (reportOnly) console.log('(--report: exiting 0)')
  else process.exit(1)
}
