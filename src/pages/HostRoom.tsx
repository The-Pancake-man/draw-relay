import { useState } from 'react'
import { useParams } from 'react-router'
import { ErrorNote, OfflineBar, Page, RoomLoading } from '../components/Notice'
import { DoneList, phaseTitle, Timer } from '../components/Progress'
import { useAction } from '../hooks/useAction'
import { useRoomView } from '../hooks/useRoomView'
import { api, inviteUrl, type PlayerInfo, type RoomView } from '../lib/api'
import { Evolution, useReplayStep } from '../phases/Evolution'
import { ResultTable, ReviewStage, Standings } from '../phases/Results'
import { ClaimForm } from './Host'

export function HostRoom() {
  const code = (useParams().code ?? '').toUpperCase()
  const { view, error, refresh } = useRoomView(code, 2000)
  if (!view) return <RoomLoading error={error} />
  if (view.role === 'player')
    return <Page><p>這個瀏覽器已經是玩家，請換一台裝置當裁判。</p></Page>
  if (view.role === 'guest')
    return <Page><ClaimForm code={code} onDone={() => void refresh()} /></Page>

  return (
    <Page wide>
      <OfflineBar error={error} />
      <h1>房間 {view.code}</h1>
      {view.phase === 'lobby'
        ? <Lobby view={view} refresh={refresh} />
        : <Started view={view} refresh={refresh} />}
    </Page>
  )
}

type Props = { view: RoomView; refresh: () => Promise<void> }

function Lobby({ view, refresh }: Props) {
  const { busy, error, run } = useAction()
  const [copied, setCopied] = useState(false)
  const count = view.players.length
  const enough = count >= view.min_players

  const start = () => {
    if (count !== view.expected_players &&
      !confirm(`預計 ${view.expected_players} 位玩家，目前 ${count} 位。確定開始？`)) return
    void run(async () => {
      await api.startGame(view.code, view.version)
      await refresh()
    })
  }
  const copy = () => run(async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl(view.code))
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      prompt('請手動複製這個連結', inviteUrl(view.code))
    }
  })

  return (
    <>
      <div className="row">
        <button className="secondary" onClick={() => void copy()}>{copied ? '已複製' : '複製加入連結'}</button>
        <a className="button secondary" href={`#/screen/${view.code}`} target="_blank" rel="noreferrer">開啟投影畫面</a>
      </div>
      <h2>玩家 {count} / {view.expected_players}</h2>
      {count === 0 && <p>還沒有人加入。把連結傳給朋友，或投影 QR Code。</p>}
      <ul className="manage">
        {view.players.map((p) => <PlayerRow key={p.id} p={p} code={view.code} refresh={refresh} canRemove />)}
      </ul>
      <button className="big" disabled={busy || !enough} onClick={start}>開始遊戲</button>
      {!enough && <p className="hint">至少要 {view.min_players} 位玩家才能開始。</p>}
      <ErrorNote text={error} />
    </>
  )
}

function Started({ view, refresh }: Props) {
  const { busy, error, run } = useAction()
  /** 每個操作都帶版本號，連點或兩台裝置同時按，只有第一下算數 */
  const act = (fn: (code: string, version: number) => Promise<unknown>) => () =>
    void run(async () => {
      try {
        await fn(view.code, view.version)
      } finally {
        await refresh()
      }
    })
  const reset = () => {
    if (confirm('回到大廳會清掉這一局的題目、畫作和分數。確定嗎？')) act((code) => api.resetToLobby(code))()
  }
  const last = view.chain ? view.chain.index + 1 === view.chain.total : false

  return (
    <>
      <header className="phase-head"><h2>{phaseTitle(view)}</h2><Timer view={view} /></header>
      <ErrorNote text={error} />

      {view.phase_deadline && (
        <>
          <div className="row">
            <button className="secondary" disabled={busy} onClick={act(api.extendTime)}>延長 30 秒</button>
            <button className="secondary" disabled={busy} onClick={act(api.endNow)}>立即收卷</button>
          </div>
          <DoneList view={view} />
          <p className="hint">全部交齊會自動往下走。</p>
        </>
      )}

      {view.phase === 'reviewing' && (
        <ReviewStage view={view}>
          <div className="judge" key={view.version}>
            <button className="correct" disabled={busy} onClick={act((c, v) => api.judge(c, v, 'correct'))}>對</button>
            <button className="half" disabled={busy} onClick={act((c, v) => api.judge(c, v, 'half'))}>半對</button>
            <button className="wrong" disabled={busy} onClick={act((c, v) => api.judge(c, v, 'wrong'))}>不對</button>
          </div>
        </ReviewStage>
      )}

      {view.phase === 'summary' && (
        <>
          <ResultTable view={view} action={(r) => r.answer !== null && (
            <button className="link" disabled={busy}
              onClick={act((c, v) => api.rejudge(c, v, r.player_id))}>重判</button>
          )} />
          <button className="big" disabled={busy} onClick={act(api.lockChain)}>鎖定並寫入總分</button>
        </>
      )}

      {view.phase === 'replay' && (
        <>
          {view.replay
            ? <ReplayControls view={view} busy={busy} act={act} />
            : <button className="big accent" disabled={busy}
                onClick={act((c, v) => api.setReplay(c, v, 0, true))}>回放進化史</button>}
          <button className="big" disabled={busy} onClick={act(api.nextChain)}>{last ? '公布最後排名' : '下一題'}</button>
          {!view.replay && <Standings view={view} />}
          <button className="link" disabled={busy} onClick={act(api.unlockChain)}>判錯了，解除鎖定回到總覽</button>
        </>
      )}

      {view.phase === 'finished' && <Standings view={view} />}

      <details open={view.phase === 'prompt' || view.phase === 'drawing' || undefined} className="manage-box">
        <summary>玩家與房間管理</summary>
        <ul className="manage">
          {view.players.map((p) => <PlayerRow key={p.id} p={p} code={view.code} refresh={refresh} playing />)}
        </ul>
        <button className="secondary" disabled={busy} onClick={reset}>結束這局，回到大廳</button>
      </details>
    </>
  )
}

function ReplayControls({ view, busy, act }: {
  view: RoomView; busy: boolean
  act: (fn: (code: string, version: number) => Promise<unknown>) => () => void
}) {
  const step = useReplayStep(view)
  const last = view.replay!.frames.length
  const playing = view.replay!.auto && step < last
  const go = (to: number | null, auto = false) => act((c, v) => api.setReplay(c, v, to, auto))
  return (
    <>
      <Evolution view={view} />
      <div className="row center">
        <button className="secondary" disabled={busy || step === 0} onClick={go(step - 1)}>上一張</button>
        <button className="secondary" disabled={busy}
          onClick={playing ? go(step) : go(step === last ? 0 : step, true)}>
          {playing ? '暫停' : step === last ? '重播' : '自動播放'}
        </button>
        <button className="secondary" disabled={busy || step === last} onClick={go(step + 1)}>下一張</button>
        <button className="secondary" disabled={busy} onClick={go(null)}>看排名</button>
      </div>
    </>
  )
}

function PlayerRow({ p, code, refresh, canRemove, playing }: {
  p: PlayerInfo; code: string; refresh: () => Promise<void>; canRemove?: boolean; playing?: boolean
}) {
  const { busy, error, run } = useAction()
  return (
    <li>
      <span className={p.online && p.active ? 'name' : 'name away'}>
        {playing && p.active && p.done && '✓ '}{p.nickname}
        {!p.active ? '（已離場）' : !p.online && '（離線）'}
      </span>
      {playing && (
        <button className="link" disabled={busy} onClick={() => {
          if (!p.active || confirm(`${p.nickname} 離場？之後每一輪都不會等他，回來時可以再恢復。`))
            void run(async () => {
              await api.setActive(code, p.id, !p.active)
              await refresh()
            })
        }}>{p.active ? '標記離場' : '恢復上場'}</button>
      )}
      <span className="rejoin">重連碼 <b>{p.rejoin_code ?? '無'}</b></span>
      <button className="link" disabled={busy} onClick={() => {
        if (!p.rejoin_code || confirm(`幫 ${p.nickname} 換一組重連碼？舊的會失效。`))
          void run(async () => {
            await api.reissueCode(code, p.id)
            await refresh()
          })
      }}>{p.rejoin_code ? '換一組' : '產生'}</button>
      {canRemove && (
        <button className="link danger" disabled={busy} onClick={() => {
          if (confirm(`移除 ${p.nickname}？`)) void run(async () => {
            await api.removePlayer(code, p.id)
            await refresh()
          })
        }}>移除</button>
      )}
      <ErrorNote text={error} />
    </li>
  )
}
