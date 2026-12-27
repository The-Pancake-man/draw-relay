import { useLayoutEffect, useRef, type ReactNode } from 'react'

// 這個遊戲的原創角色：會跑的鬧鐘「走鐘」、蠟筆、長腳的禮物
const INK = '#2b2a4c'
const line = { stroke: INK, strokeWidth: 3.5, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

export function Art({ children, className, label }: { children: ReactNode; className?: string; label?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className ? `art ${className}` : 'art'} fill="none"
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })} {...line}>
      {children}
    </svg>
  )
}

export const dot = (x: number, y: number, r = 2.8) => <circle cx={x} cy={y} r={r} fill={INK} stroke="none" />

const catBody = (color: string) => (
  <>
    <path d="M84 62q14-6 9-22" />
    <path d="M28 78v13M42 81v12M60 81v12M74 77v14" />
    <path d="M20 40L16 13l20 13q13-4 27 0l19-14-2 28c9 23-3 43-31 43S11 64 20 40z" fill={color} />
    {dot(37, 48, 3.6)}{dot(62, 47, 3.6)}
    <path d="M44 57q3 4 6 0 3 4 6 0M12 52l13 2M12 63l13-3M88 50l-13 4" />
  </>
)

const monsterBody = (color: string) => (
  <>
    <path d="M41 84l-4 10h-8M58 84l5 9h8" />
    <path d="M50 21q-3-9 6-13" /><circle cx="58" cy="7" r="4" fill="#ffcb3d" />
    <path d="M47 20c22-4 30 11 29 25 0 8 9 13 7 24-3 14-18 17-35 17S17 81 17 67c0-10 8-13 8-23 0-12 8-21 22-24z" fill={color} />
    <circle cx="42" cy="44" r="10" fill="#fff" /><circle cx="64" cy="41" r="6" fill="#fff" />
    {dot(44, 46, 3.6)}{dot(64, 42, 2.4)}
    <path d="M38 65q13 11 27-3M46 69v6" />
  </>
)

/** 同一個鬧鐘被重畫五次，越畫越走鐘 */
const DRIFT: ReactNode[] = [
  <>
    <path d="M40 82l-6 11h-7M60 82l7 10h7" />
    <path d="M42 13q8-9 16 0" />
    <path d="M20 32a14 13 0 0 1 22-14zM80 32a14 13 0 0 0-22-14z" fill="#ffcb3d" />
    <circle cx="50" cy="52" r="33" fill="#ff7a6b" />
    <circle cx="50" cy="52" r="24" fill="#fff" />
    <path d="M50 34v11M50 45l8-5" />
    {dot(41, 53)}{dot(59, 53)}
    <path d="M45 61q5 5 10 0" />
  </>,
  <>
    <path d="M36 82l-8 10h-6M62 81l3 12h8" />
    <path d="M15 37a16 14 0 0 1 24-18zM80 28a10 9 0 0 0-17-9z" fill="#ffcb3d" />
    <path d="M50 19c23-2 36 14 34 34S68 86 48 85 15 70 17 49 32 20 50 19z" fill="#ff7a6b" />
    <path d="M51 29c16-1 24 10 23 24S62 76 49 75 26 66 27 50s9-20 24-21z" fill="#fff" />
    <path d="M52 35l-3 11 10 2" />
    {dot(40, 55)}{dot(62, 51, 3.4)}
    <path d="M45 64q7 4 12-3" />
  </>,
  <>
    <path d="M27 76l-5 15M43 80l-1 13M62 80l3 13M76 74l7 15" />
    <path d="M18 42Q12 20 24 16q12 4 14 14zM82 42q8-20-3-27-13 3-17 14z" fill="#ffcb3d" />
    <path d="M50 27c27 0 40 11 39 28S74 83 49 83 11 74 11 55s13-28 39-28z" fill="#ff9a5b" />
    <path d="M50 38c18 0 26 7 26 17s-10 18-27 18-25-8-25-18 8-17 26-17z" fill="#fff" />
    {dot(39, 53, 3.4)}{dot(61, 52, 3.4)}
    <path d="M44 62q3 4 6 0 3 4 6 0" />
  </>,
  catBody('#ffb45b'),
  monsterBody('#7fc8f0'),
]

export const Clock = ({ stage = 0, className, label }: { stage?: number; className?: string; label?: string }) => (
  <Art className={className} label={label}>{DRIFT[stage]}</Art>
)

export const Crayon = ({ className, color = '#7fc8f0' }: { className?: string; color?: string }) => (
  <Art className={className}>
    <path d="M40 84l-4 10h-7M60 84l5 9h7M29 57L15 47M71 57l13-13" />
    <path d="M36 30L46 8q4-4 8 0l10 22z" fill={color} />
    <path d="M29 34q0-5 5-5h32q5 0 5 5v45q0 6-6 6H35q-6 0-6-6z" fill={color} />
    <path d="M29 42h42M29 74h42" />
    {dot(42, 54)}{dot(58, 54)}
    <path d="M45 62q5 5 10 0" />
  </Art>
)

export const Gift = ({ className, color = '#6fcfa8' }: { className?: string; color?: string }) => (
  <Art className={className}>
    <path d="M36 85l-4 9h-7M64 85l5 8h7" />
    <path d="M50 28C40 8 22 10 25 21c2 7 14 8 25 7 11 1 23 0 25-7 3-11-15-13-25 7z" fill="#ff7a6b" />
    <path d="M22 44h56l-3 36q0 5-6 5H31q-6 0-6-5z" fill={color} />
    <path d="M16 29q0-2 3-2h62q3 0 3 2v13q0 3-3 3H19q-3 0-3-3z" fill="#ffcb3d" />
    <path d="M50 27v18" />
    {dot(40, 59)}{dot(60, 59)}
    <path d="M45 67q5 5 10 0" />
  </Art>
)

/** 老鼠：梨子身材、尖鼻子、長尾巴 */
export const Mouse = ({ className, color }: { className?: string; color?: string }) => (
  <Art className={className}>
    <path d="M74 80q20 4 17-14-2-10-10-6" />
    <path d="M40 88l-5 6h-7M60 88l5 6h7" />
    <circle cx="23" cy="33" r="13" fill={color} /><circle cx="77" cy="33" r="13" fill={color} />
    <circle cx="23" cy="33" r="5" fill="#fff" stroke="none" /><circle cx="77" cy="33" r="5" fill="#fff" stroke="none" />
    <path d="M50 18c15 0 22 14 25 32 4 24-3 39-25 39S21 74 25 50c3-18 10-32 25-32z" fill={color} />
    <path d="M38 88q-4-18 12-18t12 18z" fill="#fff" />
    {dot(39, 44)}{dot(61, 44)}
    <path d="M44 53q6-4 12 0l-6 7z" fill="#ff7a6b" />
    <path d="M34 55l-15-2M34 60l-14 4M66 55l15-2M66 60l14 4" />
  </Art>
)

/** 兔子：一隻耳朵豎著、一隻折下來，圍著圍巾 */
export const Rabbit = ({ className, color }: { className?: string; color?: string }) => (
  <Art className={className}>
    <path d="M38 88l-5 6h-8M62 88l5 6h8" />
    <circle cx="78" cy="80" r="7" fill="#fff" />
    <path d="M31 70h38l5 13q0 6-6 6H32q-6 0-6-6z" fill={color} />
    <path d="M33 40C24 24 23 5 32 4s15 16 14 34z" fill={color} />
    <path d="M35 31c-3-9-4-18-2-19s6 9 6 18z" fill="#fff" stroke="none" />
    <path d="M54 38c-1-16 3-29 12-30 6 0 9 4 9 8 11-1 17 5 15 12-3 8-15 5-19-2-2 6-5 10-9 14z" fill={color} />
    <path d="M75 16q-5 3-4 10" />
    <path d="M50 32c17 0 27 8 27 21S67 73 50 73 23 66 23 53s10-21 27-21z" fill={color} />
    <path d="M28 69q22 9 44 0v8q-22 9-44 0z" fill="#ffcb3d" />
    {dot(37, 51)}{dot(63, 51)}
    <path d="M47 54h6l-3 3zM42 60q4 3 8-1 4 4 8 1" />
    <path d="M46.5 62v6h7v-6" fill="#fff" />
  </Art>
)

/** 狗狗：圓臉小立耳、白臉頰、豆豆眉、捲尾巴，戴著鈴鐺項圈 */
export const Dog = ({ className, color }: { className?: string; color?: string }) => (
  <Art className={className}>
    <path d="M71 82c14 2 20-8 15-15-5-6-14-1-11 5" fill={color} />
    <path d="M39 88l-5 6h-7M61 88l5 6h7" />
    <path d="M32 66h36l4 16q0 7-7 7H35q-7 0-7-7z" fill={color} />
    <path d="M22 37L25 14q1-4 5-2l15 11M78 37l-3-23q-1-4-5-2L55 23" fill={color} />
    <path d="M50 20c21 0 32 12 32 28S70 72 50 72 18 64 18 48s11-28 32-28z" fill={color} />
    <path d="M50 49c5-6 15-5 21-1 5 3 7 6 8 9-5 9-16 13.2-29 13.200S26 66 21 57c1-3 3-6 8-9 6-4 16-5 21 1z" fill="#fff" stroke="none" />
    <path d="M30 71q20 6 40 0" stroke="#ff7a6b" strokeWidth="6" />
    <circle cx="50" cy="77" r="4.5" fill="#ffcb3d" strokeWidth="2.5" />
    <ellipse cx="38" cy="35" rx="3.6" ry="2.6" fill="#fff" stroke="none" />
    <ellipse cx="62" cy="35" rx="3.6" ry="2.6" fill="#fff" stroke="none" />
    {dot(37, 46, 3)}{dot(63, 46, 3)}
    <path d="M46.5 51.500h7l-3.5 3.500z" fill={INK} />
    <path d="M43 58q3.5 4 7 0 3.5 4 7 0" />
  </Art>
)

export const ClockFriend = ({ className, color }: { className?: string; color?: string }) => (
  <Art className={className}>
    <path d="M40 82l-6 11h-7M60 82l7 10h7" />
    <path d="M20 32a14 13 0 0 1 22-14zM80 32a14 13 0 0 0-22-14z" fill="#ffcb3d" />
    <circle cx="50" cy="52" r="33" fill={color} /><circle cx="50" cy="52" r="24" fill="#fff" />
    {dot(41, 50)}{dot(59, 50)}<path d="M45 59q5 5 10 0" />
  </Art>
)

export const Cat = ({ className, color = '#ffb45b' }: { className?: string; color?: string }) => (
  <Art className={className}>{catBody(color)}</Art>
)

export const Monster = ({ className, color = '#7fc8f0' }: { className?: string; color?: string }) => (
  <Art className={className}>{monsterBody(color)}</Art>
)

const PICTURE_MS = 950 // 每張圖畫多久，五張一張接一張

/** 首頁主視覺：打開時一張接一張畫出來，一眼看懂這個遊戲在玩什麼 */
export function DriftStrip() {
  const strip = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const running: Animation[] = []
    try {
      strip.current!.querySelectorAll('svg').forEach((svg, picture) => {
        const shapes = [...svg.querySelectorAll<SVGGeometryElement>('path, circle')]
        const each = PICTURE_MS / shapes.length
        shapes.forEach((shape, i) => {
          const length = shape.getTotalLength()
          const dash = `${length} ${length}`
          // 先描線、再上色。動畫結束就回到原本的樣子，不留任何設定
          running.push(shape.animate([
            { opacity: 0, fillOpacity: 0, strokeDasharray: dash, strokeDashoffset: length },
            { opacity: 1, fillOpacity: 0, strokeDasharray: dash, strokeDashoffset: length * 0.98, offset: 0.02 },
            { opacity: 1, fillOpacity: 0, strokeDasharray: dash, strokeDashoffset: 0, offset: 0.7 },
            { opacity: 1, fillOpacity: 1, strokeDasharray: dash, strokeDashoffset: 0 },
          ], { delay: 250 + picture * PICTURE_MS + i * each, duration: each * 1.8, fill: 'backwards', easing: 'ease-out' }))
        })
      })
    } catch {
      running.forEach((a) => a.cancel()) // 舊瀏覽器不支援就直接顯示完成的圖
    }
    return () => running.forEach((a) => a.cancel())
  }, [])

  return (
    <div ref={strip} className="drift" role="img" aria-label="同一個鬧鐘被接力重畫五次，最後變成完全不同的東西">
      {DRIFT.map((_, i) => <span key={i}><Clock stage={i} /></span>)}
    </div>
  )
}
