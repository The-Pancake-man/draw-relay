import { ensureSession, supabase } from './supabase'

export type Phase =
  | 'lobby' | 'prompt' | 'drawing' | 'guessing' | 'reviewing' | 'summary' | 'replay' | 'finished'

export interface PlayerInfo {
  id: string
  nickname: string
  online: boolean
  active: boolean
  /** 例如 rabbit-3，還沒選過就是 null */
  avatar?: string | null
  /** 這個階段需要他動作 */
  in_turn: boolean
  /** 只有裁判拿得到。null 代表舊玩家，要重新產生 */
  rejoin_code?: string | null
  done: boolean
}

export type Verdict = 'correct' | 'half' | 'wrong' | 'skipped'

export interface ChainInfo {
  index: number
  total: number
  owner: string
  image_path: string | null
  /** 猜題結束後才會有 */
  prompt: string | null
}

export interface ReviewInfo {
  index: number
  count: number
  mode: 'sequential' | 'rejudge'
  nickname: string
  answer: string
  elapsed_ms: number
  verdict: Verdict | null
}

export interface ResultRow {
  player_id: string
  nickname: string
  answer: string | null
  elapsed_ms: number | null
  verdict: Verdict
  speed_rank: number | null
  points: number
}

export interface ReplayInfo {
  frames: { round: number; artist: string; image_path: string | null }[]
}

export interface StandingRow {
  player_id: string
  nickname: string
  points: number
  rank: number
}

/** 這一刻輪到自己做的事。資料庫只會回傳自己看得到的部分。 */
export interface Task {
  my_prompt?: string | null
  step_id?: string
  status?: 'pending' | 'submitted' | 'missed'
  upload_prefix?: string
  prompt?: string
  image_path?: string
  guess?: 'pending' | 'submitted' | 'skipped' | 'owner' | 'saw_prompt' | 'absent'
  answer?: string | null
}

export interface RoomView {
  code: string
  phase: Phase
  version: number
  role: 'player' | 'judge' | 'guest'
  server_now: string
  phase_starts_at: string | null
  phase_deadline: string | null
  advance_at: string | null
  round: number
  rounds: number
  task: Task | null
  chain: ChainInfo | null
  review: ReviewInfo | null
  results: ResultRow[] | null
  standings: StandingRow[] | null
  replay: ReplayInfo | null
  /** 伺服器時間減本機時間（毫秒），倒數以伺服器為準 */
  clock_offset: number
  expected_players: number
  min_players: number
  me: { id: string; nickname: string; rejoin_code: string | null } | null
  players: PlayerInfo[]
}

async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  await ensureSession()
  const { data, error } = await supabase.rpc(name, args)
  if (error) throw error
  return data as T
}

export const api = {
  getView: async (code: string): Promise<RoomView> => {
    await ensureSession()
    const sent = Date.now()
    const view = await rpc<RoomView>('get_room_view', { p_code: code })
    return { ...view, clock_offset: Date.parse(view.server_now) - (sent + Date.now()) / 2 }
  },
  createRoom: (pin: string) => rpc<{ code: string }>('create_room', { p_pin: pin }),
  claimHost: (code: string, pin: string) => rpc<void>('claim_host', { p_code: code, p_pin: pin }),
  join: (code: string, nickname: string) =>
    rpc<void>('join_room', { p_code: code, p_nickname: nickname }),
  rejoin: (code: string, nickname: string, rejoinCode: string) =>
    rpc<void>('rejoin_room', { p_code: code, p_nickname: nickname, p_rejoin_code: rejoinCode }),
  reissueCode: (code: string, playerId: string) =>
    rpc<void>('reissue_rejoin_code', { p_code: code, p_player_id: playerId }),
  removePlayer: (code: string, playerId: string) =>
    rpc<void>('remove_player', { p_code: code, p_player_id: playerId }),
  startGame: (code: string, version: number) =>
    rpc<void>('start_game', { p_code: code, p_version: version }),
  setAvatar: (code: string, avatar: string) =>
    rpc<void>('set_avatar', { p_code: code, p_avatar: avatar }),
  submitPrompt: (code: string, prompt: string) =>
    rpc<void>('submit_prompt', { p_code: code, p_prompt: prompt }),
  /** path 傳 null 代表交白卷 */
  submitDrawing: (code: string, stepId: string, path: string | null) =>
    rpc<void>('submit_drawing', { p_code: code, p_step_id: stepId, p_path: path }),
  uploadDrawing: async (prefix: string, png: Blob): Promise<string> => {
    await ensureSession()
    const random = Math.random().toString(36).slice(2) + Date.now().toString(36)
    const path = `${prefix}/${random}.png`
    const { error } = await supabase.storage.from('drawings').upload(path, png, { contentType: 'image/png' })
    if (error) throw error
    return path
  },
  downloadDrawing: async (path: string): Promise<Blob> => {
    await ensureSession()
    const { data, error } = await supabase.storage.from('drawings').download(path)
    if (error) throw error
    return data
  },
  /** answer 傳 null 代表時間到還是空白 */
  submitGuess: (code: string, chainIndex: number, answer: string | null) =>
    rpc<void>('submit_guess', { p_code: code, p_chain_index: chainIndex, p_answer: answer }),
  judge: (code: string, version: number, verdict: Verdict) =>
    rpc<void>('judge_guess', { p_code: code, p_version: version, p_verdict: verdict }),
  rejudge: (code: string, version: number, playerId: string) =>
    rpc<void>('rejudge', { p_code: code, p_version: version, p_player_id: playerId }),
  lockChain: (code: string, version: number) =>
    rpc<void>('lock_chain', { p_code: code, p_version: version }),
  unlockChain: (code: string, version: number) =>
    rpc<void>('unlock_chain', { p_code: code, p_version: version }),
  nextChain: (code: string, version: number) =>
    rpc<void>('next_chain', { p_code: code, p_version: version }),
  /** 只切換全場要不要進入回放模式，看哪一張由每個人自己選 */
  setReplay: (code: string, version: number, on: boolean) =>
    rpc<void>('set_replay', { p_code: code, p_version: version, p_step: on ? 0 : null, p_auto: false }),
  extendTime: (code: string, version: number) =>
    rpc<void>('extend_time', { p_code: code, p_version: version }),
  endNow: (code: string, version: number) =>
    rpc<void>('end_now', { p_code: code, p_version: version }),
  setActive: (code: string, playerId: string, active: boolean) =>
    rpc<void>('set_player_active', { p_code: code, p_player_id: playerId, p_active: active }),
  resetToLobby: (code: string) => rpc<void>('reset_to_lobby', { p_code: code }),
}

/** 把錯誤轉成玩家看得懂的話。P0001 是我們在資料庫裡自己寫的中文訊息。 */
export function errorText(e: unknown): string {
  const err = e as { code?: string; message?: string; status?: number }
  if (err.code === 'P0001' && err.message) return err.message
  if (err.code === 'anonymous_provider_disabled')
    return 'Supabase 還沒開啟匿名登入（Allow anonymous sign-ins）。'
  if (err.status === 429) return '短時間內太多人登入，請稍等一下再試。'
  if (err.code === 'PGRST202') return '資料庫還沒建立好，請到 SQL Editor 依序執行 supabase/migrations 裡的檔案。'
  if (/fetch|network|load failed/i.test(err.message ?? '')) return '連不上伺服器，請檢查網路。'
  return `發生錯誤：${err.message ?? '未知原因'}`
}

/** 網路不穩時多試幾次。資料庫明確拒絕（P0001）就不再試。 */
export async function retry<T>(fn: () => Promise<T>): Promise<T> {
  for (let n = 1; ; n++) {
    try {
      return await fn()
    } catch (e) {
      if (n >= 4 || (e as { code?: string }).code === 'P0001') throw e
      await new Promise((r) => setTimeout(r, 400 * n))
    }
  }
}

/** 給朋友的加入連結。openExternalBrowser=1 會讓 LINE 改用手機的瀏覽器開啟。 */
export const inviteUrl = (code: string) =>
  `${location.origin}${location.pathname}?openExternalBrowser=1#/r/${code}`
