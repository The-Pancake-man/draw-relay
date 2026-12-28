import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { Rules } from '../components/Rules'
import { DriftStrip } from '../art/Mascots'

export function Home() {
  const [code, setCode] = useState('')
  const navigate = useNavigate()
  const roomCode = code.trim().toUpperCase()

  function join(e: FormEvent) {
    e.preventDefault()
    if (roomCode) navigate(`/r/${encodeURIComponent(roomCode)}`)
  }

  return (
    <main className="page">
      <h1 className="title">畫圖接龍<br />走鐘猜題</h1>
      <DriftStrip />
      <p className="lead">一個題目傳五棒，最後那張還猜得出來嗎？</p>
      <form onSubmit={join} className="stack sheet">
        <label htmlFor="code">房間代碼</label>
        <input
          id="code"
          className="code-input"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          autoCapitalize="characters"
          autoComplete="off"
          maxLength={4}
        />
        <button disabled={!roomCode}>加入遊戲</button>
      </form>
      <Rules className="secondary wide-button" />
      <Link to="/host" className="foot-link">我是裁判</Link>
    </main>
  )
}
