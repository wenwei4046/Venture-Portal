import { describe, expect, it } from 'vitest'
import { fabricBook, fabricWords, featuresAsked, saidOf } from './fabrics'

describe('what a fabric can do', () => {
  it('is found under the series however it is written, and what is not understood is dropped', () => {
    const book = fabricBook({ 'Monza Leather': { can: { repel: 'yes', proof: 'no', other: 'yes', pet: 'maybe' }, note: ' Wipe dry ' }, WEAVE: { can: {} }, X: 3 })
    expect(Object.keys(book)).toHaveLength(1)
    expect(fabricWords(saidOf(book, 'MONZA LEATHER'))).toBe('water repellent; not waterproof. Wipe dry')
    expect(fabricWords(saidOf(book, 'WEAVE'))).toBe('')
  })
  it('hears what is asked in three languages, and keeps waterproof apart from water repellent', () => {
    const ids = (w: string) => featuresAsked(w).map(f => f.id)
    expect(ids('waterproof')).toEqual(['proof'])
    expect(ids('有没有防水的布')).toEqual(['proof'])
    expect(ids('防泼水')).toEqual(['repel'])
    expect(ids('ada kucing')).toEqual(['pet'])
    expect(ids('pet friendly and easy to clean')).toEqual(['pet', 'clean'])
    expect(ids('beige')).toEqual([])
  })
})
