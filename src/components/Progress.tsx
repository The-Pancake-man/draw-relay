import { Avatar } from '../art/Mascots'
import { useCountdown, useStarted } from '../hooks/useCountdown'
import type { RoomView } from '../lib/api'

export function Timer({ view }: { view: RoomView }) {
  const left = useCountdown(view)
  const started = useStarted(view)
  if (left === null) return null
  const text = !started ? '預備' : left > 0 ? left : '收卷'
  return (
    <span className={started && left <= 10 ? 'timer urgent' : 'timer'} role="timer">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <path d="M36 84l-6 11M64 84l6 11" />
        <path className="bell" d="M14 34a17 15 0 0 1 26-18zM86 34a17 15 0 0 0-26-18z" />
        <circle className="body" cx="50" cy="52" r="39" />
        <circle className="face" cx="50" cy="52" r="31" />
      </svg>
      <b className={typeof text === 'string' ? 'word' : ''}>{text}</b>
    </span>
  )
}

export function phaseTitle(view: RoomView): string {
  const nth = view.chain ? `第 ${view.chain.index + 1} / ${view.chain.total} 題` : ''
  switch (view.phase) {
    case 'prompt': return '出題中'
    case 'drawing': return `畫圖第 ${view.round} / ${view.rounds} 輪`
    case 'guessing': return `${nth}，猜猜看`
    case 'reviewing': return `${nth}，${view.review?.mode === 'rejudge' ? '重判' : '公審'}`
    case 'summary': return `${nth}，本題總覽`
    case 'replay': return `${nth}，${view.replay ? '進化史' : '目前排名'}`
    case 'finished': return '抽禮物順序'
    default: return ''
  }
}

/** 誰交了、還在等誰 */
export function DoneList({ view }: { view: RoomView }) {
  const waiting = view.players.filter((p) => p.in_turn)
  return (
    <>
      <p>已交 {waiting.filter((p) => p.done).length} / {waiting.length}</p>
      <ul className="players">
        {waiting.map((p) => (
          <li key={p.id} className={p.done ? 'done' : 'waiting'}><Avatar id={p.id} avatar={p.avatar} />{p.nickname}{p.done && <i>✓</i>}</li>
        ))}
      </ul>
    </>
  )
}
