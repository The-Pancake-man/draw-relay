import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { Clock } from '../art/Mascots'
import { ErrorNote, Page } from '../components/Notice'
import { useAction } from '../hooks/useAction'
import { api } from '../lib/api'

/** 裁判入口：建立新房間，或用 PIN 接手現有房間 */
export function Host() {
  const navigate = useNavigate()
  const [pin, setPin] = useState('')
  const { busy, error, run } = useAction()

  function create(e: FormEvent) {
    e.preventDefault()
    void run(async () => {
      const { code } = await api.createRoom(pin)
      navigate(`/host/${code}`)
    })
  }

  return (
    <Page>
      <header className="hello"><Clock /><h1>裁判控場</h1></header>
      <form onSubmit={create} className="stack sheet">
        <h2>建立新房間</h2>
        <label htmlFor="new-pin">設定裁判 PIN（6 位數字）</label>
        <PinInput id="new-pin" value={pin} onChange={setPin} />
        <p className="hint">換另一台電腦或 iPad 控場時，要輸入這組 PIN。</p>
        <button disabled={busy || pin.length !== 6}>建立房間</button>
        <ErrorNote text={error} />
      </form>
      <ClaimForm onDone={(code) => navigate(`/host/${code}`)} />
      <Link to="/" className="foot-link">回首頁</Link>
    </Page>
  )
}

export function ClaimForm({ code: fixed, onDone }: { code?: string; onDone: (code: string) => void }) {
  const [code, setCode] = useState(fixed ?? '')
  const [pin, setPin] = useState('')
  const { busy, error, run } = useAction()
  const roomCode = code.trim().toUpperCase()

  function submit(e: FormEvent) {
    e.preventDefault()
    void run(async () => {
      await api.claimHost(roomCode, pin)
      onDone(roomCode)
    })
  }

  return (
    <form onSubmit={submit} className="stack sheet">
      <h2>接手控場</h2>
      <label htmlFor="claim-code">房間代碼</label>
      <input id="claim-code" className="code-input" value={code} maxLength={4} readOnly={!!fixed}
        autoCapitalize="characters" autoComplete="off" onChange={(e) => setCode(e.target.value)} />
      <label htmlFor="claim-pin">裁判 PIN</label>
      <PinInput id="claim-pin" value={pin} onChange={setPin} />
      <button disabled={busy || roomCode.length !== 4 || pin.length !== 6}>接手控場</button>
      <ErrorNote text={error} />
    </form>
  )
}

function PinInput({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  return (
    <input id={id} className="code-input" value={value} maxLength={6} inputMode="numeric"
      autoComplete="off" onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))} />
  )
}
