import { useParams } from 'react-router'

export function Screen() {
  const { code } = useParams()
  return (
    <main className="page">
      <h1>房間 {code}</h1>
      <p>投影畫面，下一步會顯示加入用的 QR Code。</p>
    </main>
  )
}
