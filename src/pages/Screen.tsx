import { QRCodeSVG } from 'qrcode.react'
import { useParams } from 'react-router'
import { OfflineBar, RoomLoading } from '../components/Notice'
import { DoneList, phaseTitle, Timer } from '../components/Progress'
import { useRoomView } from '../hooks/useRoomView'
import { inviteUrl } from '../lib/api'

/** 投影畫面：只顯示所有人都能看的內容 */
export function Screen() {
  const code = (useParams().code ?? '').toUpperCase()
  const { view, error } = useRoomView(code, 2000)
  if (!view) return <RoomLoading error={error} />

  if (view.phase !== 'lobby')
    return (
      <main className="screen">
        <OfflineBar error={error} />
        <header className="phase-head"><h1>{phaseTitle(view)}</h1><Timer view={view} /></header>
        {view.phase_deadline ? <DoneList view={view} /> : <p>準備猜題！</p>}
      </main>
    )

  return (
    <main className="screen">
      <OfflineBar error={error} />
      <h1>畫圖接龍走鐘猜題</h1>
      <div className="screen-join">
        <QRCodeSVG value={inviteUrl(view.code)} size={320} marginSize={2} className="qr" />
        <div>
          <p>掃描加入，或輸入房間代碼</p>
          <p className="huge-code">{view.code}</p>
          <p>{view.players.length} / {view.expected_players} 人</p>
        </div>
      </div>
      <ul className="players">
        {view.players.map((p) => <li key={p.id} className={p.online ? '' : 'away'}>{p.nickname}</li>)}
      </ul>
    </main>
  )
}
