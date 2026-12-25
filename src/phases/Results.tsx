import { useEffect, useState, type ReactNode } from 'react'
import { Avatar } from '../art/Avatar'
import { PlayerAvatar, Who } from '../components/Who'
import { Drawing } from '../components/Drawing'
import type { ResultRow, RoomView, Verdict } from '../lib/api'

export const VERDICT: Record<Verdict, string> = { correct: '對', half: '半對', wrong: '不對', skipped: '未作答' }
/** 圈、三角、叉，跟考卷一樣 */
export function Mark({ verdict }: { verdict: Verdict }) {
  if (verdict === 'skipped') return null
  return (
    <svg className="mark" viewBox="0 0 24 24" aria-hidden="true">
      {verdict === 'correct' ? <circle cx="12" cy="12" r="8.5" />
        : verdict === 'half' ? <path d="M12 4l9 16H3z" /> : <path d="M5 5l14 14M19 5L5 19" />}
    </svg>
  )
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} 秒`

/** 公審：全場同步，只顯示正在審的那一位。裁判的按鈕由 children 放進來。 */
export function ReviewStage({ view, children }: { view: RoomView; children?: ReactNode }) {
  const review = view.review!, chain = view.chain!
  return (
    <div className="stage">
      <Drawing path={chain.image_path} alt="最後一棒畫的圖" />
      <div>
        <p className="label"><Who view={view} name={chain.owner} /> 出的原題目</p>
        <p className="prompt">{chain.prompt}</p>
        <div className="speaker">
        <PlayerAvatar view={view} name={review.nickname} />
        <section className="answer" aria-live="polite">
          <p className="label">
            {review.mode === 'rejudge' ? '重判' : `第 ${review.index} / ${review.count} 位`}
            ，<b>{review.nickname}</b>，{seconds(review.elapsed_ms)}
          </p>
          <p className="answer-text">{review.answer}</p>
          {review.verdict && <p className="label">目前判定：{VERDICT[review.verdict]}</p>}
        </section>
        </div>
        {children}
      </div>
    </div>
  )
}

const signed = (points: number) => (points > 0 ? `+${points}` : '0')

// 重判時總覽會先收起來，所以把上一次的結果記在外面，回來才能比對
const lastSeen = new Map<string, ResultRow[]>()

/** 重判後列出誰的判定或分數變了，沒有變化也會說 */
function useChanges(view: RoomView): string[] | null {
  const key = `${view.code}:${view.chain!.index}:${view.chain!.prompt}`
  const results = view.results!
  const [before] = useState(() => lastSeen.get(key))
  useEffect(() => { lastSeen.set(key, results) }, [key, results])
  if (!before) return null
  return results.flatMap((now) => {
    const old = before.find((r) => r.player_id === now.player_id)
    if (!old || (old.verdict === now.verdict && old.points === now.points)) return []
    const verdict = old.verdict === now.verdict ? '' : `${VERDICT[old.verdict]} → ${VERDICT[now.verdict]}，`
    return [`${now.nickname}：${verdict}${signed(old.points)} → ${signed(now.points)}`]
  })
}

/** 本題總覽。總分和名次已經把這一題算進去。 */
export function ResultTable({ view, action }: { view: RoomView; action?: (row: ResultRow) => ReactNode }) {
  const chain = view.chain!
  const changes = useChanges(view)
  const total = new Map(view.standings?.map((s) => [s.player_id, s]))
  return (
    <>
      <p className="label"><Who view={view} name={chain.owner} /> 出的原題目</p>
      <p className="prompt">{chain.prompt}</p>
      {changes && (
        <div className="changes" role="status">
          <b>{changes.length ? '重判後已重新計分' : '判定沒有改變，分數不變'}</b>
          {changes.map((text) => <p key={text}>{text}</p>)}
        </div>
      )}
      <ul className="results">
        {view.results!.map((r) => (
          <li key={r.player_id} className={r.player_id === view.me?.id ? 'mine' : ''}>
            <span className={`verdict ${r.verdict}`}><Mark verdict={r.verdict} />{VERDICT[r.verdict]}</span>
            <PlayerAvatar view={view} name={r.nickname} />
            <span className="who">
              <b>{r.nickname}</b>
              <small>{r.answer ?? '沒有交答案'}{r.elapsed_ms !== null && `，${seconds(r.elapsed_ms)}`}</small>
            </span>
            {action?.(r)}
            <span className="points">
              {signed(r.points)}
              {total.has(r.player_id) && (
                <small><span>總分 {total.get(r.player_id)!.points}，</span><span>第 {total.get(r.player_id)!.rank} 名</span></small>
              )}
            </span>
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
          <span className={`rank r${s.rank}`}>{s.rank}</span>
          <Avatar id={s.player_id} avatar={view.players.find((p) => p.id === s.player_id)?.avatar} />
          <span className="who"><b>{s.nickname}</b></span>
          <span className="points">{s.points} 分</span>
        </li>
      ))}
    </ol>
  )
}
