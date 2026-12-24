import { LINES } from '@/lib/marketing/buddy/lines'
import type { Buddies } from '@/lib/marketing/space'
import s from './myspace.module.css'

// Somebody's buddies as they stand in a room, beside an avatar or in the lobby: their pictures side by side, breathing,
// a shadow under each. Facing −1 turns them round. The moving ones are the page's own (components/mkt/buddy).

export const buddyName = (b: Buddies, k: Buddies['who'][number]) => b.names[k] || LINES[k].name
export const buddyNames = (b: Buddies) => b.who.map(k => buddyName(b, k)).join(' · ')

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
