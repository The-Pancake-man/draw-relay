import { useCallback, useEffect, useRef, useState } from 'react'
import { DrawingBoard } from '../components/canvas/DrawingBoard'
import { hasInk, type Stroke } from '../components/canvas/strokes'
import { ErrorNote } from '../components/Notice'
import { DoneList, phaseTitle, Timer } from '../components/Progress'
import { useOnDeadline } from '../hooks/useCountdown'
import { api, errorText, type RoomView, type Task } from '../lib/api'
import { storagePrefix } from '../lib/supabase'

type Props = { view: RoomView; refresh: () => Promise<void> }

export function DrawingPhase({ view, refresh }: Props) {
  const task = view.task
  if (task?.step_id && task.status === 'pending')
    return <Draw key={task.step_id} view={view} task={task} stepId={task.step_id} refresh={refresh} />
  return (
    <>
      <header className="phase-head"><h1>{phaseTitle(view)}</h1><Timer view={view} /></header>
      <p>{task?.status === 'submitted' ? '交出去了！等其他人畫完。' : '這一輪沒有你的圖，等下一輪。'}</p>
      <DoneList view={view} />
    </>
  )
}

const draftKey = `${storagePrefix}draft`

function loadDraft(stepId: string): Stroke[] {
  try {
    const draft = JSON.parse(localStorage.getItem(draftKey) ?? 'null')
    return draft?.stepId === stepId ? draft.strokes : []
  } catch {
    return []
  }
}

function Draw({ view, task, stepId, refresh }: Props & { task: Task; stepId: string }) {
  const canvas = useRef<HTMLCanvasElement | null>(null)
  const strokes = useRef<Stroke[]>(null!)
  strokes.current ??= loadDraft(stepId)
  const [inked, setInked] = useState(() => hasInk(strokes.current))
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const sendingRef = useRef(false)

  const onChange = useCallback(() => {
    setInked(hasInk(strokes.current))
    try {
      localStorage.setItem(draftKey, JSON.stringify({ stepId, strokes: strokes.current }))
    } catch {
      // 存不了草稿不影響作畫
    }
  }, [stepId])

  async function send() {
    if (sendingRef.current) return
    sendingRef.current = true
    setSending(true)
    setError(null)
    try {
      let path: string | null = null
      if (hasInk(strokes.current)) {
        const png = await new Promise<Blob | null>((done) => canvas.current!.toBlob(done, 'image/png'))
        if (!png) throw new Error('圖片產生失敗')
        path = await retry(() => api.uploadDrawing(task.upload_prefix!, png))
      }
      await retry(() => api.submitDrawing(view.code, stepId, path))
      await refresh()
    } catch (e) {
      setError(errorText(e))
      void refresh()
    } finally {
      sendingRef.current = false
      setSending(false)
    }
  }
  useOnDeadline(view, () => void send()) // 時間到，強制交出目前的畫布

  return (
    <>
      <header className="phase-head">
        <div className="brief">
          <h1>第 {view.round} / {view.rounds} 輪，{task.image_path ? '照這張圖重畫' : '請畫出'}</h1>
          {task.image_path
            ? <SourceImage path={task.image_path} />
            : <p className="prompt-bar">{task.prompt}</p>}
        </div>
        <Timer view={view} />
      </header>
      <DrawingBoard canvasRef={canvas} strokes={strokes} onChange={onChange} disabled={sending} />
      <button className="big" disabled={sending || !inked} onClick={() => void send()}>
        {sending ? '上傳中…' : '畫好了，交出去'}
      </button>
      <ErrorNote text={error} />
    </>
  )
}

/** 網路不穩時多試幾次。資料庫明確拒絕（P0001）就不再試。 */
async function retry<T>(fn: () => Promise<T>): Promise<T> {
  for (let n = 1; ; n++) {
    try {
      return await fn()
    } catch (e) {
      if (n >= 4 || (e as { code?: string }).code === 'P0001') throw e
      await new Promise((r) => setTimeout(r, 400 * n))
    }
  }
}

function SourceImage({ path }: { path: string }) {
  const [url, setUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState(true)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let stopped = false
    let made: string | null = null
    setFailed(false)
    retry(() => api.downloadDrawing(path)).then(
      (blob) => {
        if (stopped) return
        made = URL.createObjectURL(blob)
        setUrl(made)
      },
      () => !stopped && setFailed(true),
    )
    return () => {
      stopped = true
      if (made) URL.revokeObjectURL(made)
    }
  }, [path, attempt])

  if (failed)
    return (
      <p className="error">圖片載入失敗。
        <button className="link" onClick={() => setAttempt(attempt + 1)}>再試一次</button>
      </p>
    )
  if (!url) return <p>圖片載入中…</p>
  return (
    <>
      <button className="source" onClick={() => setOpen(true)}>
        <img src={url} alt="上一棒畫的圖" /><u>放大看</u>
      </button>
      {open && (
        <div className="overlay" role="dialog" aria-label="上一棒畫的圖">
          <p>這是上一棒畫的，看懂了就重畫一次</p>
          <img src={url} alt="上一棒畫的圖" />
          <button className="big" onClick={() => setOpen(false)}>開始畫</button>
        </div>
      )}
    </>
  )
}
