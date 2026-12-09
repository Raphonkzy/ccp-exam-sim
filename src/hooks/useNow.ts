import { useEffect, useState } from 'react'

/** Milliseconds from `now` until the next local midnight (DST-safe: uses calendar dates). */
export function msUntilNextLocalMidnight(now: number): number {
  const d = new Date(now)
  const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)
  return Math.max(1000, next.getTime() - now)
}

/**
 * Current time that stays correct across midnight. Refreshes at the next local
 * midnight and whenever the tab becomes visible or regains focus (timers are
 * throttled or paused while a tab is hidden or the device sleeps). `Date.now()`
 * is only called in the initializer and in effect callbacks, never during render.
 */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const refresh = () => {
      const t = Date.now()
      setNow(t)
      clearTimeout(timer)
      timer = setTimeout(refresh, msUntilNextLocalMidnight(t))
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    timer = setTimeout(refresh, msUntilNextLocalMidnight(Date.now()))
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', refresh)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', refresh)
    }
  }, [])

  return now
}
