import { useEffect, useRef, useState } from 'react'
import type { RoomView } from '../lib/api'

const msLeft = (view: RoomView) =>
  view.phase_deadline ? Date.parse(view.phase_deadline) - (Date.now() + view.clock_offset) : null

/** 剩餘秒數，沒有時限時是 null */
export function useCountdown(view: RoomView): number | null {
  const [, tick] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 250)
    return () => clearInterval(timer)
  }, [])
  const ms = msLeft(view)
  return ms === null ? null : Math.max(0, Math.ceil(ms / 1000))
}

/** 時間到時執行一次。裁判延長或提早截止時會自動重新計時。 */
export function useOnDeadline(view: RoomView, fn: () => void) {
  const latest = useRef(fn)
  latest.current = fn
  const offset = useRef(view.clock_offset)
  offset.current = view.clock_offset
  useEffect(() => {
    if (!view.phase_deadline) return
    const wait = Date.parse(view.phase_deadline) - (Date.now() + offset.current)
    const timer = setTimeout(() => latest.current(), Math.max(0, wait))
    return () => clearTimeout(timer)
  }, [view.phase_deadline])
}

/** 倒數「預備」結束了沒。全場依伺服器時間同時開始。 */
export function useStarted(view: RoomView): boolean {
  const ms = view.phase_starts_at
    ? Date.parse(view.phase_starts_at) - (Date.now() + view.clock_offset) : 0
  const [, tick] = useState(0)
  useEffect(() => {
    if (ms <= 0) return
    const timer = setTimeout(() => tick((n) => n + 1), ms + 5)
    return () => clearTimeout(timer)
  })
  return ms <= 0
}
