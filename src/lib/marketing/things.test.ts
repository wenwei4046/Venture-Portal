import { describe, expect, it } from 'vitest'
import { labelFor, saidParts, saidPlain, thingAt, thingHref, thingNote, thingsFromRows, tokenOf, withTokens, type Thing } from './things'

// What a word of the chat or of a comment means (28 Dec 2026). What the database says of each: tests/member-sql/validate-marketing-chat-things.mjs.

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const [task, over, camp, mins, sofa, carres, photo, dir, co, gone] = thingsFromRows([
  { k: 'task', id: id(1), name: 'CNY banner', code: 'TSK-CAR-2612-014', co: 'Carres', is: 'active' }, { k: 'task', id: id(2), name: '新年海报', code: 'TSK-CAR-2612-015', co: 'Carres', is: 'done' },
  { k: 'campaign', id: id(3), name: 'CNY Fair', code: 'CMP-CAR-2701-001', co: 'Carres', from: '2027-01-10', until: '2027-01-20' }, { k: 'minutes', id: id(4), name: 'CNY kickoff', code: 'MIN-2701-001', from: '2026-12-28' },
  { k: 'product', id: `${id(5)}/${id(55)}`, name: 'Annsa', code: '2990', co: '2990’s' }, { k: 'product', id: `${id(6)}/milano`, name: 'Milano', code: 'CAR', co: 'Carres' },
  { k: 'file', id: id(7), name: 'cny-hero.jpg', co: 'Carres', mime: 'image/jpeg', pic: 'library/x/small.webp' }, { k: 'folder', id: id(8), name: 'Photos', co: 'Carres' },
  { k: 'company', id: id(9), name: 'Carres', code: 'CAR' }, { k: 'campaign', id: id(10), gone: true }, { k: 'order', id: id(11) }, null, { k: 'task' },
])
const ALL = [task, over, camp, mins, sofa, carres, photo, dir, co, gone]

it('each says whose it is and how it stands, and leads to its place; one that is deleted leads nowhere', () => {
  expect(ALL.map(thingNote)).toEqual([
    'Carres · TSK-CAR-2612-014', 'Carres · TSK-CAR-2612-015 · Done', 'Carres · CMP-CAR-2701-001 · 10–20 Jan', 'MIN-2701-001 · 28 Dec', '2990’s', 'Carres', 'Carres', 'Carres', 'Company', '',
  ])
  expect(ALL.map(thingHref)).toEqual([
    '/marketing/projects/TSK-CAR-2612-014', '/marketing/projects/TSK-CAR-2612-015', '/marketing/campaigns/CMP-CAR-2701-001', '/marketing/meeting-minutes/MIN-2701-001',
    `/marketing/product?brand=2990&model=${id(55)}`, '/marketing/product?brand=carres&model=milano', `/marketing/library?file=${id(7)}`, `/marketing/library?folder=${id(8)}`, '/marketing/library?co=CAR', null,
  ])
})

describe('what was said', () => {
  const [T, P, G] = [task, photo, gone].map(tokenOf)
  it('among the words it is a name, after them or alone it is attached', () => {
    expect(saidParts(`See ${T} today ${P} ${G}`, ALL)).toEqual({ line: ['See ', task, ' today'], under: [photo, gone] })
    expect([saidParts(T, ALL), saidParts('Lunch?', ALL), saidParts(`${T}!`, ALL).line]).toEqual([{ line: [], under: [task] }, { line: ['Lunch?'], under: [] }, [task, '!']])
  })
  it('one nobody told of has no name, and no word breaks over it; what only looks like one is a word', () => {
    expect(saidParts(T, []).under[0]).toMatchObject({ k: 'task', gone: true, name: '' })
    expect(saidParts('#[task:x] #1 #[order:1]', ALL).line).toEqual(['#[task:x] #1 #[order:1]'])
  })
  it('in words alone', () => {
    expect([saidPlain(`See ${T} today ${P} ${G}`, ALL), saidPlain('Lunch?')]).toEqual(['See #CNY banner today #cny-hero.jpg #deleted campaign', 'Lunch?'])
  })
})

describe('while one types', () => {
  const at = (text: string, picked: string[] = []) => thingAt(text, text.length, picked)
  it('after a # that begins a word, with its spaces; right behind Chinese too', () => {
    expect([at('#'), at('See #cny ban'), at('看#海报'), at('＃cny')]).toEqual([{ from: 0, q: '' }, { from: 4, q: 'cny ban' }, { from: 1, q: '海报' }, { from: 0, q: 'cny' }])
  })
  it('not in an address or a code, nor for a number; not once the name was taken', () => {
    expect([at('a/#b'), at('C#'), at('&#38'), at('# 1'), at('#1'), at('#2 please'), at('# cny'), at('mail')]).toEqual(Array(8).fill(null))
    expect([at('#2990'), at('#CNY banner', ['CNY banner']), at('#CNY banner is late', ['CNY banner']), at('#CNY banners', ['CNY banner'])]).toEqual([{ from: 0, q: '2990' }, null, null, { from: 0, q: 'CNY banners' }])
  })
  it('sent as which one it is: the longest name first, never inside a longer word; a name nobody took is a word', () => {
    const picked = new Map<string, Thing>([['CNY', camp], ['CNY banner', task], ['a.b(c)', photo]])
    expect(withTokens('#CNY banner, #CNY; ＃CNY #CNYs #Else #a.b(c)', picked)).toBe(`${tokenOf(task)}, ${tokenOf(camp)}; ${tokenOf(camp)} #CNYs #Else ${tokenOf(photo)}`)
    expect(withTokens('#CNY', new Map())).toBe('#CNY')
  })
  it('in the field it is one line, without a sign that would begin another', () => {
    expect([labelFor({ ...task, name: ' A #new\n@Mei [x] ' }), labelFor({ ...task, name: '##' }), labelFor({ ...task, name: 'x'.repeat(90) }).length]).toEqual(['A new Mei x', 'Task', 60])
  })
})
