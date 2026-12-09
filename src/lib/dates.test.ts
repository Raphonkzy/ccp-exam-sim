import { describe, expect, it } from 'vitest'
import { addDays, dayToString, dayToYmd, daysBetween, localDay } from './dates'

const NY = 'America/New_York'
const JKT = 'Asia/Jakarta'

describe('dates', () => {
  it('localDay uses the local calendar date of the given zone', () => {
    const ts = Date.UTC(2024, 0, 1, 20, 0, 0) // 2024-01-02 03:00 in Jakarta
    expect(dayToString(localDay(ts, JKT))).toBe('2024-01-02')
    expect(dayToString(localDay(ts, NY))).toBe('2024-01-01')
  })

  it('handles the 23-hour spring-forward day in New York', () => {
    const before = Date.UTC(2024, 2, 10, 6, 0) // Mar 10 01:00 EST
    const after = Date.UTC(2024, 2, 11, 4, 30) // Mar 11 00:30 EDT
    expect(dayToString(localDay(before, NY))).toBe('2024-03-10')
    expect(dayToString(localDay(after, NY))).toBe('2024-03-11')
    expect(daysBetween(localDay(before, NY), localDay(after, NY))).toBe(1)
  })

  it('handles the 25-hour fall-back day in New York', () => {
    const early = Date.UTC(2024, 10, 3, 4, 30) // Nov 3 00:30 EDT
    const late = Date.UTC(2024, 10, 4, 4, 59) // Nov 3 23:59 EST
    expect(localDay(early, NY)).toBe(localDay(late, NY))
    expect(dayToString(localDay(late + 120_000, NY))).toBe('2024-11-04')
  })

  it('crosses year boundaries and leap days exactly', () => {
    const dec31 = localDay(Date.UTC(2023, 11, 31, 12), JKT)
    expect(dayToString(addDays(dec31, 1))).toBe('2024-01-01')
    expect(dayToString(addDays(dec31, -365))).toBe('2022-12-31')
    expect(dayToString(addDays(localDay(Date.UTC(2024, 1, 28, 12), JKT), 1))).toBe('2024-02-29')
    expect(daysBetween(dec31, addDays(dec31, 366))).toBe(366)
    expect(daysBetween(addDays(dec31, 5), dec31)).toBe(-5)
  })

  it('dayToYmd inverts localDay', () => {
    expect(dayToYmd(localDay(Date.UTC(2025, 5, 15, 12), JKT))).toEqual({ y: 2025, m: 6, d: 15 })
  })

  it('defaults to the device time zone', () => {
    const ts = Date.UTC(2024, 5, 15, 12)
    expect(localDay(ts)).toBe(localDay(ts, Intl.DateTimeFormat().resolvedOptions().timeZone))
  })
})
