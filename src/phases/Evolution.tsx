import { useEffect, useState } from 'react'
import { Drawing } from '../components/Drawing'
import type { RoomView } from '../lib/api'

const AUTO_MS = 3500 // 自動播放時每張停留多久

/** 現在播到第幾格。自動播放由伺服器時間推算，全場畫面會同步。 */
export function useReplayStep(view: RoomView): number {
  const replay = view.replay
  const last = replay?.frames.length ?? 0
  const elapsed = replay?.auto && view.phase_starts_at
    ? Math.max(0, Date.now() + view.clock_offset - Date.parse(view.phase_starts_at)) : 0
  const step = Math.min(last, (replay?.step ?? 0) + Math.floor(elapsed / AUTO_MS))
  const running = !!replay?.auto && step < last
  const [, tick] = useState(0)
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => tick((n) => n + 1), 200)
    return () => clearInterval(timer)
  }, [running])
  return step
}

/** 進化史：原題目 → 圖 1 → … → 圖 5，附上每一棒的畫師 */
export function Evolution({ view }: { view: RoomView }) {
  const step = useReplayStep(view)
  const { frames } = view.replay!
  const chain = view.chain!
  const frame = step > 0 ? frames[step - 1]! : null
  return (
    <div className="evolution">
      <p className="caption">
        {frame ? <>第 {frame.round} 棒，<b>{frame.artist}</b></> : <>原題目，<b>{chain.owner}</b> 出題</>}
      </p>
      {/* 全部先掛上來下載好，換張時才不會閃一下 */}
      <div className="frames">
        <div className="frame title-frame" hidden={step !== 0}><p>{chain.prompt}</p></div>
        {frames.map((f, i) => (
          <div key={f.round} className="frame" hidden={step !== i + 1}>
            {f.image_path
              ? <Drawing path={f.image_path} alt={`第 ${f.round} 棒，${f.artist} 畫的圖`} />
              : <p>這一棒沒有畫出來，下一棒看的是更前面的圖</p>}
          </div>
        ))}
      </div>
      <ol className="strip" aria-hidden="true">
        <li className={step === 0 ? 'now' : ''}>題</li>
        {frames.map((f, i) => (
          <li key={f.round} className={step === i + 1 ? 'now' : ''}>
            {i < step && f.image_path ? <Drawing path={f.image_path} alt="" /> : f.round}
          </li>
        ))}
      </ol>
      {step > 0 && <p className="caption">原題目：<b>{chain.prompt}</b></p>}
    </div>
  )
}

