import { Art, dot } from './Mascots'

/** 馴鹿，圍著聖誕紅圍巾 */
export const Reindeer = ({ className, color = '#c98d5e' }: { className?: string; color?: string }) => (
  <Art className={className}>
    <path d="M36 30C24 27 19 17 21 6M23 18l-10-3M29 26l-2-12M64 30c12-3 17-13 15-24M77 18l10-3M71 26l2-12" />
    <path d="M39 88l-4 6h-7M61 88l4 6h7" />
    <path d="M32 66h36l4 16q0 7-7 7H35q-7 0-7-7z" fill={color} />
    <path d="M30 39Q18 32 12 40q4 10 18 8zM70 39q12-7 18 1-4 10-18 8z" fill={color} />
    <path d="M50 25c15 0 22 9 22 21S65 72 50 72 28 58 28 46s7-21 22-21z" fill={color} />
    <path d="M50 50c10 0 15 5 15 11s-6 11-15 11-15-5-15-11 5-11 15-11z" fill="#f6e2cd" />
    <path d="M30 73q20 8 40 0" stroke="#ff7a6b" strokeWidth="7" />
    <path d="M61 75l3 11" stroke="#ff7a6b" strokeWidth="7" />
    {dot(40, 43)}{dot(60, 43)}
    <ellipse cx="50" cy="56" rx="5" ry="3.6" fill="#2b2a4c" stroke="none" />
    <path d="M45 63q5 4 10 0" />
  </Art>
)

/** 聖誕老人，背著禮物袋 */
export const Santa = ({ className }: { className?: string }) => (
  <Art className={className}>
    <path d="M66 50c10-9 26-2 27 14 1 14-6 22-17 22H62z" fill="#d9a86c" />
    <path d="M40 88v5h-9M58 88v5h9" />
    <path d="M27 58h43l5 24q0 7-7 7H29q-7 0-7-7z" fill="#ff6455" />
    <path d="M23 78h51" strokeWidth="6" /><path d="M44 74h10v8H44z" fill="#ffcb3d" strokeWidth="2.5" />
    <circle cx="49" cy="42" r="21" fill="#ffe0cc" />
    <path d="M28 42c-4 16 6 29 21 29s25-13 21-29c-5 7-13 8-21 8s-16-1-21-8z" fill="#fff" />
    <path d="M28 29C32 9 54 3 70 14c8 5 12 13 11 20-5-4-9-6-13-5z" fill="#ff6455" />
    <path d="M27 25h43q5 0 5 5t-5 5H27q-5 0-5-5t5-5z" fill="#fff" />
    <circle cx="82" cy="36" r="6" fill="#fff" />
    {dot(41, 42)}{dot(57, 42)}
    <path d="M39 53q5-5 10 0 5-5 10 0M46 60q3 3 6 0" />
  </Art>
)

/** 雪人，帽子和圍巾會跟著換顏色 */
export const Snowman = ({ className, color }: { className?: string; color?: string }) => (
  <Art className={className}>
    <path d="M27 63L10 52M13 60l-1-8M73 63l17-13M86 58l1-8" />
    <circle cx="50" cy="71" r="23" fill="#fff" /><circle cx="50" cy="38" r="18" fill="#fff" />
    <path d="M36 22l2-15h24l2 15M29 23h42" fill={color ?? '#55547a'} />
    <path d="M34 51q16 9 32 0v7q-16 8-32 0z" fill={color ?? '#6fcfa8'} />
    {dot(43, 35)}{dot(57, 35)}{dot(50, 70)}{dot(50, 81)}
    <path d="M50 40l12 4-12 2z" fill="#ffb45b" strokeWidth="2.5" />
  </Art>
)

const BAUBLES = [
  [50, 24], [41, 37], [58, 39], [34, 51], [49, 51], [65, 53],
  [28, 66], [42, 66], [57, 67], [72, 68], [35, 78], [64, 79],
] as const
const LIGHTS = ['#ff7a6b', '#ffcb3d', '#7fc8f0', '#ff9db0', '#ffffff']

/** 聖誕樹。給 lit／total 時，每有一個人交卷就多亮一顆球，全部交齊星星才會亮。 */
export function Tree({ className, lit, total = 12 }: { className?: string; lit?: number; total?: number }) {
  const on = lit === undefined ? BAUBLES.length : Math.round((lit / Math.max(1, total)) * BAUBLES.length)
  return (
    <Art className={className}>
      <path d="M43 86h14v9H43z" fill="#a8744a" />
      <path d="M50 12l17 22h-7l14 20h-8l19 32H15l19-32h-8l14-20h-7z" fill="#3f9e78" />
      {BAUBLES.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="3.4" strokeWidth="1.8"
          fill={i < on ? LIGHTS[i % LIGHTS.length] : '#2f7d5e'} />
      ))}
      <path d="M50 2l3.2 6.6 7.2 1-5.2 5 1.2 7.2-6.4-3.4-6.4 3.4 1.2-7.2-5.2-5 7.2-1z"
        fill={on >= BAUBLES.length ? '#ffcb3d' : '#fff'} strokeWidth="2.5" />
    </Art>
  )
}

// [左右位置 %, 大小 px, 落下秒數, 起始時間差]
const FLAKES = [
  [4, 7, 13, 2], [11, 11, 17, 9], [19, 6, 12, 6], [27, 9, 15, 13], [35, 13, 19, 4], [43, 7, 14, 11],
  [51, 10, 16, 1], [59, 6, 12, 8], [66, 12, 18, 15], [74, 8, 14, 5], [82, 10, 17, 12], [89, 6, 13, 3], [95, 11, 18, 10],
] as const

/** 全站共用的冬天背景：燈串、飄雪、雪地。畫圖時由 CSS 整個收起來。 */
export function Winter() {
  return (
    <div className="winter" aria-hidden="true">
      <div className="lights" />
      <div className="snow">
        {FLAKES.map(([left, size, time, shift], i) => (
          <i key={i} style={{ left: `${left}%`, width: size, height: size, animationDuration: `${time}s`, animationDelay: `-${shift}s` }} />
        ))}
      </div>
      <div className="ground">
        <svg viewBox="0 0 400 60" preserveAspectRatio="none">
          <path d="M0 26Q70 2 150 20T300 16t100 8v40H0z" fill="#e3f3fb" />
          <path d="M0 40q80-22 170-6t230-6v36H0z" fill="#fff" />
        </svg>
        <Tree className="g1" /><Tree className="g2" /><Snowman className="g3" /><Reindeer className="g4" /><Santa className="g5" />
      </div>
    </div>
  )
}
