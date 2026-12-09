export interface BundleSizes {
  raw: number
  gzip: number
}

export interface BundleLimits {
  maxRaw: number
  maxGzip: number
}

export interface BundleVerdict {
  ok: boolean
  violations: string[]
}

export const MAIN_CHUNK_LIMITS: BundleLimits = { maxRaw: 460_800, maxGzip: 143_360 }

/** Pure check: does the main chunk fit inside the limits? */
export function evaluateBundle(sizes: BundleSizes, limits: BundleLimits): BundleVerdict {
  const violations: string[] = []
  if (sizes.raw > limits.maxRaw) {
    violations.push(`raw ${sizes.raw} > ${limits.maxRaw} (over by ${sizes.raw - limits.maxRaw})`)
  }
  if (sizes.gzip > limits.maxGzip) {
    violations.push(`gzip ${sizes.gzip} > ${limits.maxGzip} (over by ${sizes.gzip - limits.maxGzip})`)
  }
  return { ok: violations.length === 0, violations }
}
