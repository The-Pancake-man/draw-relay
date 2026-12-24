import { useCallback, useEffect, useRef, useState } from 'react'
import { api, errorText, type RoomView } from '../lib/api'
import { ensureSession, supabase } from '../lib/supabase'

/** 房間狀態。收到廣播就重抓，另外定時輪詢，廣播漏掉也不會卡住。 */
export function useRoomView(code: string, pollMs = 5000) {
  const [view, setView] = useState<RoomView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const sent = useRef(0)
  const applied = useRef(0)

  const refresh = useCallback(async () => {
    const id = ++sent.current
    try {
      const next = await api.getView(code)
      if (id <= applied.current) return // 已經有更新的結果，丟掉這份舊的
      applied.current = id
      setView(next)
      setError(null)
    } catch (e) {
      if (id > applied.current) setError(errorText(e))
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

    const timer = setInterval(() => void refresh(), pollMs)
    const onWake = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    document.addEventListener('visibilitychange', onWake)
    window.addEventListener('online', onWake)
    return () => {
      stopped = true
      applied.current = sent.current
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onWake)
      window.removeEventListener('online', onWake)
      if (channel) void supabase.removeChannel(channel)
    }
  }, [code, refresh, pollMs])

  // 時間到就主動來抓，順便觸發資料庫推進。加一點隨機時間，避免全部同時送出。
  const advanceAt = view?.advance_at
  const offset = view?.clock_offset ?? 0
  useEffect(() => {
    if (!advanceAt) return
    const wait = Date.parse(advanceAt) - (Date.now() + offset)
    if (wait < 0) return
    const timer = setTimeout(() => void refresh(), wait + 100 + Math.random() * 600)
    return () => clearTimeout(timer)
  }, [advanceAt, offset, refresh])

  return { view, error, refresh }
}
