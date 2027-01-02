import { describe, expect, it } from 'vitest'
import { cellsIn, detailCols, placed, sizeCols, textOf, type Filled, layoutsIn } from './bulk'
import { asListed, choicesOf, isPicked, picked } from './choices'
import { asksOf } from './stories'

const sofa = (sizes: string[], rows = asksOf('SOFA')): Filled => ({ kind: 'SOFA', options: { sizes, modules: null, divan: [], total: [], thick: null, legs: [], fabrics: null }, rows })
const col = (name: string, kind = 'SOFA') => detailCols(kind).find(c => c.name === name)!

describe('the columns of many products at once', () => {
  it('are the rows every product of a kind has; its size is a sheet of its own', () => {
    expect(detailCols('SOFA').map(c => c.name)).toEqual(asksOf('SOFA').map(a => a.name).filter(n => n !== 'Size'))
    expect(detailCols('ACCESSORY').map(c => c.name)).toContain('Size')
    expect(sizeCols('MATTRESS', [], '')).toEqual([])
  })
  it('write in the product’s own row, whatever its letters; one it lacks is put in its place, and nothing leaves it as it was', () => {
    const d = sofa(['24'], [{ id: 'x', name: 'made in', v: 'China' }, { id: 'mine', name: 'Note', v: 'Mine' }])
    expect(col('Made in').write(d, 'Malaysia')).toEqual([{ id: 'x', name: 'made in', v: 'Malaysia' }, d.rows[1]])
    expect(col('Care').write(d, '')).toBe(d.rows)
    expect(col('Care').write(d, 'Wipe')).toContainEqual({ id: 'care', name: 'Care', v: 'Wipe' })
    const taken = sofa(['24'], [{ id: 'care', name: 'Cleaning', v: 'Dry' }])
    const rows = col('Care').write(taken, 'Wipe')
    expect([new Set(rows.map(r => r.id)).size, rows.find(r => r.name === 'Care')!.v]).toEqual([2, 'Wipe'])
  })
  it('a size: three figures for every seat any of them has, and only where the product has it', () => {
    const [a, c] = [sofa(['24']), sofa(['24', '30'])], cols = sizeCols('SOFA', [a, c], 'L-shape')
    expect(cols.map(x => `${x.group} ${x.name}`)).toEqual(['24″ seat Width', '24″ seat Depth', '24″ seat Height', '30″ seat Width', '30″ seat Depth', '30″ seat Height'])
    expect([cols[0].can(a), cols[3].can(a), cols[3].can(c)]).toEqual([true, false, true])
    const rows = cols[0].write(a, '280 cm')
    expect(rows.find(r => r.name === 'Size')!.v).toBe('L-shape, 24″ seat: W 280 cm')
    expect(cols[0].read({ ...a, rows })).toBe('280')
    const own = { ...a, rows: rows.map(r => (r.name === 'Size' ? { ...r, v: 'About three metres' } : r)) }
    expect(cols[0].can(own)).toBe(false)
  })
})

describe('what is copied and pasted', () => {
  it('goes there and back, line breaks and quotes in a cell too; Excel’s last line break begins no line', () => {
    const cells = [['a', 'say "hi"'], ['two\nlines', '']]
    expect(cellsIn(textOf(cells))).toEqual(cells)
    expect(cellsIn('a\tb\r\nc\td\r\n')).toEqual([['a', 'b'], ['c', 'd']])
    expect(cellsIn('5" leg\tx')).toEqual([['5" leg', 'x']])
  })
  it('one cell fills all that are marked; more stand from the first, and none past the sheet', () => {
    expect(placed([['x']], { r0: 1, r1: 3, c0: 0, c1: 0 }, 9, 9).map(p => p.r)).toEqual([1, 2, 3])
    expect(placed([['a'], ['b']], { r0: 0, r1: 3, c0: 0, c1: 0 }, 9, 9).map(p => p.v)).toEqual(['a', 'b', 'a', 'b'])
    expect(placed([['a', 'b'], ['c', 'd']], { r0: 1, r1: 1, c0: 1, c1: 1 }, 2, 2)).toEqual([{ r: 1, c: 1, v: 'a' }])
  })
})

describe('what a line is usually answered with', () => {
  it('one of them, or several; pressed again it goes, and words of one’s own stay', () => {
    const feel = choicesOf('SOFA', 'Seat feel')!, frame = choicesOf('SOFA', 'Frame')!
    expect([picked(feel, 'Soft', 'Firm'), picked(feel, 'Firm', 'Firm'), isPicked(feel, 'firm', 'Firm')]).toEqual(['Firm', '', true])
    expect([picked(frame, 'Teak, Plywood', 'Metal'), picked(frame, 'Teak, Plywood', 'Plywood')]).toEqual(['Teak, Plywood, Metal', 'Teak'])
    expect([asListed(feel, ' FIRM '), asListed(feel, 'Like a cloud'), choicesOf('SOFA', 'Care')]).toEqual(['Firm', 'Like a cloud', null])
  })
})

describe('the layouts of many sofas', () => {
  it('are all that any of them comes in; one that has not got it cannot be written in', () => {
    const of = (...pieces: string[]): Filled => { const d = sofa(['24']); return { ...d, options: { ...d.options, pieces } } }
    const two = of('2S'), ell = of('L(LHF)', '1S')
    expect(layoutsIn([ell, two])).toEqual(['1-seater', '2-seater', 'L-shape'])
    expect(sizeCols('SOFA', [two, ell], 'L-shape').slice(0, 1).map(c => [c.can(two), c.can(ell)])).toEqual([[false, true]])
  })
})
