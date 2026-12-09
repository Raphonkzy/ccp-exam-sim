import { useEffect, useState } from 'react'

/** Returns remaining seconds until `deadline` (ms epoch), ticking every second. Fires onExpire once. */
export function useCountdown(deadline: number | null, onExpire: () => void): number {
  const calc = () => (deadline === null ? 0 : Math.max(0, Math.ceil((deadline - Date.now()) / 1000)))
  const [left, setLeft] = useState(calc)

  useEffect(() => {
    if (deadline === null) return
    let fired = false
    const tick = () => {
      const v = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
      setLeft(v)
      if (v === 0 && !fired) { fired = true; onExpire() }
    }
    tick()
    const h = window.setInterval(tick, 1000)
    return () => window.clearInterval(h)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deadline])

  return left
}
