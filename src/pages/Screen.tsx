import { QRCodeSVG } from 'qrcode.react'
import { useParams } from 'react-router'
import { Avatar } from '../art/Avatar'
import { DriftStrip } from '../art/Mascots'
import { Tree } from '../art/Winter'
import { OfflineBar, RoomLoading } from '../components/Notice'
import { Drawing } from '../components/Drawing'
import { DoneList, phaseTitle, Timer } from '../components/Progress'
import { Who } from '../components/Who'
import { useStarted } from '../hooks/useCountdown'
import { Rules } from '../components/Rules'
import { useRoomView } from '../hooks/useRoomView'
import { inviteUrl, type RoomView } from '../lib/api'
import { EvolutionWall } from '../phases/Evolution'
import { ResultTable, ReviewStage, Standings } from '../phases/Results'

/** 投影畫面：只顯示所有人都能看的內容 */
export function Screen() {
  const code = (useParams().code ?? '').toUpperCase()
  const { view, error } = useRoomView(code, 2000)
  if (!view) return <RoomLoading error={error} />

  if (view.phase !== 'lobby') return <Playing view={view} error={error} />

  return (
    <main className="screen">
      <OfflineBar error={error} />
      <header className="screen-title"><h1>畫圖接龍走鐘猜題</h1><DriftStrip /></header>
      <div className="screen-join">
        <QRCodeSVG value={inviteUrl(view.code)} size={320} marginSize={2} className="qr" />
        <div>
          <p>掃描加入，或輸入房間代碼</p>
          <p className="huge-code">{view.code}</p>
          <p>{view.players.length} / {view.expected_players} 人</p>
          <Rules />
        </div>
      </div>
      <ul className="players">
        {view.players.map((p) => <li key={p.id} className={p.online ? '' : 'away'}><Avatar id={p.id} avatar={p.avatar} />{p.nickname}</li>)}
      </ul>
    </main>
  )
}

function Playing({ view, error }: { view: RoomView; error: string | null }) {
  const started = useStarted(view)
  const turn = view.players.filter((p) => p.in_turn)
  return (
      <main className="screen">
        <OfflineBar error={error} />
        <header className="phase-head"><h1>{phaseTitle(view)}</h1><Timer view={view} /></header>
        {view.phase === 'guessing' ? (
          <div className="stage">
            <Drawing path={view.chain!.image_path} alt="最後一棒畫的圖" hidden={!started} />
            <div>
              <p className="label">出題者</p>
              <p className="prompt"><Who view={view} name={view.chain!.owner} /></p>
              <DoneList view={view} />
            </div>
          </div>
        ) : view.phase === 'reviewing' ? <ReviewStage view={view} />
          : view.phase === 'summary' ? <ResultTable view={view} />
            : view.replay ? <EvolutionWall view={view} /> : view.standings ? <Standings view={view} />
              : (
                <div className="stage waiting-stage">
                  <Tree lit={turn.filter((p) => p.done).length} total={turn.length} />
                  <div><DoneList view={view} /></div>
                </div>
              )}
      </main>
    )
}
