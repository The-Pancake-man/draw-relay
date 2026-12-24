import { useCountdown } from '../hooks/useCountdown'
import type { RoomView } from '../lib/api'

export function Timer({ view }: { view: RoomView }) {
  const left = useCountdown(view)
  if (left === null) return null
  return (
    <span className={left <= 10 ? 'timer urgent' : 'timer'} role="timer">
      {left > 0 ? left : '收卷中'}
    </span>
  )
}

export const phaseTitle = (view: RoomView) =>
  view.phase === 'prompt' ? '出題中'
    : view.phase === 'drawing' ? `畫圖第 ${view.round} / ${view.rounds} 輪`
      : '5 輪接龍完成'

/** 誰交了、還在等誰 */
export function DoneList({ view }: { view: RoomView }) {
  const active = view.players.filter((p) => p.active)
  return (
    <>
      <p>已交 {active.filter((p) => p.done).length} / {active.length}</p>
      <ul className="players">
        {active.map((p) => (
          <li key={p.id} className={p.done ? 'done' : 'waiting'}>{p.done ? '✓ ' : ''}{p.nickname}</li>
        ))}
      </ul>
    </>
  )
}
