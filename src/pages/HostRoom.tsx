import { useState } from 'react'
import { useParams } from 'react-router'
import { ErrorNote, OfflineBar, Page, RoomLoading } from '../components/Notice'
import { phaseTitle, Timer } from '../components/Progress'
import { useAction } from '../hooks/useAction'
import { useRoomView } from '../hooks/useRoomView'
import { api, inviteUrl, type PlayerInfo, type RoomView } from '../lib/api'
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
  const active = view.players.filter((p) => p.active)
  const reset = () => {
    if (!confirm('回到大廳會清掉這一局的題目、畫作和分數。確定嗎？')) return
    void run(async () => {
      await api.resetToLobby(view.code)
      await refresh()
    })
  }
  return (
    <>
      <header className="phase-head"><h2>{phaseTitle(view)}</h2><Timer view={view} /></header>
      {view.phase_deadline ? (
        <>
          <div className="row">
            <button className="secondary" disabled={busy} onClick={() => void run(async () => {
              await api.extendTime(view.code, view.version)
              await refresh()
            })}>延長 30 秒</button>
            <button className="secondary" disabled={busy} onClick={() => void run(async () => {
              await api.endNow(view.code, view.version)
              await refresh()
            })}>立即收卷</button>
          </div>
          <p>已交 {active.filter((p) => p.done).length} / {active.length}。全部交齊會自動進下一輪。</p>
        </>
      ) : <p>猜題會在下一步接上。</p>}
      <ul className="manage">
        {view.players.map((p) => <PlayerRow key={p.id} p={p} code={view.code} refresh={refresh} playing />)}
      </ul>
      <button className="secondary" disabled={busy} onClick={reset}>結束這局，回到大廳</button>
      <ErrorNote text={error} />
    </>
  )
}

function PlayerRow({ p, code, refresh, canRemove, playing }: {
  p: PlayerInfo; code: string; refresh: () => Promise<void>; canRemove?: boolean; playing?: boolean
}) {
  const { busy, error, run } = useAction()
  const [newCode, setNewCode] = useState<string | null>(null)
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
      <button className="link" disabled={busy} onClick={() => void run(async () => {
        setNewCode((await api.reissueCode(code, p.id)).rejoin_code)
      })}>重發重連碼</button>
      {canRemove && (
        <button className="link danger" disabled={busy} onClick={() => {
          if (confirm(`移除 ${p.nickname}？`)) void run(async () => {
            await api.removePlayer(code, p.id)
            await refresh()
          })
        }}>移除</button>
      )}
      {newCode && <p className="note">新的重連碼：<b>{newCode}</b>，舊的已失效。</p>}
      <ErrorNote text={error} />
    </li>
  )
}
