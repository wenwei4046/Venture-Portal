import { ASSIGN_ID, NEXT_ID, PIC_ID } from '@/lib/marketing/flow'
import { ASK_KINDS, COL_KINDS, type AskKind } from '@/lib/marketing/flow-doc'
import type { FlowPerson } from '@/lib/marketing/flows'
import { NOBODY } from '@/lib/marketing/task-doc'
import type { ColType } from '@/lib/marketing/tasks'
import { loginNote, mateNote } from '@/lib/marketing/work-list'
import type { DropItem, DropList } from '../frame/Drop'

// What every choice about a stage offers (note 08), in the Builder and in New Task alike: how long, who, who says yes, what kind
// of thing it asks for.

/** So many people that the list searches itself. */
const MANY = 10
const LENGTHS = [1, 2, 3, 4, 5, 6, 7, 8, 10, 14]

export const daysList = (now: number, pick: (n: number) => void, end = false): DropList => ({
  label: 'Days', now: String(now), end, pick: v => pick(Number(v)),
  items: [...new Set([...LENGTHS, now])].sort((a, b) => a - b).map(n => ({ v: String(n), name: `${n} day${n === 1 ? '' : 's'}` })),
})

const face = (p: FlowPerson): DropItem => ({ v: p.id, name: p.name, face: { letter: p.name.charAt(0), hue: p.hue } })

/** Who does it, each with what they have in hand; `later`: a workflow may leave it to be chosen. */
export const whoList = (people: readonly FlowPerson[], now: string | null, pick: (id: string | null) => void, later = false): DropList => ({
  label: 'Assignee', now: now ?? '', find: people.length > MANY, pick: v => pick(v || null),
  items: [...people.map(p => ({ ...face(p), note: mateNote(p) })), ...(later ? [{ v: '', name: NOBODY, icon: 'none' as const, gap: true }] : [])],
})

/** Who says yes at a place: the managers, then the rest of the team, the PIC; `taken`: those who say yes already. */
export function yesList(people: readonly FlowPerson[], now: string | null, pick: (id: string | null) => void, { taken = [], later = false, end = false }: { taken?: readonly string[]; later?: boolean; end?: boolean } = {}): DropList {
  const free = people.filter(p => p.id === now || !taken.includes(p.id))
  const yes = (p: FlowPerson): DropItem => ({ ...face(p), note: loginNote(p) })
  const rest = free.filter(p => !p.leads).map(yes)
  if (rest.length) rest[0].gap = true
  const has = (id: string) => id !== now && taken.includes(id)
  return {
    label: 'Approval', now: now ?? '', end, find: people.length > MANY, pick: v => pick(v || null),
    items: [
      ...(now !== null || !later ? [{ v: '', name: 'No approval', icon: 'none' as const }] : []),
      ...free.filter(p => p.leads).map(yes), ...rest,
      ...(has(PIC_ID) ? [] : [{ v: PIC_ID, name: 'PIC', icon: 'user' as const, gap: true }]),
      ...(later ? [{ v: ASSIGN_ID, name: NOBODY, icon: 'none' as const }] : []),
      ...(now === NEXT_ID ? [{ v: NEXT_ID, name: 'Next stage', icon: 'right' as const }] : []),
    ],
  }
}

export const kindList = (now: AskKind | null, pick: (k: AskKind) => void): DropList =>
  ({ label: 'Type', now: now ?? '', pick: v => pick(v as AskKind), items: ASK_KINDS.map(k => ({ v: k.kind, name: k.name, icon: k.kind })) })
export const colList = (now: ColType, pick: (t: ColType) => void): DropList =>
  ({ label: 'Type', now, pick: v => pick(v as ColType), items: COL_KINDS.map(k => ({ v: k.type, name: k.name, icon: k.icon })) })

/** A list pasted from a chat or a sheet, a line each, without its bullets and numbers; none when it is one line. */
export function pasted(text: string): string[] {
  const lines = text.split(/[\r\n]+/).map(x => x.replace(/^\s*(?:[-*•·▪☐]+|\d+\s*[.)、:])\s*/, '').trim()).filter(Boolean)
  return lines.length > 1 ? lines : []
}
/** A key that only ends a word being composed (Chinese, Japanese) is no key of ours. */
export const composing = (e: { nativeEvent: { isComposing?: boolean }; keyCode: number }) => !!e.nativeEvent.isComposing || e.keyCode === 229
