import { useEffect, useRef, useState } from 'react'

export const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3)
const played = new Set<string>()

/**
 * A number that rolls to its new value. The first time `key` shows in this app session it rolls up from zero;
 * after that it only moves when the value changes, so coming back to a screen never replays the entrance.
 */
export function useRollingNumber(key: string, target: number, ms = 650) {
  const first = !played.has(key) && !reducedMotion()
  const [value, setValue] = useState(first ? 0 : target)
  const from = useRef(first ? 0 : target)

  useEffect(() => {
    played.add(key)
    if (reducedMotion() || from.current === target) {
      from.current = target
      setValue(target)
      return
    }
    const start = performance.now()
    const a = from.current
    let raf = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / ms)
      const v = a + (target - a) * easeOut(t)
      from.current = v
      setValue(v)
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [key, target, ms])

  return value
}
