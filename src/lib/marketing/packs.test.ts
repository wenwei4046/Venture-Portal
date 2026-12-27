import { describe, expect, it } from 'vitest'
import { samplePackRow } from '@/test/mkt-sample-billing'
import { sampleFlowId, sampleWorkflows } from '@/test/mkt-sample-newtask'
import { everySays, holdsBack, jobsOf, jobsSay, linesPayload, MAX_N, packFlowsFromRow, packsFromRow, priceSays, sameLines, withCount, withFlow, type PackLine } from './packs'

// 2026-12-27 — Builder › Product (Marketing View v2, note 17): what Marketing sells, read as mkt_products() answers it and its workflows as
// they were last saved. The database's side: tests/member-sql/validate-marketing-sold-lines.mjs.

const [REELS, POSTER, BANNER] = ['Reels video', 'Social media poster', 'Banner'].map(sampleFlowId)
const flows = new Map(packFlowsFromRow(sampleWorkflows()).map(w => [w.id, w]))
const row = (over: object) => ({ id: 'p', code: 'PRD-26001', name: 'A', kind: 'one', price: null, status: 'active', rev: 1, version: 1, changed: false, groups: [], ...over })
const one = (over: object) => packsFromRow({ products: [row(over)] })[0]
const line = (flow: string, n: number, name = ''): PackLine => ({ flow, name, n })

describe('what is read', () => {
  it("the handoff's six, in the order they were made", () => {
    const packs = packsFromRow({ products: [...samplePackRow().products].reverse() })
    expect(packs.map(p => [p.name, jobsSay(jobsOf(p, flows)).replace(/\u00a0/g, ' '), priceSays(p), everySays(p)])).toEqual([
      ['2 posts', 'Reels video ×2', 'RM 2,400', ''], ['Social media package', 'Reels video ×2, Social media poster ×4', 'RM 3,900', 'per month'],
      ['Fair package', 'Fair booth, Banner ×2, Media buying', 'RM 2,600', ''], ['Product launch', 'Product photos, Landing page, Reels video', 'RM 4,500', ''],
      ['Monthly ads', 'Media buying, Social media poster ×2', 'RM 1,900', 'per month'], ['Outlet opening', 'Banner ×2, Reels video, Social media poster ×3', 'RM 3,200', ''],
    ])
    expect(packsFromRow({ products: [row({ id: 'b', code: 'PRD-261000' }), row({ id: 'a', code: 'PRD-26999' })] }).map(p => p.id)).toEqual(['a', 'b'])
    expect([packsFromRow(null), packFlowsFromRow('x')]).toEqual([[], []])
  })
  it('a workflow once, however many groups hold it; an item without one by its own name; none of a thing is not in it', () => {
    const groups = [{ name: 'Video', items: [{ name: '', qty: 2, workflow: REELS }, { name: 'Voice over', qty: 1 }, { name: 'Nothing', qty: 0 }, { name: '', qty: 3 }] }, { name: 'More', items: [{ name: 'Reels', qty: 1, workflow: REELS }] }]
    const p = one({ groups })
    expect(p.lines).toEqual([line(REELS, 3), line('', 1, 'Voice over')])
    expect(jobsOf(p, flows).map(j => [j.name, j.icon, j.saved, j.stages.length])).toEqual([['Reels video', 'video', true, 5], ['Voice over', 'pack', false, 0]])
    expect(linesPayload(p.lines)).toEqual([{ name: '', items: [{ name: '', qty: 3, workflow: REELS }, { name: 'Voice over', qty: 1 }] }])
  })
  it("on Billing's list only while it is on sale: a draft and one taken off have no version there", () => {
    expect([one({}), one({ changed: true }), one({ status: 'draft', version: 0 }), one({ status: 'retired', version: 3 })].map(p => [p.version, p.edited])).toEqual([[1, false], [1, true], [0, true], [0, true]])
    expect([one({ price: 0 }).price, one({ price: '1900.50' }).price]).toEqual([null, 1900.5])
  })
  it('its workflows as they were last saved, not as somebody is changing them; one never saved as it stands', () => {
    const [w] = (sampleWorkflows() as { workflows: Record<string, unknown>[] }).workflows
    const draft = w.draft as unknown[]
    const read = (over: object) => packFlowsFromRow({ workflows: [{ ...w, ...over }] })[0]
    const edited = read({ version: 2, action: 'New name', icon: 'camera', pubName: 'Reels video', pubIcon: 'video', pubStages: draft.slice(0, 2) })
    expect([edited.name, edited.icon, edited.stages.length, edited.saved]).toEqual(['Reels video', 'video', 2, true])
    const fresh = read({ version: 0 })
    expect([fresh.stages.length, fresh.saved]).toEqual([draft.length, false])
  })
})

describe('what it says', () => {
  it('nothing in it, no price', () => {
    const p = one({ kind: 'recurring' })
    expect([jobsSay(jobsOf(p, flows)), priceSays(p), everySays(p)]).toEqual(['No workflow yet', 'No price', ''])
  })
  it('why it cannot be provided yet: not saved, nothing in it, none of its workflows saved', () => {
    const jobs = (saved: boolean) => jobsOf({ lines: [line(REELS, 1)] }, new Map([[REELS, { id: REELS, name: 'Reels video', icon: 'video' as const, stages: [], saved }]]))
    expect([holdsBack(true, jobs(true)), holdsBack(false, []), holdsBack(false, jobsOf({ lines: [line('', 1, 'Voice over')] }, flows)), holdsBack(false, jobs(false)), holdsBack(false, jobs(true))])
      .toEqual(['Save first', 'No workflow', 'No workflow', 'No saved workflow', ''])
  })
})

describe('changed', () => {
  const lines = [line(REELS, 2), line(POSTER, 1)]
  it('one more of a workflow in it, or a new line at the end', () => {
    expect([withFlow(lines, POSTER), withFlow(lines, BANNER)]).toEqual([[line(REELS, 2), line(POSTER, 2)], [...lines, line(BANNER, 1)]])
    expect(withFlow([line(REELS, MAX_N)], REELS)).toEqual([line(REELS, MAX_N)])
  })
  it('more, less, and one less than one: it goes', () => {
    expect([withCount(lines, 0, 1), withCount(lines, 0, -1), withCount(lines, 1, -1)]).toEqual([[line(REELS, 3), line(POSTER, 1)], [line(REELS, 1), line(POSTER, 1)], [line(REELS, 2)]])
    expect(withCount([line(REELS, MAX_N)], 0, 1)[0].n).toBe(MAX_N)
  })
  it('the same lines in the same order are no change', () => {
    expect([sameLines(lines, lines.map(l => ({ ...l }))), sameLines(lines, [...lines].reverse())]).toEqual([true, false])
  })
})
