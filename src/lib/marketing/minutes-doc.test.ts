import { describe, expect, it } from 'vitest'
import { sampleNote, samplePicks, SAMPLE_NOTES } from '@/test/mkt-sample-minutes'
import { sampleStaff } from '@/test/mkt-sample'
import {
  another, arrived, asKept, asksSign, blank, cellOf, emptied, fieldsOf, files, firstPatch, full, hasSigned, isTaskDay, lineName, lines, mergeText, minutesFromDoc, missing, newMinutes, newMinutesHref, nothing, partForFile, partName, partsOf, patchOf, picksFromRow, rawOf,
  rebase, signers, valOf, withoutRefused, word, written,
  type Line, type MinDoc, type MinFields, type MinPart, type Vals,
} from './minutes-doc'

const doc = (code = 'MIN-2612-002', over = {}) => minutesFromDoc(sampleNote(code, over)) as MinDoc
const part = (d: MinDoc, name: string) => d.parts.find(p => p.name === name) as MinPart
const on = (d: MinDoc, vals: Vals, over: Partial<MinFields> = {}): MinFields => ({ ...fieldsOf(d), ...over, vals: { ...d.vals, ...vals } })
const L = (id: string, ...c: string[]): Line => ({ id, c })

describe('minutes as they are read', () => {
  it('has the sections of the template they were started from, in order, each of its kind', () => {
    const d = doc()
    expect(d.parts.map(p => [p.name, p.t, p.req])).toEqual([
      ['Objective', 'text', true], ['Deliverables', 'table', true], ['Discussion', 'points', false], ['Decisions', 'decide', true], ['Budget', 'text', false], ['Action items', 'action', true], ['Next meeting', 'date', false],
    ])
    expect([d.code, d.title, d.on, d.writer, d.people.length, d.status, d.crew]).toEqual(['MIN-2612-002', 'CNY campaign kickoff', '2026-12-14', sampleStaff('Rachel'), 4, 'completed', false])
    expect(lines(d.vals[part(d, 'Decisions').k])).toEqual([L('d0', 'The reel goes live on 29 Dec'), L('d1', 'Kelvin approves within one day')])
    expect([d.signed, d.me, d.edited]).toEqual([{ by: { name: 'Rachel', staff: sampleStaff('Rachel'), at: '2026-12-14T16:10:00+08:00' }, also: [] }, sampleStaff('Mei'), null])
    expect(d.links.map(l => l.track)).toEqual(['TSK-CAR-2612-014'])
  })
  it('keeps what stands on the page’s top out of the sections — the project, who was there, the meeting’s own day', () => {
    const t = { id: 't', version: 1, name: 'New minutes', fields: [
      { id: 'a1', name: 'Monthly Report X Dream Crafter', type: 'Title' }, { id: 'a2', name: 'Project (from Projects)', type: 'Project link', lock: true }, { id: 'a3', name: 'Meeting date', type: 'Date', req: true },
      { id: 'a4', name: 'Attendees', type: 'People', lock: true, req: true }, { id: 'a5', name: 'Ideation', type: 'Long text', help: 'What we could do' }, { id: 'a6', name: 'Signatures', type: 'Signature', req: true }], rules: {} }
    const d = doc('MIN-2612-002', { template: t, vals: {}, people: [] })
    expect(d.parts.map(p => [p.name, p.help])).toEqual([['Ideation', 'What we could do']])
    expect(missing(d)).toEqual(['people'])
  })
  // Loo, 28 Dec 2026 (A1): his task said 30 Dec, its line in the minutes went on saying 29 Dec.
  it('an action item that is a task is due when the task is; the day typed stays in the minutes', () => {
    const d = doc('MIN-2612-002', { links: [{ id: 't1', trackId: 'TSK-CAR-2612-030', title: 'Script', sub: 'car', item: 'f0', due: '2026-12-30' }, { id: 't2', trackId: 'TSK-CAR-2612-031', title: 'Reel', sub: 'car', item: null }] })
    expect(d.links.map(l => l.due)).toEqual(['2026-12-30', ''])
    const act = part(d, 'Action items')
    const [own, other] = lines(d.vals[act.k])
    const its = (id: string) => d.links.find(l => l.item === id)
    expect([own.id, act.cols.map((_, i) => cellOf(act, own, i, its(own.id))), isTaskDay(act, 2, its(own.id))]).toEqual(['f0', [own.c[0], own.c[1], '2026-12-30'], true])
    expect([act.cols.map((_, i) => cellOf(act, other, i, its(other.id))), isTaskDay(act, 2, its(other.id))]).toEqual([other.c, false])
    expect(own.c[2]).not.toBe('2026-12-30')
    // A day in any other table is its own.
    expect([cellOf({ t: 'table' }, own, 2, its(own.id)), isTaskDay({ t: 'table' }, 2, its(own.id))]).toEqual([own.c[2], false])
  })
  it('says a project’s own are its page’s, and nothing for what is no minutes', () => {
    expect(minutesFromDoc(sampleNote('MIN-2612-002', { intake: true, project: 'p1' }))).toEqual({ intake: true, project: 'p1' })
    expect([minutesFromDoc(null), minutesFromDoc({ id: 'x' })]).toEqual([null, null])
  })
  it('shows only what was written once they are read', () => {
    const d = doc('MIN-2612-002')
    const none = { ...d, vals: { ...d.vals, [part(d, 'Budget').k]: '  ', [part(d, 'Discussion').k]: [L('x', '', '')] } }
    expect(written(none).map(p => p.name)).toEqual(['Objective', 'Deliverables', 'Decisions', 'Action items', 'Next meeting'])
  })
  it('finds what still has to be filled in, in the page’s order', () => {
    const d = doc()
    expect(missing(d)).toEqual([])
    expect(missing({ ...d, vals: { ...d.vals, [part(d, 'Objective').k]: ' ', [part(d, 'Action items').k]: blank(part(d, 'Action items')), [part(d, 'Budget').k]: '' } })).toEqual(['a', 'f'])
  })
  it('a period has both its days', () => {
    const d = doc()
    const run: MinPart = { ...part(d, 'Next meeting'), k: 'run', t: 'period', name: 'Campaign period', req: true }
    expect(['', '|', '2026-12-24|', '|2026-12-30', '2026-12-24|2026-12-30'].map(v => missing({ ...d, parts: [run], vals: { run: v } }).length)).toEqual([1, 1, 1, 1, 0])
  })
  it('keeps finished ones filled in: what is taken out of what has to be is known, stays as it was, and is never sent', () => {
    const d = doc()
    const [aim, act, budget, talk] = ['Objective', 'Action items', 'Budget', 'Discussion'].map(x => part(d, x).k)
    const off = on(d, { [aim]: '  ', [act]: blank(part(d, 'Action items')), [budget]: '', [talk]: [L('x', 'Colours', '')] }, { title: ' ', people: [] })
    expect(emptied(d, off)).toEqual(['title', aim, act])
    const kept = asKept(d, off)
    expect([kept.title, kept.people, kept.vals[aim], kept.vals[act], kept.vals[budget], kept.vals[talk]]).toEqual([d.title, [], d.vals[aim], d.vals[act], '', [L('x', 'Colours', '')]])
    expect(Object.keys(patchOf(d.parts, fieldsOf(d), kept).vals ?? {})).toEqual(['Discussion', 'Budget'])
    // Who was there, where the template asks it; and what was empty when they were done holds nobody back.
    expect(emptied({ ...d, crew: true }, off)).toEqual(['title', 'people', aim, act])
    expect(emptied({ ...d, title: '', vals: { ...d.vals, [aim]: '' } }, off)).toEqual([act])
    // Nothing of it before they are done; and nothing taken out leaves them as they are.
    const now = on(d, { [aim]: 'Sell 150' })
    expect([emptied({ ...d, status: 'draft' }, off), asKept({ ...d, status: 'draft' }, off) === off, emptied(d, now), asKept(d, now) === now]).toEqual([[], true, [], true])
  })
  it('reads and writes every kind', () => {
    const p = (t: MinPart['t'], cols: string[] = []): MinPart => ({ k: 'k', t, name: 'X', req: false, help: '', cols: cols.map(name => ({ name, type: 'Text' as const })), pre: '', fixed: false, free: false })
    const file = { path: 'minutes/x/a.jpg', name: 'a.jpg', size: 3, mime: 'image/jpeg' }
    expect(rawOf(p('text'), valOf(p('text'), 'Hello'))).toBe('Hello')
    expect(rawOf(p('text'), '  ')).toBeNull()
    expect(rawOf(p('photo'), valOf(p('photo'), [file, { name: 'no path' }]))).toEqual([file])
    expect(rawOf(p('photo'), [])).toBeNull()
    expect(rawOf(p('people'), valOf(p('people'), ['s1', 's2']))).toEqual(['s1', 's2'])
    expect(rawOf(p('period'), valOf(p('period'), { from: '2026-12-01', to: null }))).toEqual({ from: '2026-12-01', to: null })
    // A line begun and not written on yet is the screen's alone; a list emptied is an empty one.
    expect(rawOf(p('decide', ['D']), [L('a', 'Yes'), L('b', ' ')])).toEqual({ rows: [['Yes']], ids: ['a'] })
    expect(rawOf(p('decide', ['D']), blank(p('decide', ['D'])))).toEqual({ rows: [], ids: [] })
    expect(rawOf({ ...p('table', ['A']), fixed: true }, [L('a', '')])).toEqual({ rows: [['']], ids: ['a'] })
    expect(rawOf({ ...p('table', ['A', 'B']), free: true }, [L('a', 'x', '')])).toEqual({ cols: ['A', 'B'], rows: [['x', '']] })
    // Written before its lines had keys.
    expect(lines(valOf(p('table', ['A', 'B']), { rows: [['x'], ['y', 'z', 'more']] }))).toEqual([L('r0', 'x', ''), L('r1', 'y', 'z')])
    expect([lines(blank(p('table', ['A']))).length, lines(blank(p('points', ['T', 'N']))).length, files(blank(p('photo'))).length, word(blank(p('date')))]).toEqual([2, 1, 0, ''])
  })
  it('names what + makes another of', () => {
    expect([another({ t: 'points', name: 'Discussion' }), another({ t: 'decide', name: 'Decisions' }), another({ t: 'decide', name: 'To bring' }), another({ t: 'action', name: '' }), partName({ t: 'text', name: '' })]).toEqual(['Topic', 'Decision', 'Line', 'Row', 'Text'])
  })
})

describe('what is sent of them', () => {
  it('is only what changed, by the sections’ names', () => {
    const d = doc()
    const k = part(d, 'Decisions').k
    expect(nothing(patchOf(d.parts, d, on(d, {})))).toBe(true)
    // A blank line, a space more: nothing to keep.
    expect(patchOf(d.parts, d, on(d, { [k]: [...lines(d.vals[k]), L('new', '')] }, { title: 'CNY  campaign kickoff' }))).toEqual({})
    expect(patchOf(d.parts, d, on(d, { [k]: [L('d0', 'The reel goes live on 28 Dec')] }, { on: '2026-12-15', people: [...d.people].reverse() }))).toEqual({ on: '2026-12-15', vals: { Decisions: { rows: [['The reel goes live on 28 Dec']], ids: ['d0'] } } })
    expect(patchOf(d.parts, d, on(d, { [part(d, 'Budget').k]: '' }, { title: '', writer: null }))).toEqual({ title: '', writer: null, vals: { Budget: null } })
  })
  it('goes one by one when one of them is not taken, and that one waits until it is written over', () => {
    const patch = { title: 'x', vals: { Budget: 'a', Objective: 'b' } }
    expect(partsOf(patch)).toEqual([{ title: 'x' }, { vals: { Budget: 'a' } }, { vals: { Objective: 'b' } }])
    expect(withoutRefused(patch, [{ vals: { Budget: 'a' } }])).toEqual({ title: 'x', vals: { Objective: 'b' } })
    expect(withoutRefused(patch, [{ vals: { Budget: 'z' } }])).toEqual(patch)
    expect(nothing(withoutRefused({ title: 'x' }, [{ title: 'x' }]))).toBe(true)
  })
})

describe('two people in the same minutes', () => {
  it('keeps the words of both', () => {
    expect(mergeText('a b!', 'a b', 'a b')).toBe('a b!')
    expect(mergeText('a b', 'a b', 'A b')).toBe('A b')
    expect(mergeText('Warm look. No price.', 'Warm look.', 'Very warm look.')).toBe('Very warm look. No price.')
    expect(mergeText('One. Mine.', 'One.', 'One. Theirs.', '\n')).toBe('One. Theirs. Mine.')
    expect(mergeText('Mine', '', 'Theirs', '\n')).toBe('Theirs\nMine')
    // A figure changed by both is both figures, never a third.
    expect(mergeText('RM 3,500 for ads', 'RM 3,000 for ads', 'RM 4,000 for ads')).toBe('RM 4,000 3,500 for ads')
    expect(mergeText('在展厅拍，下午', '在家里拍', '周三在家里拍')).toBe('周三在展厅拍，下午')
    // One's own words, kept a moment ago, come back shorter: no word twice.
    expect(mergeText('Hello world', '', 'Hello w')).toBe('Hello world')
    expect(mergeText('Hello w', '', 'Hello world')).toBe('Hello world')
    expect(mergeText('Oh Hello there Sell sofas', 'Sell sofas', 'Hello Sell sofas')).toBe('Oh Hello there Sell sofas')
    expect(mergeText('周三先在家里拍', '在家里拍', '先在家里拍')).toBe('周三先在家里拍')
    // …but a word is not the piece of another it is spelled in.
    expect(mergeText('mascara', '', 'car')).toBe('car mascara')
    // Both in front of the same words, one beginning as they do: neither that word nor anything else twice.
    expect(mergeText('Also this. Ask Kelvin.', 'Ask Kelvin.', 'First. Ask Kelvin.')).toBe('First. Also this. Ask Kelvin.')
    expect(mergeText('One two. One more.', 'One more.', 'Three. One more.')).toBe('Three. One two. One more.')
    // One took a sentence out that begins as the next one does, the other wrote right behind it.
    expect(mergeText('Send the reel.', 'See the cut. Send the reel.', 'See the cut. Send the reel. Then post.')).toBe('Send the reel. Then post.')
    // One cleared it, the other wrote in it.
    expect(mergeText('', 'Old', 'Old and new')).toBe('Old and new')
  })
  // Whatever one changed was one place, from the first to the last word of it: the other's word within it, and the whole text stood there twice.
  it('one wrote at the start and at the end of it, the other in between: once, with all of it', () => {
    const was = 'The stand is by the door on the left.'
    const theirs = 'Note: The stand is by the door on the left. Bring tape.'
    const mine = 'The stand is by the wide door on the left.'
    const both = 'Note: The stand is by the wide door on the left. Bring tape.'
    expect([mergeText(mine, was, theirs, '\n'), mergeText(theirs, was, mine, '\n')]).toEqual([both, both])
    expect(mergeText('在展厅门口拍两张合照', '在展厅门口拍一张合照', '先在展厅门口拍一张合照再发')).toBe('先在展厅门口拍两张合照再发')
    // Both at both ends.
    expect(mergeText('mine one two three four ours', 'one two three four', 'theirs one two three four end')).toBe('theirs mine one two three four end ours')
    // Only put in, or only taken out: one word that stands between is enough.
    expect(mergeText('mine three four ours', 'three four', 'theirs three hers four')).toBe('theirs mine three hers four ours')
    expect(mergeText('two three', 'one two three four', 'one two and three four')).toBe('two and three')
    // What was sent, and kept all the same, comes back with somebody's word in front of it: once.
    expect(mergeText('one two mine Sell sofas', 'one two Sell sofas', 'hers one two mine Sell sofas')).toBe('hers one two mine Sell sofas')
    // Two words the same are no place of their own: the figure and its day are one thing.
    expect(mergeText('RM 3,500 for ads by Friday', 'RM 3,000 for ads by Monday', 'RM 4,000 for ads by Tuesday')).toBe('RM 4,000 3,500 for ads by Tuesday Friday')
    expect(mergeText('RM 3,500 on Friday', 'RM 3,000 on Monday', 'RM 3,000 on Tuesday')).toBe('RM 3,000 on Tuesday 3,500 on Friday')
  })
  it('whatever both put in, wherever: every word stands there once, and each one’s in their own order', () => {
    let seed = 7
    const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return Math.floor((seed / 0x7fffffff) * n) }
    for (let round = 0; round < 600; round++) {
      const zh = round % 3 === 0
      const word = (from: number, name: string, i: number) => (zh ? String.fromCharCode(from + i) : `${name}${i}`)
      const was = Array.from({ length: rnd(12) }, (_, i) => word(0x4e00, 'w', i))
      const write = (from: number, name: string) => { const out = [...was]; for (let i = 0; i <= rnd(5); i++) out.splice(rnd(out.length + 1), 0, word(from, name, i)); return out }
      const [a, b] = [write(0x5e00, 'a'), write(0x6e00, 'b')]
      const [mine, old, theirs] = [a, was, b].map(l => l.join(zh ? '' : ' '))
      const got: string[] = mergeText(mine, old, theirs).match(zh ? /\S/g : /\S+/g) ?? []
      expect([got.filter(x => a.includes(x)), got.filter(x => b.includes(x)), got.length], `${mine} | ${old} | ${theirs}`).toEqual([a, b, a.length + b.length - was.length])
    }
  })
  it('puts lines together: both new ones, one written on by each, one taken off by one', () => {
    const d = doc()
    const k = part(d, 'Discussion').k
    const was = on(d, { [k]: [L('a', 'Look', ''), L('b', 'Place', ''), L('c', 'Money', '')] })
    const mine = on(d, { [k]: [L('a', 'Look', 'Warm'), L('m', 'Food', ''), L('b', 'Place', '')] })
    const theirs = on(d, { [k]: [L('a', 'Look and tone', ''), L('b', 'Place', 'Showroom'), L('c', 'Money', ''), L('t', 'Cars', '')] })
    const both = rebase(d.parts, mine, was, theirs)
    expect(both.vals[k]).toEqual([L('a', 'Look and tone', 'Warm'), L('m', 'Food', ''), L('b', 'Place', 'Showroom'), L('t', 'Cars', '')])
    // …and the other way round it holds the same lines.
    const other = rebase(d.parts, theirs, was, mine)
    expect(lines(other.vals[k]).map(l => l.id).sort()).toEqual(['a', 'b', 'm', 't'])
    // One they wrote on is not taken away under them.
    const cut = rebase(d.parts, on(d, { [k]: [L('a', 'Look', '')] }), was, on(d, { [k]: [L('a', 'Look', ''), L('b', 'Place', 'Showroom'), L('c', 'Money', '')] }))
    expect(lines(cut.vals[k]).map(l => l.id)).toEqual(['a', 'b'])
  })
  it('keeps two first lines, begun at once in an empty list, and the blank one being typed in', () => {
    const d = doc()
    const k = part(d, 'Decisions').k
    const was = on(d, { [k]: [L('x', '')] })
    expect(rebase(d.parts, on(d, { [k]: [L('x', 'Mine')] }), was, on(d, { [k]: [L('y', 'Theirs')] })).vals[k]).toEqual([L('x', 'Mine'), L('y', 'Theirs')])
    expect(rebase(d.parts, on(d, { [k]: [L('x', '')] }), was, on(d, { [k]: [L('y', 'Theirs')] })).vals[k]).toEqual([L('y', 'Theirs')])
    const typing = [L('y', 'Theirs'), L('z', '')]
    expect(rebase(d.parts, on(d, { [k]: typing }), on(d, { [k]: [L('y', 'Theirs')] }), on(d, { [k]: [L('y', 'Theirs!')] })).vals[k]).toEqual([L('y', 'Theirs!')])
  })
  // Its answer was lost: she took a line's words out, and wrote on it again while Siti did.
  it('a line emptied here and written on again keeps what somebody else wrote on it meanwhile', () => {
    const d = doc()
    const k = part(d, 'Decisions').k
    const both = rebase(d.parts, on(d, { [k]: [L('d0', 'Sunday'), L('d1', 'Kelvin approves')] }), on(d, { [k]: [L('d0', ''), L('d1', 'Kelvin approves')] }), on(d, { [k]: [L('d0', 'The reel goes live, says Siti'), L('d1', 'Kelvin approves')] }))
    expect(both.vals[k]).toEqual([L('d0', 'The reel goes live, says Siti Sunday'), L('d1', 'Kelvin approves')])
  })
  it('a line made here, that had arrived though nobody answered, keeps what somebody else wrote on it since', () => {
    const d = doc()
    const k = part(d, 'Decisions').k
    const [was, sent, there] = [[], [L('n1', 'Sunday')], [L('n1', 'Sunday, says Siti')]].map(l => on(d, { [k]: [...l, L('d1', 'Kelvin approves')] }))
    const base = arrived(d.parts, was, sent, there)
    expect(base.vals[k]).toBe(sent.vals[k])
    expect(rebase(d.parts, sent, base, there).vals[k]).toEqual(there.vals[k])
    expect(lines(rebase(d.parts, on(d, { [k]: [L('n1', 'Sunday at nine'), L('d1', 'Kelvin approves')] }), base, there).vals[k])[0]).toEqual(L('n1', 'Sunday, says Siti at nine'))
  })
  it('takes a person or a day from whoever changed it here, people and files from both', () => {
    const d = doc()
    const [act, day] = [part(d, 'Action items').k, part(d, 'Next meeting').k]
    const was = on(d, { [act]: [L('a', 'Script', 'mei', '')] })
    const both = rebase(d.parts, on(d, { [act]: [L('a', 'Script', 'ali', '')], [day]: '2027-01-07' }, { people: [...d.people, 'siti'], writer: 'ali' }), was, on(d, { [act]: [L('a', 'Script v2', 'jason', '2026-12-30')], [day]: '2027-01-08' }, { people: d.people.slice(1), on: '2026-12-15' }))
    expect(both.vals[act]).toEqual([L('a', 'Script v2', 'ali', '2026-12-30')])
    expect([both.vals[day], both.people, both.on, both.writer]).toEqual(['2027-01-07', [...d.people.slice(1), 'siti'], '2026-12-15', 'ali'])
    const s = doc('MIN-2612-003')
    const pics = part(s, 'Reference').k
    const [one, two] = files(s.vals[pics])
    const three = { path: 'minutes/z/c.jpg', name: 'c.jpg', size: 1, mime: 'image/jpeg' }
    expect(files(rebase(s.parts, on(s, { [pics]: [two] }), on(s, {}), on(s, { [pics]: [one, two, three] })).vals[pics]).map(f => f.name)).toEqual([two.name, 'c.jpg'])
  })
})

describe('who signs them', () => {
  const [mei, ali, siti, hafiz] = ['Mei', 'Ali', 'Siti', 'Hafiz'].map(x => sampleStaff(x) as string)
  const at = (time: string) => `2026-12-14T${time}:00+00:00`
  const by = { name: 'Mei', staff: mei, at: at('08:00') }
  const said = (d: MinDoc) => signers(d).map(x => [d.names[x.staff ?? ''] ?? x.sign?.name, x.sign?.at.slice(11, 16) ?? null, x.before])
  it('is whoever was done with them, then everybody who was there — signed or not —, then whoever signed and is not among them any more', () => {
    const d = doc('MIN-2612-002', { people: [ali, mei, siti], signed: { by, also: [{ name: 'Hafiz', staff: hafiz, at: at('08:05') }, { name: 'Siti', staff: siti, at: at('08:10') }] } })
    expect(said(d)).toEqual([['Mei', '08:00', false], ['Ali', null, false], ['Siti', '08:10', false], ['Hafiz', '08:05', false]])
    // A login that is nobody's own finished them, and was not there.
    const office = doc('MIN-2612-002', { people: [ali], signed: { by: { name: 'Marketing', at: at('08:00') } } })
    expect(said(office)).toEqual([['Marketing', '08:00', false], ['Ali', null, false]])
  })
  it('knows who signed before they were changed last, whatever clock the two were written by', () => {
    const d = doc('MIN-2612-002', { people: [ali], signed: { by, also: [{ name: 'Ali', staff: ali, at: '2026-12-14T17:30:00+08:00' }] }, edited: { by: 'Siti', staff: siti, at: at('09:00') } })
    expect([said(d), d.edited]).toEqual([[['Mei', '08:00', true], ['Ali', '17:30', false]], { name: 'Siti', staff: siti, at: at('09:00') }])
  })
  it('says who has no login to sign with', () => {
    const d = doc('MIN-2612-002', { people: [mei, ali, siti], noLogin: [ali, 'x'], signed: { by } })
    expect([d.noLogin, signers(d).map(x => [d.names[x.staff ?? ''], x.login])]).toEqual([[ali, 'x'], [['Mei', true], ['Ali', false], ['Siti', true]]])
    expect(doc('MIN-2612-002', { noLogin: undefined }).noLogin).toEqual([])
  })
  it('has this login’s own only where it is: one nobody asks for any more is no signature', () => {
    const has = (over = {}) => hasSigned(doc('MIN-2612-002', { me: ali, people: [ali, mei], signed: { by }, ...over }))
    const also = [{ name: 'Ali', staff: ali, at: at('08:05') }]
    expect([has(), has({ people: [mei] }), has({ me: null }), has({ me: null, signed: { by: { name: 'Marketing', at: at('08:00') } } }), has({ me: mei }), has({ signed: { by, also } }), has({ people: [mei], signed: { by, also } })])
      .toEqual([false, false, false, false, true, true, true])
  })
  it('asks whoever reads them, once, for their own — when they were there and the minutes are done', () => {
    const ask = (over = {}) => asksSign(doc('MIN-2612-002', { me: ali, people: [ali, mei], signed: { by }, ...over }))
    expect([ask(), ask({ status: 'draft' }), ask({ people: [mei] }), ask({ me: null }), ask({ me: mei }), ask({ signed: { by, also: [{ name: 'Ali', staff: ali, at: at('08:05') }] } })]).toEqual([true, false, false, false, false, false])
  })
  it('names whoever signed, though they are in the minutes no more', () => {
    expect(doc('MIN-2612-002', { signed: { by, also: [{ name: 'LIM SOO HAN', staff: 'gone-1', at: at('08:05') }] } }).names['gone-1']).toBe('LIM SOO HAN')
  })
})

describe('a save nobody answered', () => {
  it('what of it stands there had arrived: the rest was typed over that, everything else over what was known', () => {
    const d = doc()
    const [aim, act] = [part(d, 'Objective').k, part(d, 'Action items').k]
    const was = on(d, { [aim]: 'Sell', [act]: [L('a', 'Script', '', '')] })
    const sent = on(d, { [aim]: 'Sell 150', [act]: [L('a', 'Script', 'mei', '')] }, { title: 'Kick-off', on: '2026-12-15' })
    // Its words came, its list did not; somebody moved the day meanwhile.
    const there = on(d, { [aim]: 'Sell 150', [act]: [L('a', 'Script', '', '')] }, { title: 'Kick-off', on: '2026-12-16' })
    const base = arrived(d.parts, was, sent, there)
    expect([base.vals[aim], base.vals[act], base.title, base.on]).toEqual(['Sell 150', [L('a', 'Script', '', '')], 'Kick-off', d.on])
    // What was typed since stands once, what had not arrived goes again.
    const now = on(d, { [aim]: 'Sell 150 sofas', [act]: [L('a', 'Script', 'mei', '')] }, { title: 'Kick-off', on: '2026-12-15' })
    const next = rebase(d.parts, now, base, there)
    expect([next.vals[aim], next.vals[act]]).toEqual(['Sell 150 sofas', [L('a', 'Script', 'mei', '')]])
    expect(patchOf(d.parts, there, next)).toEqual({ on: '2026-12-15', vals: { Objective: 'Sell 150 sofas', 'Action items': { rows: [['Script', 'mei', '']], ids: ['a'] } } })
  })
  // Looked for word for word, a save with somebody's words on top of it had never arrived: it went once more, and stood there twice.
  it('had arrived too where somebody has written on since: nothing of it stands there twice', () => {
    const d = doc()
    const [aim, act] = [part(d, 'Objective').k, part(d, 'Action items').k]
    const was = on(d, { [aim]: 'Sell 120 sofas.', [act]: [L('a', 'Script', '', '')] })
    const sent = on(d, { [aim]: 'Sell 120 sofas. By Sunday.', [act]: [L('a', 'Script', '', ''), L('b', 'Cast', '', '')] }, { people: ['mei', 'ali'] })
    const there = on(d, { [aim]: 'Sell 120 sofas. By Sunday. In Penang.', [act]: [L('a', 'Script', 'siti', ''), L('b', 'Cast', '', ''), L('c', 'Van', '', '')] }, { people: ['mei', 'ali', 'siti'] })
    const base = arrived(d.parts, was, sent, there)
    expect([base.vals[aim], base.vals[act], base.people]).toEqual([sent.vals[aim], sent.vals[act], sent.people])
    const now = on(d, { [aim]: 'Sell 120 sofas. By Sunday. Or Monday.', [act]: [L('a', 'Script', '', ''), L('b', 'Cast two', '', '')] }, { people: ['mei', 'ali'] })
    const next = rebase(d.parts, now, base, there)
    expect([next.vals[aim], next.vals[act], next.people]).toEqual(['Sell 120 sofas. By Sunday. In Penang. Or Monday.', [L('a', 'Script', 'siti', ''), L('b', 'Cast two', '', ''), L('c', 'Van', '', '')], ['mei', 'ali', 'siti']])
    // It never came, and somebody else wrote there: it goes again.
    const theirs = on(d, { [aim]: 'Sell 120 sofas. In Penang.', [act]: [L('a', 'Script', '', '')] })
    expect([arrived(d.parts, was, sent, theirs).vals[aim], rebase(d.parts, sent, arrived(d.parts, was, sent, theirs), theirs).vals[aim]]).toEqual(['Sell 120 sofas.', 'Sell 120 sofas. In Penang. By Sunday.'])
  })
})

describe('what they are asked for elsewhere', () => {
  it('a photo let go on the page goes where photos do, a paper where files do — or to the one there is', () => {
    const [fair, shoot, kick] = ['MIN-2612-004', 'MIN-2612-003', 'MIN-2612-002'].map(c => doc(c).parts)
    expect([partForFile(shoot, 'video/mp4')?.name, partForFile(shoot, 'application/pdf')?.name, partForFile(fair, 'image/png')?.name, partForFile(kick, 'image/png')]).toEqual(['Reference', 'Reference', 'Floor plan', null])
  })
  it('a line is called by its first words, never by a person’s id; else by its section', () => {
    const d = doc()
    const act = part(d, 'Action items')
    expect([lineName(act, L('a', ' Script ', 'mei')), lineName(act, L('a', '', 'mei', '2026-12-30')), lineName({ ...act, cols: [{ name: 'Who', type: 'Person' }, { name: 'What', type: 'Text' }] }, L('a', 'mei', 'Drive'))]).toEqual(['Script', 'Action items', 'Drive'])
  })
  it('a new one opens with what it is for', () => {
    expect(newMinutesHref('n-1', 'f-1', { task: 't-1', day: '2026-12-29' })).toBe('/marketing/meeting-minutes/n-1?template=f-1&task=t-1&day=2026-12-29')
  })
})

describe('new minutes', () => {
  const picks = picksFromRow(samplePicks())
  const start = (name: string, over = {}) => newMinutes('new-1', picks.find(p => p.name === name)!, { me: 'rachel', name: 'RACHEL LIM', team: ['rachel', ...['Rachel', 'Mei', 'Siti', 'Ali', 'Jason', 'Hafiz', 'Aina', 'Wei Lun'].map(x => sampleStaff(x) as string)], today: '2026-12-24', links: [], camps: [], ...over })
  it('start from what was last saved: its sections, what is already written, who is always there', () => {
    expect(picks.map(p => [p.name, p.icon, p.parts.length])).toEqual([['Weekly meeting', 'repeat', 5], ['Kickoff', 'flag', 7], ['Fair briefing', 'store', 5], ['Monthly review', 'pie', 6], ['Photo shoot', 'camera', 6]])
    const d = start('Weekly meeting')
    expect([d.code, d.title, d.on, d.writer, d.people.length, d.status, d.rev]).toEqual(['', 'Weekly meeting', '2026-12-24', 'rachel', 6, 'draft', 0])
    // Nobody is always there: whoever starts them is.
    expect(start('Kickoff').people).toEqual(['rachel'])
    expect(lines(d.vals.b).map(l => l.c[0])).toEqual(['Late tasks', 'This week', 'Leave'])
    expect(new Set(Object.values(d.vals).flatMap(v => lines(v).map(l => l.id))).size).toBe(3 + 1 + 2)
    expect(start('Weekly meeting', { day: '2026-12-31' }).on).toBe('2026-12-31')
  })
  // One who had left was sent along, refused, and nobody's new minutes of that template could be kept.
  it('leave out whoever is always there and has left since; whoever starts them is named, on the team or not', () => {
    const [siti, mei] = [sampleStaff('Siti'), sampleStaff('Mei')] as [string, string]
    const pick = picks.find(p => p.name === 'Weekly meeting')!
    const from = (people: string[], me: string | null) => newMinutes('new-1', { ...pick, people }, { me, name: 'MOK YEE LING', team: [siti, mei], today: '2026-12-24', links: [], camps: [] })
    expect(from([siti, 'gone', mei], siti).people).toEqual([siti, mei])
    expect(from(['gone'], siti).people).toEqual([siti])
    expect([from([], 'off').people, from([], 'off').names]).toEqual([['off'], { off: 'MOK YEE LING' }])
    // A login of nobody's.
    expect([from(['gone'], null).people, from([], null).names]).toEqual([[], {}])
  })
  it('are made whole at the first change: what the template wrote in them, what they are for', () => {
    const d = start('Weekly meeting', { links: [{ id: 't1', track: 'TSK-1', title: 'Reel', sub: 'car', item: null }], camps: [{ id: 'c1', code: 'CMP-1', name: 'CNY', sub: 'car' }] })
    const p = firstPatch(d, on(d, { b: [L('x', '', '')] }, { title: ' Marketing  weekly' }))
    expect([p.template, p.version, p.tasks, p.campaign, p.title, p.writer]).toEqual(['form-weekly', 1, ['t1'], 'c1', ' Marketing weekly', 'rachel'])
    // Emptied before the first word was kept: sent empty, or the template's own lines would stand there again.
    expect(p.vals).toEqual({ Discussion: { rows: [], ids: [] } })
    expect(full(d.vals.b)).toBe(true)
  })
  it('take their first name from the template when one was written there', () => {
    const [t] = samplePicks()
    const [p] = picksFromRow([{ ...t, fields: (t.fields as { type: string }[]).map(f => (f.type === 'Title' ? { ...f, name: 'Monthly report' } : f)) }])
    expect(p.title).toBe('Monthly report')
    expect(picksFromRow([{ id: 'x' }, null, 3])).toEqual([])
  })
  it('read every minutes of the handoff as they were written', () => {
    for (const n of SAMPLE_NOTES) {
      const d = doc(n.id)
      expect(missing(d)).toEqual([])
      expect(nothing(patchOf(d.parts, d, fieldsOf(d)))).toBe(true)
    }
  })
})
