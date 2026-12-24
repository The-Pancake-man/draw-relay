import { createClient } from '@supabase/supabase-js'
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../../supabase.config'

const url = SUPABASE_URL.trim()
const key = SUPABASE_PUBLISHABLE_KEY.trim()

export const configProblem =
  !url || !key
    ? 'supabase.config.ts 還沒填 Supabase 網址和金鑰。'
    : !/^https?:\/\/[^/]+\/?$/.test(url)
      ? 'Supabase 網址格式不對，應該像 https://abcdefgh.supabase.co，後面不加任何路徑。'
      : key.startsWith('sb_secret_')
        ? '這是 secret 金鑰，不能放在網頁上。請換成 sb_publishable_ 開頭的，並到後台刪除這把 secret。'
        : null

// 測試用：網址加 ?as=p1、?as=p2，就能在同一個瀏覽器扮演不同玩家
const actor = new URLSearchParams(location.search).get('as') ?? 'main'
export const storagePrefix = `draw-relay:${actor}:`

export const supabase = createClient(
  configProblem ? 'http://localhost' : url,
  configProblem ? 'missing' : key,
  { auth: { storageKey: `${storagePrefix}auth`, detectSessionInUrl: false } },
)

let pending: Promise<void> | null = null

/** 確保已匿名登入。同時呼叫多次也只會登入一次。 */
export function ensureSession(): Promise<void> {
  pending ??= (async () => {
    const { data } = await supabase.auth.getSession()
    if (data.session) return
    const { error } = await supabase.auth.signInAnonymously()
    if (error) throw error
  })().finally(() => {
    pending = null
  })
  return pending
}
