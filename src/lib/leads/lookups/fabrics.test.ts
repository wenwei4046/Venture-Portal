import { describe, expect, it } from 'vitest'
import { LIST_2990 } from '@/test/lead-catalogue'
import { catalogueOf } from './catalogue'
import { look, wordsOf } from './tools'

const bare = catalogueOf(LIST_2990)!
const cat = catalogueOf({ ...LIST_2990, fabricFeatures: { PASAR: { can: { repel: 'yes', proof: 'no' }, note: 'Wipe with a damp cloth' }, BATIK: { can: { pet: 'yes' }, note: 'RM 50 more' } } })!
const one = (fabric: string, c = cat) => wordsOf(look(c, 'get_product', { product: 'MERANTI', layout: '', size: '', fabric }))
const find = (covered: string, c = cat) => wordsOf(look(c, 'search_products', { words: '', kind: 'sofa', seats: 0, shape: 'any', size: 'any', covered, budget: 0 }))

describe('what a fabric can do, as the AI is told', () => {
  it('names the fabrics that do it, and never the whole sofa', () => {
    const w = one('water repellent')
    expect(w).toContain('## Its fabrics that are water repellent\n- PASAR')
    expect(w).toContain('PASAR: water repellent; not waterproof. Wipe with a damp cloth')
    expect(w).not.toContain('SONGKET')
    expect(w).toContain('never of the whole sofa')
  })
  it('does not pass water repellent off as waterproof, and says what is not written is not known', () => {
    const w = one('防水')
    expect(w).toContain('Of none of its fabrics is it written that it is waterproof')
    expect(w).toContain('a colleague will check')
  })
  it('says no money out of a note', () => { expect(one('pet friendly')).toContain('BATIK: pet friendly'); expect(one('pet friendly')).not.toContain('RM 50') })
  it('finds the sofas that come in such a fabric', () => { const w = find('water repellent'); expect(w).toContain('MERANTI'); expect(w).toContain('## The fabrics that are water repellent\n- PASAR') })
  it('says nothing new where nothing is written', () => { expect(one('', bare)).not.toContain('What its fabrics can do'); expect(one('pasar', bare)).not.toContain('What a fabric can do') })
})
