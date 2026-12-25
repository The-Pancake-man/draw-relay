import { useRef, useState, type FormEvent } from 'react'
import { Gift } from '../art/Mascots'
import { Reindeer } from '../art/Winter'
import { Drawing } from '../components/Drawing'
import { ErrorNote } from '../components/Notice'
import { DoneList, phaseTitle, Timer } from '../components/Progress'
import { useAction } from '../hooks/useAction'
import { useOnDeadline, useStarted } from '../hooks/useCountdown'
import { api, retry, type RoomView } from '../lib/api'

type Props = { view: RoomView; refresh: () => Promise<void> }

const REASON = {
  owner: '這題是你出的，看大家怎麼猜，別說出來！',
  saw_prompt: '你畫這條鏈時看過原題目，這題不用猜，也別說出來！',
  absent: '這題你不用猜，下一題再加入。',
  submitted: '答案交出去了，等其他人。',
  skipped: '這題沒有作答。',
} as const

export function GuessPhase({ view, refresh }: Props) {
  const started = useStarted(view)
  const status = view.task?.guess ?? 'absent'
  const chain = view.chain!
  return (
    <>
      <header className="phase-head">
        <div className="brief"><h1>{phaseTitle(view)}</h1><p className="prompt-bar">{chain.owner} 出的題目</p></div>
        <Timer view={view} />
      </header>
      {status === 'pending'
        ? <GuessForm key={chain.index} view={view} refresh={refresh} started={started} />
        : (
          <p className="card note-card">
            {status === 'owner' || status === 'saw_prompt' ? <Gift /> : <Reindeer />}
            <span>{REASON[status]}{view.task?.answer && <><br />你猜：<b>{view.task.answer}</b></>}</span>
          </p>
        )}
      <Drawing path={chain.image_path} alt="最後一棒畫的圖" hidden={!started} />
      {status !== 'pending' && <DoneList view={view} />}
    </>
  )
}

function GuessForm({ view, refresh, started }: Props & { started: boolean }) {
  const [text, setText] = useState('')
  const { busy, error, run } = useAction()
  const sent = useRef(false)

  const send = (answer: string | null) => {
    if (sent.current) return
    sent.current = true
    void run(async () => {
      try {
        await retry(() => api.submitGuess(view.code, view.chain!.index, answer))
      } catch (e) {
        sent.current = false
        void refresh()
        throw e
      }
      await refresh()
    })
  }
  // 時間到：打到一半的也送出，空白就記為未作答
  useOnDeadline(view, () => send(text.trim() || null))

  return (
    <form className="guess-form" onSubmit={(e: FormEvent) => { e.preventDefault(); if (text.trim()) send(text) }}>
      <label htmlFor="guess" className="sr-only">你的答案</label>
      <input id="guess" value={text} maxLength={30} autoComplete="off" enterKeyHint="send"
        placeholder="原本的題目是什麼？" onChange={(e) => setText(e.target.value)} />
      <button disabled={busy || !started || !text.trim()}>送出</button>
      <p className="hint">越快越高分。送出後不能修改。</p>
      <ErrorNote text={error} />
    </form>
  )
}
