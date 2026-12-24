import { Link } from 'react-router'

export function Host() {
  return (
    <main className="page">
      <h1>裁判控場</h1>
      <p>下一步會在這裡建立房間、輸入 PIN。</p>
      <Link to="/">回首頁</Link>
    </main>
  )
}
