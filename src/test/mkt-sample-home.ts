import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { SAMPLE_TODAY, sampleStaff } from './mkt-sample'

// The handoff's made-up homes (docs/design_handoff_marketing_view_v2/sample-data/homes.json, and the class of Home.dc.html),
// answered as the database answers them — `mkt_homes()`, `mkt_chat_list()`, `mkt_chat_thread()`, `mkt_buddy()` — so a test
// reads them through the same parsers as the page, and the page drawn with them can be held against pictures 03a–03i.

type Put = [x: number, at: number, turned?: number, dye?: number]
const HOMES = (JSON.parse(readFileSync(join(process.cwd(), 'docs/design_handoff_marketing_view_v2/sample-data/homes.json'), 'utf8')) as { homes: Record<string, [string, string, Record<string, Put>, string]> }).homes
const WHO: Record<string, string[]> = { Rachel: ['rabbit', 'tiger'], Siti: ['goat'], Ali: ['dog'], Jason: ['monkey'], Aina: ['pig'], Mei: ['snake'], Hafiz: ['horse'], 'Wei Lun': ['dragon'] }
const WON: Record<string, Record<string, number>> = {
  Rachel: { ontime: 14, first: 14, help: 5 }, Siti: { ontime: 13, first: 13, help: 10 }, Ali: { ontime: 5, first: 5, help: 3, reel: 2 }, Jason: { ontime: 11, first: 11, help: 3, idea: 7 },
  Aina: { ontime: 13, first: 13, help: 7 }, Mei: { ontime: 3, first: 3, reel: 2, idea: 2 }, Hafiz: { ontime: 4, first: 4, help: 3 }, 'Wei Lun': { ontime: 1, first: 1, idea: 1 },
}
const id = (name: string) => sampleStaff(name) as string
const room = (name: string) => {
  const [wall, floor, has, art] = HOMES[name]
  return { wall, floor, art, has: Object.fromEntries(Object.entries(has).map(([k, v]) => [k, [v[0], v[1], v[2] ?? 0, v[3] ?? 0]])) }
}
const title = (name: string) => (name === 'Rachel' ? 'MARKETING MANAGER' : 'MARKETING EXECUTIVE')

/** `mkt_homes()` as `me` is answered. */
export const sampleHomes = (me: string | null = 'Rachel') => ({
  me: me ? { staff: id(me), first: me, room: room(me), cups: WON[me], likes: 2 } : { staff: null, first: null, room: null, cups: {}, likes: 0 },
  models: [],
  people: Object.keys(HOMES).filter(n => WHO[n] && n !== me).sort().map(n => ({
    staff: id(n), first: n, title: title(n), buddy: { on: true, who: WHO[n], names: {} }, room: room(n), models: [], cups: WON[n], likes: 1, liked: false,
  })),
})

const at = (time: string) => `${SAMPLE_TODAY}T${time}:00+08:00`
const SAID: { t: string; who: string; text?: string; data?: Record<string, unknown> }[] = [
  { t: '14:32', who: 'Jason', text: 'Who left the slide in the middle of the park' }, { t: '14:33', who: 'Wei Lun', text: 'Not me. Minty is still on it' },
  { t: '15:10', who: 'Siti', text: 'fed Rachel\'s rabbit an ice cream', data: { fed: id('Rachel'), pet: 'rabbit', food: 'icecream' } }, { t: '15:42', who: 'Siti', text: 'Year end reel is approved!! Snacks for everyone' },
  { t: '16:20', who: 'Mei', text: 'My new sofa is in, come and sit' }, { t: '16:51', who: 'Ali', text: 'Pudding is waiting at the park, anyone?' },
]
const message = (m: (typeof SAID)[number], i: number) => ({ id: i + 1, from: id(m.who), first: m.who, body: m.text ?? null, project: null, data: m.data ?? null, at: at(m.t) })
export const sampleTalk = () => ({ with: 'lobby', messages: SAID.map(message), more: false })
export const sampleChats = (me: string | null = 'Rachel') => ({
  me: me ? id(me) : null, reviewer: false, lobby: { last: message(SAID[SAID.length - 1], SAID.length - 1), unread: false },
  dms: me ? Object.keys(WHO).filter(n => n !== me).sort().map(n => ({ staff: id(n), first: n, title: title(n), avatarPath: null, last: null, unread: false })) : [],
})

/** `mkt_buddy()`: a rabbit and a tiger, and three stages finished today — toast, boba and a cake on the plate. */
export const sampleBuddy = (now = new Date()) => ({
  first: 'Rachel', set: { on: true, who: WHO.Rachel, talk: 'all', care: 'hour', skip: [], names: {}, lang: 'zh' }, fed: [],
  tasks: [['Script', 3], ['Edit', 2], ['Design', 1]].map(([name, h], i) => ({
    p: `p${i}`, i: 1, title: 'Year end', stage: name, days: 2, due: null, doneAt: new Date(now.getTime() - Number(h) * 3600e3).toISOString(), mine: true,
  })),
})
