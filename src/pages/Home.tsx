import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'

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
      <h1>畫圖接龍走鐘猜題</h1>
      <form onSubmit={join} className="stack">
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
      <Link to="/host">我是裁判</Link>
    </main>
  )
}
