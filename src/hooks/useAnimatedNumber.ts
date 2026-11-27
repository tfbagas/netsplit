import { useEffect, useRef, useState } from 'react'

/**
 * Smoothly interpolates numeric values using requestAnimationFrame (ease-out-cubic).
 * Respects prefers-reduced-motion and pairs with tabular-nums to prevent layout shift.
 */
export function useAnimatedNumber(target: number, durationMs = 260): number {
  const [display, setDisplay] = useState(target)
  const previousRef = useRef(target)

  const prefersReduced =
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)

  useEffect(() => {
    if (prefersReduced || durationMs <= 0) {
      previousRef.current = target
      return
    }

    const startValue = previousRef.current
    if (startValue === target) return

    let rafId = 0
    const startTime = performance.now()
    const delta = target - startValue

    const step = (now: number) => {
      const elapsed = now - startTime
      const t = Math.min(1, elapsed / durationMs)
      const eased = 1 - Math.pow(1 - t, 3)
      const current = Math.round(startValue + delta * eased)
      setDisplay(current)

      if (t < 1) {
        rafId = window.requestAnimationFrame(step)
      } else {
        previousRef.current = target
        setDisplay(target)
      }
    }

    rafId = window.requestAnimationFrame(step)
    return () => {
      window.cancelAnimationFrame(rafId)
      previousRef.current = target
    }
  }, [target, durationMs, prefersReduced])

  return prefersReduced || durationMs <= 0 ? target : display
}
