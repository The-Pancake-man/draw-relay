import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ClockFriend } from '../art/Mascots'
import type { RoomView } from '../lib/api'
import { audioReady, onAudioChange, playSample, SAMPLE_MS, scheduleTicks } from '../lib/tick'

const KEY = 'draw-relay:tick'
function savedOn() {
  try {
    return localStorage.getItem(KEY) !== 'off'
  } catch {
    return true
  }
}

/** 裁判頁的滴答聲開關。出題、畫圖、猜題的最後 10 秒都會響。 */
export function TickSound({ view }: { view: RoomView }) {
  const [on, setOn] = useState(savedOn)
  const [playing, setPlaying] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const ready = useSyncExternalStore(onAudioChange, audioReady)
  const { phase_deadline: deadline, clock_offset: offset } = view

  // 提早交齊、延長或收卷時 deadline 會變，舊的聲音就會取消重排
  useEffect(() => {
    if (!on || !ready || !deadline) return
    return scheduleTicks(Date.parse(deadline) - (Date.now() + offset))
    // offset 每次更新只差幾毫秒，不需要為它重排
  }, [on, ready, deadline])

  const toggle = () => {
    setOn(!on)
    try {
      localStorage.setItem(KEY, on ? 'off' : 'on')
    } catch {
      // 記不住也沒關係
    }
  }
  const sample = () => {
    void playSample()
    setPlaying(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setPlaying(false), SAMPLE_MS)
  }

  return (
    <div className={on ? 'tick-sound on' : 'tick-sound'}>
      <ClockFriend className={playing ? 'ticking' : ''} color={on ? '#ff7a6b' : '#d3d9e0'} />
      <span className="tick-label">
        倒數滴答聲
        <small>{!on ? '已關閉' : ready ? '最後 10 秒會響' : '點一下畫面啟用'}</small>
      </span>
      <button className="switch" role="switch" aria-checked={on} aria-label="倒數滴答聲" onClick={toggle}><i /></button>
      <button className={playing ? 'sample playing' : 'sample'} disabled={!on} onClick={sample}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path className="cone" d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
          <path className="wave" d="M15.5 9q2.5 3 0 6" /><path className="wave" d="M18.5 6.5q4.5 5.5 0 11" />
        </svg>
        試聽
      </button>
    </div>
  )
}
