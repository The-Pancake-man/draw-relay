export const SIZE = 800 // 畫布固定 800×800，每支手機畫出來的圖都一樣大

export interface Stroke {
  color: string
  width: number
  /** x, y, x, y… 空陣列代表「全部清除」 */
  points: number[]
}

export const COLORS = [
  ['#1a1a1a', '黑'], ['#e03131', '紅'], ['#f08c00', '橘'], ['#ffd43b', '黃'],
  ['#2f9e44', '綠'], ['#1c7ed6', '藍'], ['#7048e8', '紫'], ['#f783ac', '粉紅'],
  ['#ffd8b1', '膚色'], ['#8b5a2b', '咖啡'], ['#868e96', '灰'],
] as const
export const ERASER = '#ffffff'
export const WIDTHS = [[6, '細'], [14, '中'], [30, '粗'], [64, '特粗']] as const

export function wipe(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, SIZE, SIZE)
}

/** 畫出第 i 個點帶來的那一小段。即時畫和重畫走同一條路，結果才會一樣。 */
export function drawPoint(ctx: CanvasRenderingContext2D, s: Stroke, i: number) {
  const p = s.points
  const x = p[i * 2]!, y = p[i * 2 + 1]!
  if (i === 0) {
    ctx.fillStyle = s.color
    ctx.beginPath()
    ctx.arc(x, y, s.width / 2, 0, Math.PI * 2)
    ctx.fill()
    return
  }
  const px = p[i * 2 - 2]!, py = p[i * 2 - 1]!
  ctx.strokeStyle = s.color
  ctx.lineWidth = s.width
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  if (i === 1) {
    ctx.moveTo(px, py)
  } else {
    // 用兩點的中點當起訖，線條會比較圓滑
    ctx.moveTo((p[i * 2 - 4]! + px) / 2, (p[i * 2 - 3]! + py) / 2)
    ctx.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2)
  }
  if (i === 1) ctx.lineTo((px + x) / 2, (py + y) / 2)
  ctx.stroke()
}

/** 收筆：補上最後半段，讓線條停在手指離開的位置 */
export function drawEnd(ctx: CanvasRenderingContext2D, s: Stroke) {
  const p = s.points, n = p.length
  if (n < 4) return
  ctx.strokeStyle = s.color
  ctx.lineWidth = s.width
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo((p[n - 4]! + p[n - 2]!) / 2, (p[n - 3]! + p[n - 1]!) / 2)
  ctx.lineTo(p[n - 2]!, p[n - 1]!)
  ctx.stroke()
}

export function redraw(ctx: CanvasRenderingContext2D, strokes: Stroke[]) {
  wipe(ctx)
  for (const s of strokes) {
    if (s.points.length === 0) wipe(ctx)
    for (let i = 0; i < s.points.length / 2; i++) drawPoint(ctx, s, i)
    drawEnd(ctx, s)
  }
}

/** 最後一次清除之後，有沒有用橡皮擦以外的顏色畫過 */
export function hasInk(strokes: Stroke[]) {
  const lastClear = strokes.map((s) => s.points.length === 0).lastIndexOf(true)
  return strokes.slice(lastClear + 1).some((s) => s.color !== ERASER)
}
