import { LINES } from '@/lib/marketing/buddy/lines'
import type { Buddies } from '@/lib/marketing/space'
import s from './lobby.module.css'

// Somebody's buddies beside an avatar or in the lobby: their pictures side by side, breathing, a shadow under each. Facing −1
// turns them round. (The desktop's went with its board on 27 Dec 2026.)

export const buddyNames = (b: Buddies) => b.who.map(k => b.names[k] || LINES[k].name).join(' · ')

export default function BuddyPics({ of, size, facing = 1 }: { of: Buddies; size: number; facing?: 1 | -1 }) {
  return (
    <div className={s.pics} aria-hidden="true">
      {of.who.map((k, i) => (
        <div key={k} className={s.pic} style={{ width: size, marginLeft: i ? -Math.round(size * 0.22) : 0 }}>
          <img src={`/buddies/${k}.webp`} alt="" width={size} height={size} className={s.picImg}
            style={{ animationDelay: `${-i * 0.7}s`, ['--face' as string]: facing }} />
        </div>
      ))}
    </div>
  )
}
