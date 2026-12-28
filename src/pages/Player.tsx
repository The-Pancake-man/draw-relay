import { useState, type FormEvent } from 'react'
import { useParams } from 'react-router'
import { Avatar } from '../art/Avatar'
import { Reindeer } from '../art/Winter'
import { AvatarPicker } from '../components/AvatarPicker'
import { PlayerAvatar } from '../components/Who'
import { ErrorNote, OfflineBar, Page, RoomLoading } from '../components/Notice'
import { Rules } from '../components/Rules'
import { useAction } from '../hooks/useAction'
import { useRoomView } from '../hooks/useRoomView'
import { useWakeLock } from '../hooks/useWakeLock'
import { phaseTitle } from '../components/Progress'
import { DrawingPhase } from '../phases/DrawingPhase'
import { Evolution } from '../phases/Evolution'
import { GuessPhase } from '../phases/GuessPhase'
import { PromptPhase } from '../phases/PromptPhase'
import { ResultTable, ReviewStage, Standings } from '../phases/Results'
import { api, type RoomView } from '../lib/api'

export function Player() {
  const code = (useParams().code ?? '').toUpperCase()
  const { view, error, refresh } = useRoomView(code)
  useWakeLock(view?.role === 'player' && view.phase !== 'lobby')
  if (!view) return <RoomLoading error={error} />

  return (
    <Page>
      <OfflineBar error={error} />
      {view.role === 'judge' ? (
        <p>這個瀏覽器是這間房的裁判。玩家請用自己的手機加入。</p>
      ) : view.role === 'guest' ? (
        <JoinForm view={view} onDone={refresh} />
      ) : view.phase === 'lobby' ? (
        <Waiting view={view} refresh={refresh} />
      ) : (
        <Playing view={view} refresh={refresh} />
      )}
    </Page>
  )
}

function Playing({ view, refresh }: { view: RoomView; refresh: () => Promise<void> }) {
  if (view.phase === 'prompt') return <PromptPhase view={view} refresh={refresh} />
  if (view.phase === 'drawing') return <DrawingPhase view={view} refresh={refresh} />
  if (view.phase === 'guessing') return <GuessPhase view={view} refresh={refresh} />
  return (
    <>
      <header className="phase-head"><h1>{phaseTitle(view)}</h1></header>
      {view.phase === 'reviewing' && <ReviewStage view={view} />}
      {view.phase === 'summary' && <ResultTable view={view} />}
      {view.phase === 'finished' && <FinalNote view={view} />}
      {view.replay ? <Evolution key={view.chain!.index} view={view} /> : view.phase !== 'summary' && view.standings && <Standings view={view} />}
    </>
  )
}

/** 最後把自己的名次單獨講清楚 */
function FinalNote({ view }: { view: RoomView }) {
  const mine = view.standings?.find((s) => s.player_id === view.me?.id)
  if (!mine) return null
  const tied = view.standings!.filter((s) => s.rank === mine.rank).length > 1
  return (
    <p className="card note-card">
      <PlayerAvatar view={view} name={mine.nickname} />
      <span>你是第 <b>{mine.rank}</b> 名！<br />{tied ? '有人跟你同名次，誰先抽你們自己喬。' : '照名次抽禮物。'}</span>
    </p>
  )
}

function JoinForm({ view, onDone }: { view: RoomView; onDone: () => Promise<void> }) {
  const started = view.phase !== 'lobby'
  const [returning, setReturning] = useState(false)
  const [nickname, setNickname] = useState('')
  const [rejoinCode, setRejoinCode] = useState('')
  const { busy, error, run } = useAction()
  const useCode = started || returning

  function submit(e: FormEvent) {
    e.preventDefault()
    void run(async () => {
      if (useCode) {
        await api.rejoin(view.code, nickname, rejoinCode)
      } else {
        await api.join(view.code, nickname)
      }
      await onDone()
    })
  }

  return (
    <>
      <header className="hello">
        <Reindeer />
        <h1>{useCode ? '回到座位' : '加入遊戲'}</h1>
      </header>
      {started && <p>遊戲已經開始。用原本的暱稱和重連碼回到座位，忘記重連碼可以問裁判。</p>}
      <form onSubmit={submit} className="stack sheet">
        <label htmlFor="nickname">暱稱</label>
        <input id="nickname" value={nickname} maxLength={12} autoComplete="off"
          onChange={(e) => setNickname(e.target.value)} />
        {useCode && (
          <>
            <label htmlFor="rejoin">重連碼（4 位數字）</label>
            <input id="rejoin" className="code-input" value={rejoinCode} maxLength={4}
              inputMode="numeric" autoComplete="off"
              onChange={(e) => setRejoinCode(e.target.value)} />
          </>
        )}
        <button disabled={busy || !nickname.trim() || (useCode && rejoinCode.length !== 4)}>
          {useCode ? '回到座位' : '加入'}
        </button>
        <ErrorNote text={error} />
      </form>
      {!started && <Rules className="secondary wide-button" />}
      {!started && (
        <button className="link" onClick={() => setReturning(!returning)}>
          {returning ? '我是第一次加入' : '我剛剛加入過，但換了手機或瀏覽器'}
        </button>
      )}
    </>
  )
}

function Waiting({ view, refresh }: { view: RoomView; refresh: () => Promise<void> }) {
  const me = view.players.find((p) => p.id === view.me?.id)
  const rejoinCode = view.me?.rejoin_code
  return (
    <>
      <header className="hello">
        <Avatar id={view.me!.id} avatar={me?.avatar} />
        <h1>{view.me?.nickname}，你已加入</h1>
      </header>
      <AvatarPicker view={view} refresh={refresh} />
      <Rules className="secondary wide-button" />
      {rejoinCode && (
        <div className="card code-card">
          <p>你的重連碼<br /><small>換手機時用得到，請截圖</small></p>
          <p className="big-code">{rejoinCode}</p>
        </div>
      )}
      <p>等裁判開始遊戲，目前 {view.players.length} 人</p>
      <ul className="players">
        {view.players.map((p) => (
          <li key={p.id} className={p.online ? '' : 'away'}>
            <Avatar id={p.id} avatar={p.avatar} />{p.nickname}{p.id === view.me?.id && '（你）'}
          </li>
        ))}
      </ul>
    </>
  )
}
