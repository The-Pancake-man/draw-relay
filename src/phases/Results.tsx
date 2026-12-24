import type { ReactNode } from 'react'
import { Drawing } from '../components/Drawing'
import type { ResultRow, RoomView, Verdict } from '../lib/api'

export const VERDICT: Record<Verdict, string> = { correct: '對', half: '半對', wrong: '不對', skipped: '未作答' }
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} 秒`

/** 公審：全場同步，只顯示正在審的那一位。裁判的按鈕由 children 放進來。 */
export function ReviewStage({ view, children }: { view: RoomView; children?: ReactNode }) {
  const review = view.review!, chain = view.chain!
  return (
    <div className="stage">
      <Drawing path={chain.image_path} alt="最後一棒畫的圖" />
      <div>
        <p className="label">{chain.owner} 出的原題目</p>
        <p className="prompt">{chain.prompt}</p>
        <section className="answer" aria-live="polite">
          <p className="label">
            {review.mode === 'rejudge' ? '重判' : `第 ${review.index} / ${review.count} 位`}
            ，{review.nickname}，{seconds(review.elapsed_ms)}
          </p>
          <p className="answer-text">{review.answer}</p>
          {review.verdict && <p className="label">目前判定：{VERDICT[review.verdict]}</p>}
        </section>
        {children}
      </div>
    </div>
  )
}

/** 本題總覽 */
export function ResultTable({ view, action }: { view: RoomView; action?: (row: ResultRow) => ReactNode }) {
  const chain = view.chain!
  return (
    <>
      <p className="label">{chain.owner} 出的原題目</p>
      <p className="prompt">{chain.prompt}</p>
      <ul className="results">
        {view.results!.map((r) => (
          <li key={r.player_id} className={r.player_id === view.me?.id ? 'mine' : ''}>
            <span className={`verdict ${r.verdict}`}>{VERDICT[r.verdict]}</span>
            <span className="who">
              <b>{r.nickname}</b>
              <small>{r.answer ?? '沒有交答案'}{r.elapsed_ms !== null && `，${seconds(r.elapsed_ms)}`}</small>
            </span>
            {action?.(r)}
            <span className="points">{r.points > 0 ? `+${r.points}` : '0'}</span>
          </li>
        ))}
      </ul>
    </>
  )
}

/** 排名。總分相同就同名次。 */
export function Standings({ view }: { view: RoomView }) {
  return (
    <ol className="standings">
      {view.standings!.map((s) => (
        <li key={s.player_id} className={s.player_id === view.me?.id ? 'mine' : ''}>
          <span className="rank">{s.rank}</span>
          <span className="who"><b>{s.nickname}</b></span>
          <span className="points">{s.points} 分</span>
        </li>
      ))}
    </ol>
  )
}
