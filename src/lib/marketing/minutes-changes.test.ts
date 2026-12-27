import { describe, expect, it } from 'vitest'
import { editsFromRow, editWords, pieces, type Changed, type Piece } from './minutes-changes'
import { minutesFieldFromRow } from './minutes'
import { partOf, type MinPart } from './minutes-doc'

const field = (name: string, type: string, over = {}) => partOf(minutesFieldFromRow({ id: name.toLowerCase(), name, type, ...over })!)!
const cols = (...c: [string, string][]) => c.map(([name, type]) => ({ name, type }))
const PARTS: MinPart[] = [
  field('Objective', 'Long text'), field('Discussion', 'Table', { ask: 'points', cols: cols(['Topic', 'Text'], ['Notes', 'Text']) }), field('Decisions', 'Table', { ask: 'decide', cols: cols(['Decision', 'Text']) }),
  field('Action items', 'Table', { ask: 'action', cols: cols(['What', 'Text'], ['Who', 'Person'], ['Due', 'Date']) }), field('Next meeting', 'Date'), field('Reference', 'File', { ask: 'photo' }), field('Guests', 'People'),
  field('Run', 'Campaign period'), field('Sizes', 'Table', { cols: cols(['Item', 'Text'], ['Qty', 'Number']), rows: [['Bed', '1']] }), field('Grid', 'Free space'),
]
const [MEI, ALI, SITI, ALI2] = ['12', '13', '15', '16'].map(n => `00000000-0000-4000-8000-0000000000${n}`)
const NAMES = { [MEI]: 'Mei', [ALI]: 'ALI', [SITI]: 'Siti', [ALI2]: 'Ali' }
const FULL = { [ALI]: 'ALI HASSAN', [ALI2]: 'ALI IMRAN' }
let n = 0
const row = (part: string, was: unknown, now: unknown, over = {}) => ({ id: ++n, sitting: 's1', part, was, now, by: 'Mei', staff: MEI, at: '2026-12-28T07:10:00+00:00', ...over })
const edits = (...rows: unknown[]) => editsFromRow({ rows, names: NAMES, full: FULL }, PARTS)
/** ~gone~, +new+, the rest as it stands. */
const drawn = (l: readonly Piece[]) => l.map(p => (p.is === 'gone' ? `~${p.s}~` : p.is === 'new' ? `+${p.s}+` : p.s)).join('')
const lines = (l: readonly Changed[]) => l.map(x => `${x.is === 'gone' ? '− ' : x.is === 'new' ? '+ ' : ''}${drawn(x.says)}`)
const first = (...rows: unknown[]) => { const p = edits(...rows)[0].parts[0]; return [p.name, ...lines(p.lines)] }
const L = (rows: string[][], ids: string[]) => ({ rows, ids })

describe('what became of a text', () => {
  it('says the words that changed, and what stands beside them', () => {
    expect(drawn(pieces('Sell 120 before the fair', 'Sell 140 before the fair'))).toBe('Sell ~120~+140+ before the fair')
    expect(drawn(pieces('Sell 120', 'Sell 120 at the fair'))).toBe('Sell 120 +at the fair+')
    expect(drawn(pieces('Sell the old bed', 'Sell the bed'))).toBe('Sell the ~old~ bed')
    expect([drawn(pieces('', 'Sell')), drawn(pieces('Sell', ''))]).toEqual(['+Sell+', '~Sell~'])
    expect(drawn(pieces('先订场地', '先订好场地'))).toBe('先订+好+场地')
  })
  it('says a long one by what stands near the change', () => {
    const long = 'Everybody who was at the fair on Sunday agreed that the wall has to be lighter than last year and the lamps warmer, so that'
    const got = drawn(pieces(`${long} it sells. ${long} it stays.`, `${long} it shines. ${long} it stays.`))
    expect(got).toBe('… last year and the lamps warmer, so that it ~sells.~+shines.+ Everybody who was at the fair on Sunday agreed …')
    expect(drawn(pieces(long, long))).toBe('Everybody who was at the fair on Sunday agreed …')
  })
  it('has nothing to say of a blank more or less', () => {
    expect(pieces('Sell  it', 'Sell it').every(p => p.is === 'same')).toBe(true)
    expect(pieces('Sell it', 'Sell it\n').every(p => p.is === 'same')).toBe(true)
  })
})

describe('what was changed after they were done', () => {
  it('names each part, and says a day as a day and a person by name', () => {
    const [e] = edits(row('title', 'CNY kickoff', 'CNY kick-off'), row('on', '2026-12-27', '2026-12-28'), row('writer', null, ALI), row('people', [MEI, SITI], [MEI, ALI]), row('v:Next meeting', '2026-12-30', null))
    expect(e.parts.map(p => [p.name, ...lines(p.lines)])).toEqual([
      ['Title', 'CNY ~kickoff~+kick-off+'], ['Date', '~27 Dec~+28 Dec+'], ['Assignee', '+Ali+'], ['People', '− ~Siti~', '+ +Ali+'], ['Next meeting', '~30 Dec~'],
    ])
    expect([e.by, e.staff, e.at]).toEqual(['Mei', MEI, '2026-12-28T07:10:00+00:00'])
  })
  it('says a list line by line: gone, put in, or saying something else', () => {
    expect(first(row('v:Decisions', L([['Reel on 29 Dec'], ['White wall']], ['d1', 'd2']), L([['Reel on 28 Dec'], ['Poster too']], ['d1', 'd3'])))).toEqual(['Decisions', 'Reel on ~29~+28+ Dec', '− ~White wall~', '+ +Poster too+'])
    expect(first(row('v:Action items', L([['Write the script', ALI, '2026-12-29'], ['Shoot it', '', '']], ['t1', 't2']), L([['Write the script', SITI, '2026-12-29'], ['Shoot it', '', '2026-12-30']], ['t1', 't2'])))).toEqual(['Action items', 'Write the script · ~Ali~+Siti+ · 29 Dec', 'Shoot it · +30 Dec+'])
    expect(first(row('v:Discussion', L([['Look', 'Warm']], ['p1']), L([['Look', 'Warm and light'], ['Place', '']], ['p1', 'p2'])))).toEqual(['Discussion', 'Look · Warm +and light+', '+ +Place+'])
    // An empty list, or none at all, is nothing; the template's own lines were written when the minutes were made.
    expect(first(row('v:Sizes', null, L([['Bed', '2']], ['s1'])))).toEqual(['Sizes', '+ +Bed · 2+'])
    expect(first(row('v:Sizes', L([['Bed', '2']], ['s1']), L([], [])))).toEqual(['Sizes', '− ~Bed · 2~'])
    expect(first(row('v:Sizes', L([['Bed', '1']], ['s1']), L([['Bed', '2']], ['s1'])))).toEqual(['Sizes', 'Bed · ~1~+2+'])
  })
  it('says files by their names, people of a section, a period', () => {
    const [A, B] = ['a', 'b'].map(x => ({ path: `minutes/${x}/${x}.jpg`, name: `${x}.jpg`, size: 1, mime: 'image/jpeg' }))
    expect(first(row('v:Reference', [A], [B]))).toEqual(['Reference', '− ~a.jpg~', '+ +b.jpg+'])
    expect(first(row('v:Guests', [ALI], [ALI, SITI]))).toEqual(['Guests', '+ +Siti+'])
    expect(first(row('v:Run', { from: '2026-12-28', to: '2026-12-30' }, { from: '2026-12-28', to: '2026-12-31' }))).toEqual(['Run', '~28 – 30 Dec 2026~+28 – 31 Dec 2026+'])
  })
  it('is a sitting of one person after another, the latest first', () => {
    const got = edits(
      row('v:Objective', 'a', 'b'), row('v:Objective', 'b', 'c', { sitting: 's2', by: 'ALI HASSAN', staff: ALI, at: '2026-12-28T07:12:00+00:00' }), row('v:Objective', 'c', 'd', { at: '2026-12-28T07:15:00+00:00' }),
      row('title', 'x', 'y', { sitting: 's3', by: 'Siti', at: '2026-12-29T01:00:00.5+00:00' }),
    )
    expect(got.map(e => [e.by, e.at.slice(8, 16), e.parts.map(p => lines(p.lines)[0])])).toEqual([['Siti', '29T01:00', ['~x~+y+']], ['Mei', '28T07:15', ['~a~+b+', '~c~+d+']], ['Ali Hassan', '28T07:12', ['~b~+c+']]])
  })
  it('of nothing says nothing, and names somebody nobody knows', () => {
    expect([editsFromRow(null, PARTS), editsFromRow({ rows: 'x' }, PARTS)]).toEqual([[], []])
    expect(first(row('v:Action items', L([], []), L([['Go', '00000000-0000-4000-8000-000000000099', '']], ['t1'])))).toEqual(['Action items', '+ +Go · Somebody+'])
  })
  // The review of #1377: the page said *Edited by Mei*, and its list *Nothing changed*.
  it('says the year of a day where the day is the same, and no year else', () => {
    const due = (who: string, d: string) => L([['Write the script', who, d]], ['t1'])
    expect(first(row('on', '2026-01-05', '2027-01-05'))).toEqual(['Date', '~5 Jan 2026~+5 Jan 2027+'])
    expect(first(row('v:Next meeting', '2026-01-05', '2027-01-05'))).toEqual(['Next meeting', '~5 Jan 2026~+5 Jan 2027+'])
    expect(first(row('v:Action items', due(ALI, '2026-01-05'), due(ALI, '2027-01-05')))).toEqual(['Action items', 'Write the script · Ali · ~5 Jan 2026~+5 Jan 2027+'])
    expect(first(row('on', '2026-12-31', '2027-01-01'))).toEqual(['Date', '~31 Dec~+1 Jan+'])
  })
  it('says one Ali for another by their whole names', () => {
    const who = (x: string) => L([['Write the script', x, '2026-12-29']], ['t1'])
    expect(first(row('writer', ALI, ALI2))).toEqual(['Assignee', '~Ali Hassan~+Ali Imran+'])
    expect(first(row('v:Action items', who(ALI), who(ALI2)))).toEqual(['Action items', 'Write the script · ~Ali Hassan~+Ali Imran+ · 29 Dec'])
    expect(first(row('people', [MEI, ALI, SITI], [MEI, ALI2]))).toEqual(['People', '− ~Ali Hassan~', '− ~Siti~', '+ +Ali Imran+'])
    // Their whole names not known: two all the same.
    expect(editsFromRow({ rows: [row('writer', ALI, ALI2)], names: NAMES }, PARTS)[0].parts[0].lines.map(l => drawn(l.says))).toEqual(['~Ali~+Ali+'])
  })
  it('says two words made one, or one two, where only a blank does', () => {
    expect([pieces('先订 场地', '先订场地'), pieces('先订场地', '先订 场地'), pieces('预算 RM 3,000 的钱', '预算 RM 3,000的钱')].map(drawn)).toEqual(['~先订 场地~+先订场地+', '~先订场地~+先订 场地+', '预算 RM ~3,000 的钱~+3,000的钱+'])
    // Beside another change too; a blank for another blank parts what was parted.
    expect(drawn(pieces('先订 场地，然后再拍一条 30 秒', '先订场地，然后再拍一条 45 秒'))).toBe('~先订 场地，然后再~+先订场地，然后再+拍一条 ~30~+45+ 秒')
    expect(pieces('先订\n场地', '先订 场地').every(p => p.is === 'same')).toBe(true)
  })
  it('says which lines stand elsewhere, as few as can be', () => {
    const list = (...x: string[]) => L(x.map(s => [s]), x.map(s => `k${s[0]}`))
    const of = (was: unknown, now: unknown) => first(row('v:Decisions', was, now)).slice(1)
    expect([of(list('A', 'B'), list('B', 'A')), of(list('A', 'B', 'C', 'D'), list('D', 'A', 'B', 'C')), of(list('A', 'B', 'C'), list('B', 'C', 'A'))]).toEqual([['A · +moved down+'], ['D · +moved up+'], ['A · +moved down+']])
    // Said otherwise and moved, with one gone and one put in.
    expect(of(list('A', 'B', 'D', 'C 29 Dec'), list('C 28 Dec', 'A', 'D', 'E'))).toEqual(['− ~B~', 'C ~29~+28+ Dec · +moved up+', '+ +E+'])
  })
  it('takes the lines of an open grid, which have no key, by what they say', () => {
    const grid = (...rows: string[][]) => ({ cols: ['Item', 'Note'], rows })
    expect(first(row('v:Grid', grid(['A', '1'], ['B', '2'], ['C', '3']), grid(['B', '2'], ['C', '3'])))).toEqual(['Grid', '− ~A · 1~'])
    expect(first(row('v:Grid', grid(['A', '1'], ['A', '1']), grid(['A', '1'], ['B', '2'])))).toEqual(['Grid', '− ~A · 1~', '+ +B · 2+'])
  })
  it('never leaves out a change that was kept, whatever it is of', () => {
    expect(first(row('v:Gone', 'Sell 120', 'Sell 150'))).toEqual(['Gone', 'Sell ~120~+150+'])
    expect(first(row('v:Gone', { rows: [['Bed', '1']] }, { rows: [['Bed', '2']] }))).toEqual(['Gone', 'Bed · ~1~+2+'])
    // One that reads the same in every form: its words, as they stand.
    expect(first(row('v:Objective', 'Sell 120', 'Sell 120 '))).toEqual(['Objective', 'Sell 120'])
    expect(first(row('v:Run', { from: null, to: '2026-12-30' }, { from: '2026-12-30', to: null }))).toEqual(['Run', '~– 30 Dec 2026~+30 Dec 2026 –+'])
    expect(first(row('v:Sizes', L([['Bed', '1']], ['s1']), L([['Bed', '1', '']], ['s1'])))).toEqual(['Sizes', 'Bed · 1'])
    expect(first(row('v:Objective', null, null))).toEqual(['Objective', '–'])
  })
  // "几时改": a sitting goes on for a while, and each part of it was changed at a time of its own.
  it('says of each part when it was changed itself', () => {
    const [e] = edits(row('v:Objective', 'a', 'b', { at: '2026-12-28T07:02:00+00:00' }), row('title', 'x', 'y', { at: '2026-12-28T07:15:00+00:00' }))
    expect([e.at.slice(11, 16), e.parts.map(p => [p.name, p.at.slice(11, 16)])]).toEqual(['07:15', [['Objective', '07:02'], ['Title', '07:15']]])
  })
  it('is told in words: what it said, and what it says since', () => {
    const [e] = edits(row('v:Decisions', L([['Reel on 29 Dec'], ['White wall']], ['d1', 'd2']), L([['Reel on 28 Dec'], ['Poster too']], ['d1', 'd3'])), row('people', [], [MEI]))
    expect(e.parts.map(editWords)).toEqual([{ before: 'Reel on 29 Dec\nWhite wall', after: 'Reel on 28 Dec\nPoster too' }, { before: '', after: 'Mei' }])
  })
})
