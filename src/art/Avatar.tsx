import { Cat, ClockFriend, Crayon, Dog, Gift, Monster, Mouse, Rabbit } from './Mascots'
import { Reindeer, Snowman } from './Winter'

// 順序和代號要和資料庫 0007_more_avatars.sql 的檢查規則一致
export const KINDS = [
  ['clock', '鬧鐘', ClockFriend], ['crayon', '蠟筆', Crayon], ['gift', '禮物', Gift],
  ['mouse', '老鼠', Mouse], ['rabbit', '兔子', Rabbit], ['dog', '狗狗', Dog],
  ['cat', '貓咪', Cat], ['monster', '小怪', Monster], ['reindeer', '麋鹿', Reindeer], ['snowman', '雪人', Snowman],
] as const
export const COLORS = [
  ['#7fc8f0', '藍'], ['#6fcfa8', '綠'], ['#ffb45b', '橘'],
  ['#c3a6f2', '紫'], ['#ff9db0', '粉紅'], ['#d3d9e0', '淺灰'],
] as const

/** 玩家選的角色；還沒選就依 id 自動分配，每次結果都一樣 */
export function resolveAvatar(id: string, avatar?: string | null) {
  const [kind, color] = avatar?.split('-') ?? []
  const picked = KINDS.findIndex(([name]) => name === kind)
  if (picked >= 0 && COLORS[Number(color)]) return { kind: picked, color: Number(color) }
  let n = 2166136261
  for (const c of id) n = Math.imul(n ^ c.charCodeAt(0), 16777619)
  n = (n ^ (n >>> 15)) >>> 0
  return { kind: Math.floor(n / COLORS.length) % KINDS.length, color: n % COLORS.length }
}

export function Avatar({ id, avatar }: { id: string; avatar?: string | null }) {
  const { kind, color } = resolveAvatar(id, avatar)
  const Character = KINDS[kind]![2]
  return <Character className="avatar" color={COLORS[color]![0]} />
}
