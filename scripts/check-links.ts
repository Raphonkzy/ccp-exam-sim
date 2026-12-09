// npm run check:links [-- --questions=N|all] [-- --concurrency=N] [-- --timeout=MS]
// Network-dependent and manual: NOT part of `npm run validate`.
// Checks sources[].url of every Comparison_Card plus sourceUrl of a sample of questions
// (default 10 unique URLs; --questions=all checks every one, --questions=0 skips them).
// Exit 1 when any link is broken (4xx except 403, 5xx, timeout, network error, redirect loop).
// 403 is reported as a warning because AWS bot protection often blocks scripted requests.
import { existsSync, readdirSync } from 'node:fs'
import { ROOT, readJson } from './lib/common'

type Status = 'OK' | 'REDIRECT' | 'WARN' | 'BROKEN'
interface Result { url: string; status: Status; detail: string; origins: string[] }

const arg = (name: string, fallback: string): string => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`))
  return hit ? hit.slice(name.length + 3) : fallback
}
const CONCURRENCY = Math.max(1, Number(arg('concurrency', '5')) || 5)
const TIMEOUT_MS = Math.max(1000, Number(arg('timeout', '10000')) || 10000)
const QUESTIONS = arg('questions', '10')
const MAX_HOPS = 5

const isAwsHost = (u: URL): boolean => u.hostname === 'aws.amazon.com' || u.hostname.endsWith('.aws.amazon.com')

function listJson(dir: string): string[] {
  return existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')).sort() : []
}

function collect(): Map<string, string[]> {
  const urls = new Map<string, string[]>()
  const add = (url: unknown, origin: string): void => {
    if (typeof url !== 'string' || !url) return
    const list = urls.get(url) ?? []
    list.push(origin)
    urls.set(url, list)
  }

  const cardDir = `${ROOT}/src/data/comparisons`
  for (const f of listJson(cardDir)) {
    let cards: unknown
    try {
      cards = readJson<unknown>(`${cardDir}/${f}`)
    } catch (e) {
      console.warn(`WARN  cannot parse ${f}: ${(e as Error).message}`)
      continue
    }
    if (!Array.isArray(cards)) continue
    for (const card of cards as Array<{ id?: string; sources?: Array<{ url?: string }> }>) {
      for (const s of card?.sources ?? []) add(s?.url, `${f}:${card.id ?? '?'}`)
    }
  }

  if (QUESTIONS !== '0') {
    const qUrls = new Map<string, string[]>()
    const qDir = `${ROOT}/src/data/questions`
    for (const f of listJson(qDir)) {
      let qs: unknown
      try {
        qs = readJson<unknown>(`${qDir}/${f}`)
      } catch {
        continue
      }
      if (!Array.isArray(qs)) continue
      for (const q of qs as Array<{ id?: string; sourceUrl?: string }>) {
        if (typeof q?.sourceUrl !== 'string' || !q.sourceUrl) continue
        const list = qUrls.get(q.sourceUrl) ?? []
        list.push(q.id ?? '?')
        qUrls.set(q.sourceUrl, list)
      }
    }
    const all = [...qUrls.entries()].sort(([a], [b]) => a.localeCompare(b))
    const n = QUESTIONS === 'all' ? all.length : Math.max(0, Number(QUESTIONS) || 10)
    // Evenly spaced deterministic sample.
    const step = n > 0 ? all.length / Math.min(n, all.length) : 0
    const picked = n >= all.length ? all : Array.from({ length: n }, (_, i) => all[Math.floor(i * step)])
    for (const [url, ids] of picked) for (const id of ids.slice(0, 3)) add(url, `question:${id}`)
  }
  return urls
}

async function request(url: string, method: 'HEAD' | 'GET'): Promise<Response> {
  return fetch(url, {
    method,
    redirect: 'manual',
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { 'user-agent': 'ccp-link-checker/1.0 (+manual check)', accept: 'text/html,*/*' },
  })
}

async function check(url: string, origins: string[]): Promise<Result> {
  let current = url
  try {
    for (let hop = 0; hop <= MAX_HOPS; hop++) {
      let res = await request(current, 'HEAD')
      if (res.status === 405 || res.status === 501) res = await request(current, 'GET')
      const s = res.status
      if (s >= 300 && s < 400 && res.headers.get('location')) {
        const next = new URL(res.headers.get('location') as string, current)
        if (!isAwsHost(next)) {
          return { url, status: 'REDIRECT', detail: `redirected-to external ${next.href} (not followed)`, origins }
        }
        current = next.href
        continue
      }
      if (s >= 200 && s < 300) {
        return current === url
          ? { url, status: 'OK', detail: String(s), origins }
          : { url, status: 'REDIRECT', detail: `${s} redirected-to ${current}`, origins }
      }
      if (s === 403) return { url, status: 'WARN', detail: '403 (likely bot protection, not treated as failure)', origins }
      if (s >= 400 && s < 500) return { url, status: 'BROKEN', detail: `${s} client error`, origins }
      if (s >= 500) return { url, status: 'BROKEN', detail: `${s} server error`, origins }
      return { url, status: 'BROKEN', detail: `unexpected status ${s}`, origins }
    }
    return { url, status: 'BROKEN', detail: `more than ${MAX_HOPS} redirects`, origins }
  } catch (e) {
    const err = e as Error
    const timedOut = err.name === 'TimeoutError' || err.name === 'AbortError'
    return { url, status: 'BROKEN', detail: timedOut ? `timeout after ${TIMEOUT_MS}ms` : `network error: ${err.message}`, origins }
  }
}

async function main(): Promise<void> {
  const urls = collect()
  if (urls.size === 0) {
    console.log('No source URLs found (comparison files empty or missing). Nothing to check.')
    return
  }
  console.log(`Checking ${urls.size} unique URL(s), concurrency ${CONCURRENCY}, timeout ${TIMEOUT_MS}ms`)
  const queue = [...urls.entries()]
  const results: Result[] = []
  const workers = Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      const r = await check(item[0], item[1])
      results.push(r)
      const tag = { OK: 'OK   ', REDIRECT: 'REDIR', WARN: 'WARN ', BROKEN: 'FAIL ' }[r.status]
      console.log(`${tag} ${r.detail}  ${r.url}  [${r.origins.slice(0, 3).join(', ')}]`)
    }
  })
  await Promise.all(workers)

  const count = (s: Status): number => results.filter((r) => r.status === s).length
  console.log(`\nOK: ${count('OK')}  redirected: ${count('REDIRECT')}  warnings (403): ${count('WARN')}  broken: ${count('BROKEN')}`)
  if (count('WARN') > 0) console.log('Note: 403 responses are warnings only (AWS bot protection); verify those links in a browser.')
  if (count('BROKEN') > 0) process.exitCode = 1
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
