import { Avatar } from '../art/Avatar'
import type { RoomView } from '../lib/api'

/** 用暱稱找出那位玩家的角色。同一房間的暱稱不會重複。 */
export function PlayerAvatar({ view, name }: { view: RoomView; name: string }) {
  const p = view.players.find((x) => x.nickname === name)
  return p ? <Avatar id={p.id} avatar={p.avatar} /> : null
}

/** 角色加名字，放在句子裡用 */
export function Who({ view, name }: { view: RoomView; name: string }) {
  return <span className="who-tag"><PlayerAvatar view={view} name={name} /><b>{name}</b></span>
}
