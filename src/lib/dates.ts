const MS_PER_DAY = 86_400_000

/** Local calendar day as an integer: Date.UTC(y, m, d) / 86400000 of the local calendar date. */
export type Day = number

const formatters = new Map<string, Intl.DateTimeFormat>()

function formatterFor(tz: string | undefined): Intl.DateTimeFormat {
  const key = tz ?? ''
  let f = formatters.get(key)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      calendar: 'gregory',
      numberingSystem: 'latn',
    })
    formatters.set(key, f)
  }
  return f
}

/**
 * Local calendar day of a timestamp (ms) in `tz` (IANA name; default: device
 * time zone at call time). Based on the calendar date, never on subtracting
 * 86,400,000 ms, so 23h/25h DST days are handled.
 */
export function localDay(ts: number, tz?: string): Day {
  let y = 0
  let m = 0
  let d = 0
  for (const p of formatterFor(tz).formatToParts(new Date(ts))) {
    if (p.type === 'year') y = Number(p.value)
    else if (p.type === 'month') m = Number(p.value)
    else if (p.type === 'day') d = Number(p.value)
  }
  // Date.UTC maps years 0..99 to 1900..1999; setUTCFullYear avoids that.
  const dt = new Date(0)
  dt.setUTCFullYear(y, m - 1, d)
  return Math.round(dt.getTime() / MS_PER_DAY)
}

/** Exact: day + n calendar days (n may be negative). */
export function addDays(day: Day, n: number): Day {
  return day + n
}

/** Exact: number of calendar days from `from` to `to` (to - from). */
export function daysBetween(from: Day, to: Day): number {
  return to - from
}

/** Calendar date of a day number. */
export function dayToYmd(day: Day): { y: number; m: number; d: number } {
  const dt = new Date(day * MS_PER_DAY)
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() }
}

/** `YYYY-MM-DD` string of a day number. */
export function dayToString(day: Day): string {
  const { y, m, d } = dayToYmd(day)
  const p = (n: number, w: number) => String(n).padStart(w, '0')
  return `${p(y, 4)}-${p(m, 2)}-${p(d, 2)}`
}
