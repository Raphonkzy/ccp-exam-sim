import { describe, expect, it } from 'vitest'
import { dayToString, localDay } from './dates'
import { questionIndex } from './questionIndex'
import { defaultData } from './storage'
import { dueItems, flashSchedule, nextDueDay, questionSchedule, replay, type SrsEvent } from './srs'

const TZ = 'UTC'
const at = (day: number, hour = 12) => Date.UTC(2024, 0, day, hour)
const day = (n: number) => localDay(at(n), TZ)
const wrong = (d: number, h = 12): SrsEvent => ({ ts: at(d, h), ok: false })
const right = (d: number, h = 12): SrsEvent => ({ ts: at(d, h), ok: true })

describe('replay', () => {
  it('never wrong -> none', () => {
    expect(replay([], TZ).status).toBe('none')
    expect(replay([right(1), right(2)], TZ)).toEqual({ status: 'none', step: 0, dueDay: null, lastDay: null })
  })

  it('wrong -> step 1 due tomorrow', () => {
    expect(replay([wrong(1)], TZ)).toEqual({ status: 'scheduled', step: 1, dueDay: day(2), lastDay: day(1) })
  })

  it('correct on the due day -> step 2 due +3', () => {
    const s = replay([wrong(1), right(2)], TZ)
    expect(s).toMatchObject({ status: 'scheduled', step: 2, dueDay: day(5) })
  })

  it('correct after the due day is measured from the answer day', () => {
    expect(replay([wrong(1), right(10)], TZ)).toMatchObject({ step: 2, dueDay: day(13) })
  })

  it('early correct does not advance', () => {
    const s = replay([wrong(1), right(1, 20)], TZ)
    expect(s).toMatchObject({ step: 1, dueDay: day(2), lastDay: day(1) })
    const s2 = replay([wrong(1), right(2), right(3)], TZ)
    expect(s2).toMatchObject({ step: 2, dueDay: day(5) })
  })

  it('wrong at any step resets to step 1', () => {
    const s = replay([wrong(1), right(2), right(5), wrong(12)], TZ)
    expect(s).toMatchObject({ step: 1, dueDay: day(13), lastDay: day(12) })
  })

  it('walks 1 -> 3 -> 7 -> 21 days, then learned', () => {
    const steps = [wrong(1), right(2), right(5), right(12)]
    expect(replay(steps, TZ)).toMatchObject({ status: 'scheduled', step: 4, dueDay: day(33) })
    expect(replay([...steps, right(33)], TZ)).toEqual({
      status: 'learned',
      step: 4,
      dueDay: null,
      lastDay: day(33),
    })
  })

  it('learned item answered wrong re-enters at step 1', () => {
    const s = replay([wrong(1), right(2), right(5), right(12), right(33), wrong(40)], TZ)
    expect(s).toMatchObject({ status: 'scheduled', step: 1, dueDay: day(41) })
  })

  it('correct while learned changes nothing', () => {
    const base = [wrong(1), right(2), right(5), right(12), right(33)]
    expect(replay([...base, right(40)], TZ)).toEqual(replay(base, TZ))
  })

  it('equal ts keep input order', () => {
    expect(replay([right(1), wrong(1)], TZ).status).toBe('scheduled')
    expect(replay([wrong(1), right(1)], TZ)).toMatchObject({ step: 1, dueDay: day(2) })
  })

  it('does not depend on input order for distinct ts', () => {
    const evs = [wrong(1), right(2), right(5)]
    expect(replay([...evs].reverse(), TZ)).toEqual(replay(evs, TZ))
  })

  it('uses local days of the given zone', () => {
    // 2024-01-01 23:30 UTC is already Jan 2 in Tokyo.
    const ts = Date.UTC(2024, 0, 1, 23, 30)
    expect(replay([{ ts, ok: false }], 'Asia/Tokyo').lastDay).toBe(localDay(ts, 'Asia/Tokyo'))
    expect(dayToString(replay([{ ts, ok: false }], 'Asia/Tokyo').lastDay!)).toBe('2024-01-02')
  })
})

describe('questionSchedule / flashSchedule / dueItems', () => {
  const [a, b, c] = questionIndex.map((e) => e.id)
  const now = at(10)

  function rec(ts: number, correct: boolean, mode: 'practice' | 'exam' = 'practice') {
    return { ts, selected: ['A'], correct, mode }
  }

  it('lists only scheduled, indexed questions; mode does not matter', () => {
    const data = defaultData()
    data.answers[a] = [rec(at(8), false, 'exam')]
    data.answers[b] = [rec(at(8), true)]
    data.answers.ZZZ_UNKNOWN = [rec(at(8), false)]
    const s = questionSchedule(data, now, TZ)
    expect([...s.keys()]).toEqual([a])
    expect(s.get(a)).toMatchObject({ step: 1, dueDay: day(9) })
  })

  it('learned items leave the schedule', () => {
    const data = defaultData()
    data.answers[a] = [
      rec(at(1), false),
      rec(at(2), true),
      rec(at(5), true),
      rec(at(12), true),
      rec(at(33), true),
    ]
    expect(questionSchedule(data, at(40), TZ).size).toBe(0)
  })

  it('ignores records more than 5 minutes in the future', () => {
    const data = defaultData()
    data.answers[a] = [rec(now + 3_600_000, false)]
    expect(questionSchedule(data, now, TZ).size).toBe(0)
  })

  it('flash schedule is separate and uses knew', () => {
    const data = defaultData()
    data.flashReviews[a] = [{ ts: at(8), knew: false }]
    data.answers[b] = [rec(at(8), false)]
    expect([...flashSchedule(data, now, TZ).keys()]).toEqual([a])
    expect([...questionSchedule(data, now, TZ).keys()]).toEqual([b])
  })

  it('due = dueDay <= today, most overdue first, ties by id', () => {
    const data = defaultData()
    data.answers[c] = [rec(at(5), false)] // due day 6 -> 4 overdue
    data.answers[b] = [rec(at(9), false)] // due today (10)
    data.answers[a] = [rec(at(10), false)] // due tomorrow, not due
    const sched = questionSchedule(data, now, TZ)
    const due = dueItems(sched, now, TZ)
    expect(due.map((d) => [d.id, d.overdueDays])).toEqual([
      [c, 4],
      [b, 0],
    ])
    expect(nextDueDay(sched)).toBe(day(6))
  })

  it('old wrong answers are immediately due', () => {
    const data = defaultData()
    data.answers[a] = [rec(at(1), false)]
    expect(dueItems(questionSchedule(data, at(30), TZ), at(30), TZ)).toHaveLength(1)
  })

  it('nextDueDay of an empty schedule is null', () => {
    expect(nextDueDay(new Map())).toBeNull()
  })
})
