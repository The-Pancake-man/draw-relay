import { useState } from 'react'
import { Drawing } from '../components/Drawing'
import { PlayerAvatar, Who } from '../components/Who'
import { useDrawing } from '../hooks/useDrawing'
import type { ReplayInfo, RoomView } from '../lib/api'

type Frame = ReplayInfo['frames'][number]
const NOT_DRAWN = '這一棒沒有畫出來，下一棒看的是更前面的圖'

/** 進化史：五張圖直接列在下面，每個人在自己的畫面上點想看的那張 */
export function Evolution({ view }: { view: RoomView }) {
  const { frames } = view.replay!
  const [picked, setPicked] = useState(0)
  const frame = frames[picked]!
  return (
    <div className="evolution">
      <p className="caption"><Who view={view} name={view.chain!.owner} /> 出的原題目：<b>{view.chain!.prompt}</b></p>
      <div className="frame">
        {frame.image_path
          ? <Drawing path={frame.image_path} alt={`第 ${frame.round} 棒，${frame.artist} 畫的圖`} />
          : <p>{NOT_DRAWN}</p>}
      </div>
      <p className="caption">第 {frame.round} 棒 <Who view={view} name={frame.artist} /></p>
      <div className="strip" role="group" aria-label="選擇要看哪一棒的圖">
        {frames.map((f, i) => (
          <button key={f.round} aria-pressed={i === picked} onClick={() => setPicked(i)}
            aria-label={`第 ${f.round} 棒，${f.artist}`}>
            <Thumb frame={f} /><PlayerAvatar view={view} name={f.artist} /><span>{f.artist}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

function Thumb({ frame }: { frame: Frame }) {
  const { url } = useDrawing(frame.image_path)
  return <i>{url ? <img src={url} alt="" /> : frame.image_path ? '…' : '沒畫'}</i>
}

/** 投影版：沒有人能在投影上點，所以原題目和五張圖一次全部攤開 */
export function EvolutionWall({ view }: { view: RoomView }) {
  return (
    <ol className="wall">
      <li>
        <p className="caption"><Who view={view} name={view.chain!.owner} /> 出題</p>
        <div className="frame title-frame"><p>{view.chain!.prompt}</p></div>
      </li>
      {view.replay!.frames.map((f) => (
        <li key={f.round}>
          <p className="caption">第 {f.round} 棒 <Who view={view} name={f.artist} /></p>
          <div className="frame">
            {f.image_path ? <Drawing path={f.image_path} alt={`${f.artist} 畫的圖`} /> : <p>{NOT_DRAWN}</p>}
          </div>
        </li>
      ))}
    </ol>
  )
}
