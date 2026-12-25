import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'
import { COLORS, drawEnd, drawPoint, ERASER, redraw, SIZE, WIDTHS, type Stroke } from './strokes'

interface Props {
  canvasRef: RefObject<HTMLCanvasElement | null>
  /** 目前所有筆畫。由外層持有，才能在時間到時取得最新內容。 */
  strokes: RefObject<Stroke[]>
  onChange: () => void
  disabled?: boolean
}

export function DrawingBoard({ canvasRef, strokes, onChange, disabled }: Props) {
  const [color, setColor] = useState<string>(COLORS[0][0])
  const [width, setWidth] = useState<number>(WIDTHS[1][0])
  const active = useRef<{ id: number; stroke: Stroke } | null>(null)

  const context = () => canvasRef.current!.getContext('2d')!

  useEffect(() => {
    const canvas = canvasRef.current!
    redraw(canvas.getContext('2d')!, strokes.current)
    // touch-action 之外再擋一層，部分內建瀏覽器仍會捲動頁面
    const stop = (e: TouchEvent) => e.preventDefault()
    canvas.addEventListener('touchstart', stop, { passive: false })
    canvas.addEventListener('touchmove', stop, { passive: false })
    return () => {
      canvas.removeEventListener('touchstart', stop)
      canvas.removeEventListener('touchmove', stop)
    }
  }, [canvasRef, strokes])

  function addPoint(clientX: number, clientY: number, box: DOMRect) {
    const { stroke } = active.current!
    const x = Math.round(((clientX - box.left) / box.width) * SIZE)
    const y = Math.round(((clientY - box.top) / box.height) * SIZE)
    const n = stroke.points.length
    if (n && Math.hypot(x - stroke.points[n - 2]!, y - stroke.points[n - 1]!) < 2) return
    stroke.points.push(x, y)
    drawPoint(context(), stroke, stroke.points.length / 2 - 1)
  }

  function down(e: PointerEvent<HTMLCanvasElement>) {
    if (disabled || active.current || e.button !== 0) return // 第二根手指不理會
    e.currentTarget.setPointerCapture(e.pointerId)
    const stroke: Stroke = { color, width, points: [] }
    active.current = { id: e.pointerId, stroke }
    addPoint(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
    strokes.current.push(stroke)
  }
  function move(e: PointerEvent<HTMLCanvasElement>) {
    if (active.current?.id !== e.pointerId) return
    const box = e.currentTarget.getBoundingClientRect()
    const events = e.nativeEvent.getCoalescedEvents?.() ?? []
    for (const p of events.length ? events : [e.nativeEvent]) addPoint(p.clientX, p.clientY, box)
  }
  function up(e: PointerEvent<HTMLCanvasElement>) {
    if (active.current?.id !== e.pointerId) return
    drawEnd(context(), active.current.stroke)
    active.current = null
    onChange()
  }
  function undo() {
    if (active.current) return
    strokes.current.pop()
    redraw(context(), strokes.current)
    onChange()
  }
  function clear() {
    if (active.current || strokes.current.length === 0) return
    strokes.current.push({ color: ERASER, width: 0, points: [] }) // 清除也能復原
    redraw(context(), strokes.current)
    onChange()
  }

  return (
    <div className="board">
      <canvas ref={canvasRef} width={SIZE} height={SIZE} aria-label="畫布"
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onContextMenu={(e) => e.preventDefault()} />
      <div className="crayons" role="group" aria-label="顏色">
        {COLORS.map(([value, name]) => (
          <button key={value} aria-label={name} aria-pressed={color === value} onClick={() => setColor(value)}>
            <svg viewBox="0 0 30 64" aria-hidden="true">
              <path fill={value} d="M9 21L13 4q2-2 4 0l4 17z" />
              <path fill={value} d="M4 24q0-3 3-3h16q3 0 3 3v44H4z" />
              <path className="band" d="M4 33h22" />
            </svg>
          </button>
        ))}
      </div>
      <div className="tools" role="group" aria-label="筆刷、橡皮擦與復原">
        {WIDTHS.map(([value, name]) => (
          <button key={value} className="swatch" aria-label={name} aria-pressed={width === value}
            onClick={() => setWidth(value)}>
            <i style={{ width: 4 + value / 3, height: 4 + value / 3 }} />
          </button>
        ))}
        <span className="spacer" />
        <button className="tool" aria-pressed={color === ERASER} onClick={() => setColor(ERASER)}>橡皮擦</button>
        <button className="tool" disabled={disabled} onClick={undo}>復原</button>
        <button className="tool" disabled={disabled} onClick={clear}>清除</button>
      </div>
    </div>
  )
}
