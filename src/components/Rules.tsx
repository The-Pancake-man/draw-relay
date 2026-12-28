import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Cat, ClockFriend, Crayon, Dog, DriftStrip, Gift, Monster, Mouse, Rabbit } from '../art/Mascots'
import { Reindeer, Santa } from '../art/Winter'
import { Mark } from '../phases/Results'

const STEPS: { title: string; text: ReactNode; scene: ReactNode }[] = [
  {
    title: '每個人出一個題目',
    text: '寫一個畫得出來的東西，越怪越好。先別告訴別人！',
    scene: (
      <div className="scene s-prompt">
        <Mouse color="#c3a6f2" />
        <div className="memo"><span>會跑的鬧鐘</span></div>
      </div>
    ),
  },
  {
    title: '一張圖傳五棒',
    text: <>第 1 棒看題目畫，後面每一棒<b>只看得到上一張圖</b>，再重畫一次。每棒 45 到 50 秒，不能寫字。</>,
    scene: <div className="scene s-draw"><DriftStrip /></div>,
  },
  {
    title: '猜出原本的題目',
    text: <>只看最後一張圖來猜。越快越高分，<b>只能送出一次</b>。出題的人和第 1 棒看過答案，這題不用猜。</>,
    scene: (
      <div className="scene s-guess">
        <div className="pic"><Monster /></div>
        <ul>
          <li><Dog color="#ffb45b" /><span>外星人？</span></li>
          <li><Rabbit color="#ff9db0" /><span>鬧鐘！</span></li>
          <li><Cat color="#d3d9e0" /><span>馬鈴薯？</span></li>
        </ul>
      </div>
    ),
  },
  {
    title: '全場公審',
    text: '答案一個一個亮出來，大家一起討論，最後由裁判決定對、半對或不對。',
    scene: (
      <div className="scene s-judge">
        <div className="says"><Rabbit color="#ff9db0" /><span>鬧鐘！</span></div>
        <div className="marks">
          <i className="correct"><Mark verdict="correct" /></i>
          <i className="half"><Mark verdict="half" /></i>
          <i className="wrong"><Mark verdict="wrong" /></i>
          <Santa />
        </div>
      </div>
    ),
  },
  {
    title: '分數高的先抽禮物',
    text: <>最快猜中的拿 12 分，下一位 11 分，依序減少。<b>半對拿一半</b>，不對 0 分。同分就同名次，自己喬誰先抽。</>,
    scene: (
      <div className="scene s-score">
        <div><b>+12</b><small>對</small><Reindeer /><i style={{ height: '3em' }}>1</i></div>
        <div><b>+11</b><small>對</small><Crayon color="#6fcfa8" /><i style={{ height: '2em' }}>2</i></div>
        <div><b>+5</b><small>半對</small><ClockFriend color="#7fc8f0" /><i style={{ height: '1.2em' }}>3</i></div>
        <Gift />
      </div>
    ),
  },
]

/** 「怎麼玩？」按鈕和說明視窗。疊在大廳上面，看規則時仍然留在房間裡。 */
export function Rules({ className = 'secondary' }: { className?: string }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState(0)
  const { title, text, scene } = STEPS[step]!
  const last = step === STEPS.length - 1
  const close = () => dialog.current?.close()

  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal()
  }, [open])

  return (
    <>
      <button type="button" className={className} onClick={() => { setStep(0); setOpen(true) }}>怎麼玩？</button>
      {open && (
        <dialog ref={dialog} className="rules" aria-label="怎麼玩" onClose={() => setOpen(false)}
          onClick={(e) => { if (e.target === e.currentTarget) close() }}>
          <div className="rules-body">
            <header className="rules-head">
              <b>怎麼玩</b>
              <button type="button" className="rules-close" aria-label="關閉說明" onClick={close}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            </header>
            <div key={step} className="rules-step">
              <div aria-hidden="true">{scene}</div>
              <h2>{step + 1}. {title}</h2>
              <p aria-live="polite">{text}</p>
            </div>
            <div className="rules-dots" role="group" aria-label="步驟">
              {STEPS.map((s, i) => (
                <button type="button" key={s.title} aria-label={`第 ${i + 1} 步，${s.title}`} aria-current={i === step ? 'step' : undefined}
                  onClick={() => setStep(i)}><i /></button>
              ))}
            </div>
            <div className="rules-nav">
              <button type="button" className="secondary" disabled={step === 0} onClick={() => setStep(step - 1)}>上一步</button>
              <button type="button" className="next" autoFocus onClick={() => (last ? close() : setStep(step + 1))}>
                {last ? '知道了，開玩！' : '下一步'}
              </button>
            </div>
          </div>
        </dialog>
      )}
    </>
  )
}
