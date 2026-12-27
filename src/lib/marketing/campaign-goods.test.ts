import { describe, expect, it } from 'vitest'
import { forCompany, meantBy, withOne } from './campaign-goods'
import type { Good } from './campaigns'

// 2026-12-27 — the review of #1383: which product a name typed is, and what becomes of it once it is known whose the campaign is.

const good = (sub: string, id: string, name: string, code?: string): Good => ({ sub, id: `model:${id}`, name, ...(code ? { code } : {}) })
const TAMMAN = good('2990', 't', 'TAMMAN', '7218')
const G = [{ sub: '2990', id: 'all:SOFA', name: 'All sofas', n: 2 }, TAMMAN, good('2990', 'f', 'FENRIR'), good('hc', 'h', 'Fenrir'), good('hc', 'x', 'Bed one', '7218X')]

describe('what a name typed means', () => {
  it('its name first, then its code, then a name of before; part of one is nothing', () => {
    const at = (v: string, goods = G) => { const p = meantBy(v, goods, [{ name: 'Corner shelf' }], []); return p && (p.id ?? p.name) }
    expect(['tam-man', '7218', 'cornershelf', 'tam', '72', '--'].map(v => at(v))).toEqual(['model:t', 'model:t', 'Corner shelf', null, null, null])
    // Another is called what this one's code is.
    expect(at('7218', [...G, good('2990', 'n', '7218')])).toBe('model:n')
  })
  it('two companies have one: nobody’s yet, a name of its own', () => {
    expect([meantBy('fenrir', G, [], []), meantBy('fenrir', G, [], [{ name: 'Fenrir' }])]).toEqual(['', { name: 'Fenrir' }])
  })
})

it('picked, a product takes the place of its name and of its code, typed before', () => {
  expect(withOne([{ name: 'tamman' }, { name: '7218' }, { name: 'Lamp' }], TAMMAN)).toEqual([{ name: 'Lamp' }, { id: 'model:t', name: 'TAMMAN' }])
})

it('whose it is, said: names and codes are its products, each once; another’s alone goes, and is named', () => {
  const on = [{ name: '7218' }, { name: 'Tamman' }, { name: 'Lamp' }, { id: 'model:h', name: 'Fenrir' }, { id: 'model:x', name: 'Bed one' }, { id: 'all:BED', name: 'All beds' }]
  const { products, gone } = forCompany(on, G.filter(g => g.sub === '2990'))
  expect([products.map(p => p.id ?? p.name), gone.map(p => p.name)]).toEqual([['model:t', 'Lamp', 'model:f'], ['Bed one', 'All beds']])
})
