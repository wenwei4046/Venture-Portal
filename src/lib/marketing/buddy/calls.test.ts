import { describe, expect, it } from 'vitest'
import { calledFromRow, callsOf, cutWords, LULL, nextCall, saidTo, stay, WALKS, type Call } from './calls'
import { ASKS } from './words'

// 2026-12-27 — whoever writes to a colleague sends their own buddy over to say so (the user: "所有 tag 到谁的话 … 他们的宠物都要能够跳出来讲"): who
// calls, with which words, where it leads, and how many come at once. Rows as `mkt_buddy_calls()` hands them over (mig 20261227210500).

const at = (min: number) => new Date(Date.parse('2026-12-27T08:00:00Z') - min * 60_000).toISOString()
const row = (id: string, who: string, o: Record<string, unknown> = {}) => ({
  id, ids: [id], title: `${who} commented on Copy`, body: 'Can the logo be bigger?', ref: 'TSK-CAR-2612-014', refKind: 'mkt_project', at: at(1), read: false,
  first: who, buddy: { on: true, who: ['snake', 'dog'], names: { snake: 'Olive' } }, ...o, data: { type: 'comment', thread: `t-${id}`, say: `s-${id}`, name: 'CNY banner', by: `staff-${who}`, who, ...(o.data as object) },
})
const calls = (rows: unknown, told: string[] = [], me = 'Joe', lang: 'zh' | 'en' = 'en') => callsOf(calledFromRow(rows), new Set(told), me, ASKS[lang].many)
const said = (rows: unknown, told?: string[], me?: string, lang?: 'zh' | 'en') => calls(rows, told, me, lang).map(c => [c.kind, c.from, c.words])

describe('what a colleague’s buddy says', () => {
  it('who, on what, and the first words — said to him, his own name goes', () => {
    expect(said([row('1', 'ANTHONY', { body: '@Joe can the logo be bigger?' })])).toEqual([['snake', 'Anthony · Copy', 'can the logo be bigger?']])
    // Somebody else's name stays, and one that only begins like his.
    expect([saidTo('@Joey what now?', 'Joe'), saidTo('@Mei @Joe look', 'Joe'), saidTo('@Joe', 'Joe'), saidTo('＠joe，看一下', 'Joe'), saidTo('no name', '')]).toEqual(['@Joey what now?', '@Mei @Joe look', '@Joe', '看一下', 'no name'])
  })
  it('names and words in Chinese; long ones are cut where a bubble ends, a letter for two', () => {
    expect(said([row('1', '美玲', { title: '美玲 replied on 海报文案', body: '@小明 这张图的字太小，可以放大吗？' })], [], '小明')).toEqual([['snake', '美玲 · 海报文案', '这张图的字太小，可以放大吗？']])
    const long = cutWords('字'.repeat(80))
    expect([long, cutWords('a'.repeat(93)).length, cutWords('👍'.repeat(60)).endsWith('…'), cutWords('  two \n words ')]).toEqual([`${'字'.repeat(46)}…`, 93, true, 'two words'])
    expect([stay('ok'), stay('字'.repeat(46)), stay('字'.repeat(200))]).toEqual([9000, 10_900, 15_000])
  })
  it('one’s name in the team’s chat, and work that waits: from whose hands it came', () => {
    const work = (id: string, title: string, body: string, type: string) => row(id, 'MEI', { title, body, ref: 'p-1', data: { type, thread: undefined } })
    expect(said([row('1', 'MEI', { title: 'MEI named you in the team chat', body: '@Joe lunch?', ref: 'chat', data: { type: 'chat', thread: undefined, say: 7 } })])).toEqual([['snake', 'Mei · Team chat', 'lunch?']])
    expect(said([work('1', 'MEI submitted Script v2 for your approval', 'TSK-CAR-2612-014 · CNY reels', 'review')])).toEqual([['snake', 'Mei · CNY reels', 'Script v2 for your approval']])
    expect(said([work('1', 'Your turn: Post, due 5 Jan', 'TSK-CAR-2612-014 · CNY reels', 'open')])).toEqual([['snake', 'Mei · CNY reels', 'Your turn: Post, due 5 Jan']])
    expect(said([work('1', 'You\'re on quick task "CNY reels"', 'Stage 1 · Script', 'open')])).toEqual([['snake', 'Mei', 'You\'re on quick task "CNY reels"']])
    expect(said([work('1', 'Changes requested on Script', '"Shorter hook"', 'changes')])).toEqual([['snake', 'Mei · Script', 'Changes: Shorter hook']])
    expect(said([work('1', 'MEI nudged you: Post', 'TSK-CAR-2612-014 · CNY reels', 'nudge'), ])).toEqual([['snake', 'Mei · CNY reels', 'Nudged you: Post']])
    expect(said([work('1', 'MEI gave you a sub-task: Caption', 'TSK-CAR-2612-014-S1 · CNY reels', 'subtask')])).toEqual([['snake', 'Mei · CNY reels', 'Gave you a sub-task: Caption']])
  })
  it('theirs is the one they chose first; sent home, none chosen, or nobody’s record: one of one’s own says it', () => {
    const with_ = (buddy: unknown, by: string | null = 'staff-x') => calls([row('1', 'SITI', { buddy, data: { by } })])[0].kind
    expect([with_({ on: true, who: ['pig'], names: {} }), with_({ on: false, who: ['pig'], names: {} }), with_({ on: true, who: [], names: {} }), with_(null, null), with_({ on: true, who: ['tiger'], names: {} })]).toEqual(['pig', null, null, null, 'tiger'])
    expect(calledFromRow([row('1', 'PRINCIPAL', { buddy: null, data: { by: null } })])[0]).toMatchObject({ by: 'PRINCIPAL', first: 'Principal', kind: null })
  })
  it('a row that is none, or nobody’s, is left out', () => {
    expect([calledFromRow(null), calledFromRow({}), calledFromRow([null, 3, { id: '' }, { ...row('1', 'MEI'), first: '' }])]).toEqual([[], [], []])
  })
})

describe('who calls', () => {
  it('whoever wrote is one call, however much they wrote: the newest first, and how many', () => {
    const rows = [row('1', 'MEI'), row('2', 'ANTHONY', { body: 'The newest of three' }), row('3', 'ANTHONY'), row('4', 'MEI'), row('5', 'ANTHONY')]
    expect(said(rows)).toEqual([['snake', '2 from Mei', 'Can the logo be bigger?'], ['snake', '3 from Anthony', 'The newest of three']])
    expect(said(rows, [], 'Joe', 'zh').map(c => c[1])).toEqual(['Mei · 2 条', 'Anthony · 3 条'])
    expect(calls(rows).map(c => c.ids)).toEqual([['1', '4'], ['2', '3', '5']])
  })
  it('all of it in one place leads there, else the bell has it', () => {
    const thread = { data: { thread: 'same' } }
    expect(calls([row('1', 'MEI', thread), row('2', 'MEI', thread)])[0].one).toBe(true)
    expect(calls([row('1', 'MEI', thread), row('2', 'MEI')])[0].one).toBe(false)
    const work = { ref: 'p-1', data: { type: 'open', thread: undefined } }
    expect([calls([row('1', 'MEI', work), row('2', 'MEI', work)])[0].one, calls([row('1', 'MEI', work), row('2', 'MEI', thread)])[0].one]).toEqual([true, false])
  })
  it('told on this device already, it is not told again; what came since is', () => {
    const rows = [row('2', 'MEI', { body: 'And this' }), row('1', 'MEI')]
    expect([said(rows, ['1']), calls(rows, ['1', '2'])]).toEqual([[['snake', 'Mei · Copy', 'And this']], []])
    // Of one piece of work the newest line stands for all of them: told once, all are.
    const [work] = calls([{ ...row('9', 'MEI', { data: { type: 'nudge', thread: undefined } }), ids: ['9', '7'] }])
    expect(work.ids).toEqual(['9', '7'])
  })
})

describe('how many come', () => {
  const some = (n: number): Call[] => Array.from({ length: n }, (_, i) => ({ ids: [`${i}`], kind: 'dog', from: `${i}`, words: '', lines: [], one: true }))
  const now = 1_000_000_000
  it('back after a week, with ten who wrote: the newest three, the others are the bell’s', () => {
    expect(WALKS).toBe(3)
    expect(nextCall(some(10), [], now)).toEqual({ call: some(1)[0], bell: ['3', '4', '5', '6', '7', '8', '9'] })
    expect(nextCall([], [], now)).toEqual({ call: null, bell: [] })
  })
  it('three within ten minutes, and whoever writes next waits: they come with all of it after', () => {
    const three = [now - 9 * 60_000, now - 60_000, now - 1000]
    expect(nextCall(some(1), three, now)).toEqual({ call: null, bell: [] })
    expect(nextCall(some(1), three, now + 2 * 60_000).call?.ids).toEqual(['0'])
    expect(nextCall(some(1), three.slice(1), now).call?.ids).toEqual(['0'])
    expect(LULL).toBe(600_000)
  })
})
