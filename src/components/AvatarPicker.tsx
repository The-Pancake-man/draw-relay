import { useState } from 'react'
import { COLORS, KINDS, resolveAvatar } from '../art/Mascots'
import { useAction } from '../hooks/useAction'
import { api, type RoomView } from '../lib/api'
import { ErrorNote } from './Notice'

/** 在大廳選角色和顏色，點了就存，開始遊戲後固定 */
export function AvatarPicker({ view, refresh }: { view: RoomView; refresh: () => Promise<void> }) {
  const me = view.players.find((p) => p.id === view.me!.id)
  const [choosing, setChoosing] = useState<string | null>(null) // 存檔中先顯示新的選擇
  const { busy, error, run } = useAction()
  const { kind, color } = resolveAvatar(view.me!.id, choosing ?? me?.avatar)

  const choose = (nextKind: number, nextColor: number) => {
    const avatar = `${KINDS[nextKind]![0]}-${nextColor}`
    void run(async () => {
      setChoosing(avatar)
      try {
        await api.setAvatar(view.code, avatar)
        await refresh()
      } finally {
        setChoosing(null)
      }
    })
  }

  return (
    <section className="card picker" aria-label="選角色">
      <p>選一個角色</p>
      <div className="kinds">
        {KINDS.map(([id, name, Character], i) => (
          <button key={id} aria-pressed={i === kind} disabled={busy} onClick={() => choose(i, color)}>
            <Character color={COLORS[color]![0]} />{name}
          </button>
        ))}
      </div>
      <div className="hues">
        {COLORS.map(([value, name], i) => (
          <button key={value} aria-label={name} aria-pressed={i === color} disabled={busy}
            onClick={() => choose(kind, i)}><i style={{ background: value }} /></button>
        ))}
      </div>
      <ErrorNote text={error} />
    </section>
  )
}
