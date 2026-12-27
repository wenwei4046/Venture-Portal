import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { CoNamed, LogosProvider, type MarkedCo } from './CoMark'

// Loo, 28 Dec 2026 (B14): "公司 logo 没有字：New Task 选公司、Billing 和 Sold 的 tab、Work List、task page." The marks of Houzs Century, Dreamcrafter and The Conts are
// drawings: whoever does not know them by heart could not tell which company it was.
describe('whose it is, by sight', () => {
  const seen = (co: MarkedCo, given: readonly MarkedCo[] = []) => {
    const { container, unmount } = render(<LogosProvider value={given}><CoNamed co={co} /></LogosProvider>)
    const mark = container.querySelector('[data-co]')
    const out = { words: container.textContent, mark: mark ? (mark.getAttribute('aria-label') ? 'says it' : 'silent') : 'none' }
    unmount()
    return out
  }
  it('a mark that is only a drawing has its name with it, said once', () => {
    for (const [code, name] of [['HC', 'Houzs Century'], ['DC', 'Dreamcrafter'], ['CONTS', 'The Conts']]) expect(seen({ code, name })).toEqual({ words: name, mark: 'silent' })
  })
  it('one that is its name stands alone, and a company without one is written out', () => {
    expect([seen({ code: 'CAR', name: 'Carres' }), seen({ code: '2990', name: '2990 Home' })]).toEqual([{ words: '', mark: 'says it' }, { words: '', mark: 'says it' }])
    expect([seen({ code: 'HK', name: 'Hookka Industries' }), seen({ code: 'LUME', name: 'Lumen Café' })]).toEqual([{ words: 'HOOKKA', mark: 'none' }, { words: 'Lumen Café', mark: 'none' }])
  })
  it('goes by the logo its page in the Library gave it', () => {
    const co = { code: 'LUME', name: 'Lumen Café' }
    expect(seen(co, [{ ...co, logo: 'library/lume.png', wide: 1.1 }])).toEqual({ words: 'Lumen Café', mark: 'silent' })
    expect(seen(co, [{ ...co, logo: 'library/lume.png', wide: 3.4 }])).toEqual({ words: '', mark: 'says it' })
  })
})
