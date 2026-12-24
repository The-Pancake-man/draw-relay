import type { ReactNode } from 'react'
import { Link } from 'react-router'

export function ErrorNote({ text }: { text: string | null }) {
  return text ? <p className="error" role="alert">{text}</p> : null
}

/** 還沒拿到房間資料時的畫面 */
export function RoomLoading({ error }: { error: string | null }) {
  return (
    <main className="page">
      {error ? <ErrorNote text={error} /> : <p>讀取房間中…</p>}
      <Link to="/">回首頁</Link>
    </main>
  )
}

export function OfflineBar({ error }: { error: string | null }) {
  return error ? <p className="offline" role="status">{error} 正在自動重試…</p> : null
}

export function Page({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return <main className={wide ? 'page wide' : 'page'}>{children}</main>
}
