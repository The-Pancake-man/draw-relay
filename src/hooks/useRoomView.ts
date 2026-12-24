import { useCallback, useEffect, useRef, useState } from 'react'
import { api, errorText, type RoomView } from '../lib/api'
import { ensureSession, supabase } from '../lib/supabase'

const POLL_MS = 5000

/** 房間狀態。收到廣播就重抓，另外每 5 秒輪詢一次，廣播漏掉也不會卡住。 */
export function useRoomView(code: string) {
  const [view, setView] = useState<RoomView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const latest = useRef(0)

  const refresh = useCallback(async () => {
    const id = ++latest.current
    try {
      const next = await api.getView(code)
      if (id !== latest.current) return // 有更新的請求，丟掉這份舊的
      setView(next)
      setError(null)
    } catch (e) {
      if (id === latest.current) setError(errorText(e))
    }
  }, [code])

  useEffect(() => {
    let stopped = false
    let channel: ReturnType<typeof supabase.channel> | null = null
    setView(null)
    void refresh()

    ensureSession()
      .then(() => {
        if (stopped) return
        channel = supabase
          .channel(`room:${code}`, { config: { private: true } })
          .on('broadcast', { event: 'changed' }, () => void refresh())
          .subscribe()
      })
      .catch(() => {}) // 登入失敗的訊息由 refresh 顯示

    const timer = setInterval(() => void refresh(), POLL_MS)
    const onWake = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    document.addEventListener('visibilitychange', onWake)
    window.addEventListener('online', onWake)
    return () => {
      stopped = true
      latest.current++
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onWake)
      window.removeEventListener('online', onWake)
      if (channel) void supabase.removeChannel(channel)
    }
  }, [code, refresh])

  return { view, error, refresh }
}
