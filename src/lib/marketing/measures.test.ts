import { describe, expect, it } from 'vitest'
import { blocksOf, figureOf, LAYOUTS, layoutsOf, measuresIn, withFigure, withoutLayout } from './measures'
import type { ProductDoc } from './stories'

const doc = (kind: string, sizes: string[]) => ({ kind, options: { sizes } }) as unknown as Pick<ProductDoc, 'kind' | 'options'>
const sofa = doc('SOFA', ['30', '24']), bed = doc('BEDFRAME', ['Q', 'K'])

describe('how large it is', () => {
  it('has a line for each seat size the POS has, and each bed size', () => {
    expect(blocksOf(sofa, '')).toEqual([{ layout: '3-seater', lines: [{ of: '3-seater, 24″ seat', name: '24″ seat' }, { of: '3-seater, 30″ seat', name: '30″ seat' }] }])
    expect(blocksOf(bed, '')[0].lines.map(l => l.name)).toEqual(['Queen', 'King'])
  })
  it('keeps the figures as words, in the page’s order, and reads them back', () => {
    let v = withFigure(sofa, '', '3-seater, 30″ seat', 'W', '230')
    v = withFigure(sofa, v, '3-seater, 24″ seat', 'W', '210')
    v = withFigure(sofa, v, '2-seater, 24″ seat', 'D', '95')
    v = withFigure(sofa, v, '3-seater, 24″ seat', 'H', '100 cm')
    expect(v).toBe('2-seater, 24″ seat: D 95 cm\n3-seater, 24″ seat: W 210 cm × H 100 cm\n3-seater, 30″ seat: W 230 cm')
    expect(measuresIn(v)).toHaveLength(3)
    expect(blocksOf(sofa, v).map(b => b.layout)).toEqual(['2-seater', '3-seater'])
    expect(withoutLayout(v, '3-seater')).toBe('2-seater, 24″ seat: D 95 cm')
    expect(withFigure(sofa, '3-seater, 24″ seat: W 210 cm', '3-seater, 24″ seat', 'W', '')).toBe('')
  })
  it('has the layouts this sofa’s own pieces make, and all of them where the POS says none', () => {
    const of = (...pieces: string[]) => ({ ...sofa, options: { ...sofa.options, pieces } })
    expect([layoutsOf(of('1S', '2S')), layoutsOf(of('2A(LHF)', 'L(RHF)')), layoutsOf(sofa), layoutsOf(bed)]).toEqual([['1-seater', '2-seater'], ['L-shape'], [...LAYOUTS], []])
    expect([blocksOf(of('1S', '2S'), '')[0].layout, blocksOf(of('2A(LHF)', '1A(RHF)', '1S'), '')[0].layout]).toEqual(['1-seater', '3-seater'])
    // What was written of one it has no more is still shown.
    expect(blocksOf(of('1S'), 'Corner, 24″ seat: W 300 cm').map(b => b.layout)).toEqual(['Corner'])
  })
  it('first what it is sold as at one price, then what else its pieces make', () => {
    const of = (sets: string[][], pieces: string[] = []) => layoutsOf({ ...sofa, options: { ...sofa.options, pieces, sets } })
    expect(of([['2A(LHF)', 'L(LHF)'], ['1A(P)(LHF)', '1A(P)(RHF)'], ['1A(P)(LHF)', '1A(P)(RHF)', '1NA'], ['1NA', '2A(LHF)', 'L(LHF)'], ['1A(LHF)', '2A(LHF)', 'CNR']], ['1S', '2S', 'CNR', 'L(LHF)']))
      .toEqual(['2-seater', '3-seater', 'L-shape', 'L-shape for 4', 'Corner', '1-seater'])
    expect(of([['6FT', '7FT'], ['CURVE'], ['6FT', 'CURVE']])).toEqual(expect.arrayContaining(['6 ft + 7 ft', 'Curve', '6 ft + curve']))
    expect(of([['1S'], ['1S', '2S', '3S'], ['1A(LHF)', '1A(LHF)', 'Console']])).toEqual(['1-seater', '2-seater', '2-seater with console', '3-seater'])
  })
  it('a point still being typed stays', () => {
    expect(figureOf('95.')).toBe('95.')
    expect(figureOf('95,5')).toBe('95.5')
    expect(measuresIn(withFigure(sofa, '', '3-seater, 24″ seat', 'W', '95.'))?.[0].at.W).toBe('95.')
  })
  it('a line of a size no longer sold is still there to be seen', () => {
    expect(blocksOf(sofa, '3-seater, 28″ seat: W 200 cm')[0].lines.map(l => l.name)).toEqual(['24″ seat', '30″ seat', '28″ seat'])
  })
  it('words somebody wrote are left alone', () => { expect(measuresIn('About 2 metres wide')).toBeNull(); expect(LAYOUTS).toContain('L-shape') })
})
