import { useEffect, useState, useSyncExternalStore } from 'react'
import type { RoomView } from '../lib/api'
import { audioReady, onAudioChange, playSample, scheduleTicks } from '../lib/tick'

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
  return (
    <p className="tick-sound">
      倒數滴答聲：{!on ? '關' : ready ? '開' : '點一下畫面就會開啟'}
      <button className="link" onClick={toggle}>{on ? '關閉' : '開啟'}</button>
      {on && <button className="link" onClick={() => playSample()}>試聽</button>}
    </p>
  )
}
