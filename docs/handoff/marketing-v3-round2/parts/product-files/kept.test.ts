import { renderHook, act } from '@testing-library/react'
import { it, vi } from 'vitest'
const calls: unknown[] = []
vi.mock('@/lib/marketing/story-actions', () => ({ saveMktProduct: async (_b: string, _k: string, rev: number, p: any) => { calls.push(p); return { ok: true, doc: make({ rev: rev + 1, live: true, shown: { by: BY, series: null, story: true } }) } }, saveMktSeries: async () => ({}) }))
import { productFromRow, shownNow } from '@/lib/marketing/stories'
import * as books from '@/components/mkt/product/books'
import { useKept } from '@/components/mkt/product/useKept'
let BY = 'pos'
const make = (o: object) => productFromRow({ key: '00000000-0000-4000-8000-000000009010', name: 'Oak', kind: 'DINING', on: true, typed: false, skus: 1, rev: 1, live: false, items: [{ id: 'n', name: 'About', t: 'Oak' }], rows: [], photos: [], homes: [], homesOn: true, telling: 't', ...o })!
it('publish', async () => {
  for (const by of ['here', 'pos']) {
    BY = by; calls.length = 0
    const B: any = (books as any).PRODUCT_BOOK['2990']
    if (!B) { out(Object.keys(books)); return }
    const h = renderHook(() => useKept<any, any, any>(B, make({}), () => {}))
    let ok
    await act(async () => { h.result.current.put(() => ({ live: true, said: shownNow(make({})) })); ok = await h.result.current.flush() })
    out(by, 'flush says', ok, 'saves', JSON.stringify(calls))
    h.unmount()
  }
})
import { appendFileSync } from 'node:fs'
function out(...a: unknown[]) { appendFileSync('C:/Users/wenwe/AppData/Local/Temp/claude/s/588346841296/scratchpad/a/rv-product3/kept.out', a.join(' ') + '\n') }
