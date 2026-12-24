import { Link, useParams } from 'react-router'

export function Player() {
  const { code } = useParams()
  return (
    <main className="page">
      <h1>房間 {code}</h1>
      <p>玩家畫面，下一步會接上大廳。</p>
      <Link to="/">回首頁</Link>
    </main>
  )
}
