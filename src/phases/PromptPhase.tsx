import { useRef, useState, type FormEvent } from 'react'
import { ErrorNote } from '../components/Notice'
import { DoneList, Timer } from '../components/Progress'
import { PlayerAvatar } from '../components/Who'
import { useAction } from '../hooks/useAction'
import { useOnDeadline } from '../hooks/useCountdown'
import { api, type RoomView } from '../lib/api'

export function PromptPhase({ view, refresh }: { view: RoomView; refresh: () => Promise<void> }) {
  const saved = view.task?.my_prompt ?? null
  const [text, setText] = useState('')
  const [editing, setEditing] = useState(false)
  const { busy, error, run } = useAction()
  const autoSent = useRef(false)
  const showForm = !saved || editing

  const send = () => run(async () => {
    await api.submitPrompt(view.code, text)
    setEditing(false)
    await refresh()
  })
  // 時間到，打到一半的題目也直接送出
  useOnDeadline(view, () => {
    if (autoSent.current || !showForm || !text.trim()) return
    autoSent.current = true
    void send()
  })

  return (
    <>
      <header className="phase-head"><h1>出一個題目</h1><Timer view={view} /></header>
      {showForm ? (
        <form className="stack sheet" onSubmit={(e: FormEvent) => { e.preventDefault(); void send() }}>
          <label htmlFor="prompt">寫一個畫得出來的東西，越怪越好</label>
          <input id="prompt" value={text} maxLength={30} autoComplete="off"
            placeholder="例如：恐龍排隊買雞排" onChange={(e) => setText(e.target.value)} />
          <button disabled={busy || !text.trim()}>送出題目</button>
          <ErrorNote text={error} />
        </form>
      ) : (
        <>
          <div className="card note-card"><PlayerAvatar view={view} name={view.me!.nickname} /><div><p>你的題目，先別告訴別人</p><p className="prompt">{saved}</p></div></div>
          <button className="link" onClick={() => { setText(saved); setEditing(true) }}>改一下題目</button>
          <DoneList view={view} />
        </>
      )}
    </>
  )
}
