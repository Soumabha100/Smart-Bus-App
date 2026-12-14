import { useEffect, useRef, useState } from 'react'
import { animate, useReducedMotion } from 'framer-motion'
import { ADMIN_EASE } from './adminMotionConfig'

/**
 * Smoothly animates integer telemetry numbers using Framer Motion.
 * Respects prefers-reduced-motion automatically.
 */
export function AnimatedCounter({ value, duration = 0.65 }: { value: number; duration?: number }) {
  const prefersReduced = useReducedMotion()
  const [display, setDisplay] = useState(value)
  const prevValueRef = useRef(0)

  useEffect(() => {
    if (prefersReduced) {
      prevValueRef.current = value
      return
    }
    const startVal = prevValueRef.current
    const controls = animate(startVal, value, {
      duration,
      ease: ADMIN_EASE,
      onUpdate: (latest) => setDisplay(Math.round(latest)),
      onComplete: () => {
        prevValueRef.current = value
      },
    })
    return () => controls.stop()
  }, [value, duration, prefersReduced])

  const shown = prefersReduced ? value : display
  return <span className="tabular-nums">{shown.toLocaleString('en-IN')}</span>
}
