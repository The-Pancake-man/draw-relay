// 倒數滴答聲。用瀏覽器直接合成，不需要音檔。只在裁判頁使用。
let ctx: AudioContext | null = null
const listeners = new Set<() => void>()

export const audioReady = () => ctx?.state === 'running'
export function onAudioChange(fn: () => void) {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

/** 瀏覽器規定要先點過畫面才能出聲，所以在裁判頁的每次點擊都順便啟用 */
function unlock() {
  if (!location.hash.startsWith('#/host')) return // 玩家的手機不碰聲音，免得打斷他們的音樂
  try {
    if (!ctx) {
      ctx = new AudioContext()
      ctx.onstatechange = () => listeners.forEach((fn) => fn())
    }
    if (ctx.state !== 'running') void ctx.resume()
  } catch {
    // 不支援就沒有聲音，不影響遊戲
  }
}
for (const type of ['pointerdown', 'pointerup', 'keydown']) window.addEventListener(type, unlock)

/** 在 delay 秒後發出一聲。滴、答的音高不同。 */
function tickAt(delay: number, high: boolean): OscillatorNode {
  const audio = ctx!
  const at = audio.currentTime + delay
  const osc = audio.createOscillator()
  const gain = audio.createGain()
  osc.type = 'triangle'
  osc.frequency.setValueAtTime(high ? 1900 : 1350, at)
  osc.frequency.exponentialRampToValueAtTime(high ? 950 : 675, at + 0.05)
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(0.7, at + 0.003)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.09)
  osc.connect(gain).connect(audio.destination)
  osc.start(at)
  osc.stop(at + 0.1)
  return osc
}

/** 一次排好最後 10 秒的聲音，視窗在背景時也準時。回傳取消用的函式。 */
export function scheduleTicks(msLeft: number): () => void {
  if (!audioReady()) return () => {}
  const nodes: OscillatorNode[] = []
  for (let left = 10; left >= 1; left--) {
    const delay = (msLeft - left * 1000) / 1000
    if (delay >= 0) nodes.push(tickAt(delay, left % 2 === 0))
  }
  return () => nodes.forEach((n) => n.disconnect())
}

export const SAMPLE_MS = 2000

/** 試聽四聲。第一次點擊時聲音可能還在啟用中，所以等它好了再播。 */
export async function playSample() {
  unlock()
  if (!ctx) return
  try {
    if (ctx.state !== 'running') await ctx.resume()
    for (let i = 0; i < 4; i++) tickAt(0.05 + i * 0.5, i % 2 === 0)
  } catch {
    // 不支援就沒有聲音
  }
}
