import { loginNote, type MktMate, type WorkRow } from '@/lib/marketing/work-list'
import type { DropList } from '../frame/Drop'

/** So many at the most (mkt_in_charge_set, mkt_task_notify). */
const MOST = 20

type Mate = Pick<MktMate, 'id' | 'name' | 'hue' | 'login'>

/** Some of the team, ticked one after the other: the list stays, and each press says at once who they are now. `gone`: whoever has left
 * and is one of them still — there until they are taken off. */
export function teamList({ label, now, mates, gone = [], end, keep }: {
  label: string
  now: readonly string[]
  mates: readonly Mate[]
  gone?: readonly Mate[]
  end?: boolean
  keep: (to: string[]) => void
}): DropList {
  const here = [...gone.filter(m => now.includes(m.id) && !mates.some(x => x.id === m.id)).map(m => ({ ...m, note: undefined })), ...mates.map(m => ({ ...m, note: loginNote(m) }))]
  return {
    label, end, has: v => now.includes(v),
    items: here.map(m => ({
      v: m.id, name: m.name, face: { letter: m.name.charAt(0), hue: m.hue }, note: m.note, off: !now.includes(m.id) && now.length >= MOST,
      do: again => {
        const to = now.includes(m.id) ? now.filter(x => x !== m.id) : [...now, m.id]
        again(teamList({ label, now: to, mates, gone, end, keep }))
        keep(to)
      },
    })),
  }
}

/** Who is in charge of the task a row is of, from its right click: whoever has left stands there by the name the row has of them. */
export const leadList = (r: Pick<WorkRow, 'leads' | 'charge'>, mates: readonly Mate[], keep: (to: string[]) => void): DropList => {
  const names = r.charge.split(', ')
  return teamList({ label: 'In charge', now: r.leads, mates, gone: r.leads.map((id, i) => ({ id, name: names[i] || 'Somebody', hue: 0, login: true })), keep })
}
