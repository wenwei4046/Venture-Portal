import { describe, expect, it } from 'vitest'
import { SECTIONS, showroomFields, showroomWhys } from '@/test/showroom-fields'
import { asked, blankForm, formOf, formPayload, formProblem, homeFromRow, inWords, isLogCode, phoneFound, withVisit, wordOf, type LogFieldDef, type LogForm } from './model'
import { listed, namesIn, renamed, shownProduct, typedAs } from './products'

const home = { today: '2026-12-30', brands: ["2990's"], me: 'Elvis', meId: 'e', staff: [{ id: 'e', name: 'Elvis' }, { id: 'o', name: 'Other' }], fields: showroomFields(["2990's"]), whys: [] as LogFieldDef[], sections: SECTIONS }
const ok: LogForm = { ...blankForm(home), phone: '012-345 6789', name: 'Ana', repeat: 'new', source: 'facebook', products: ["[2990's] Sofa - Trrbu"], status: 'follow_up' }
const at = (p: Partial<LogForm>, h: typeof home = home) => formProblem({ ...ok, ...p }, h)?.at ?? null

describe('the showrooms’ visit log', () => {
  it('knows its own link', () => {
    expect([isLogCode('v-ABCDEFGH23'), isLogCode('v-ABCDEFGH2'), isLogCode('v-ABCDEFGH10'), isLogCode(null)]).toEqual([true, true, true, false])
    // Its name too, as the address has it.
    expect(['kelanajaya', '2990pj', 'pj-2', 'KelanaJaya', 'a', 'a b', '-pj', 'x'.repeat(41), "pj'"].map(isLogCode)).toEqual([true, true, true, true, false, false, false, false, false])
  })
  it('takes a number back as it was shown: by its last four', () => {
    expect([at({ phone: '•••• 6789' }), at({ phone: '•••• 678' }), at({ phone: '•••• 67890' })]).toEqual([null, 'phone', 'phone'])
    expect([phoneFound('•••• 6789', '0123456789'), phoneFound('•••• 6789', '678'), phoneFound('•••• 6789', '0123456780'), phoneFound('', '678')]).toEqual([true, true, false, false])
  })
  it('says the first thing that is missing', () => {
    expect(at({})).toBeNull()
    expect([at({ phone: '', name: '' }), at({ phone: '0123' }), at({ name: ' ' })]).toEqual([null, 'phone', 'name'])
    expect([at({ repeat: '' }), at({ staff: '' }), blankForm(home).staff, wordOf([], 'brand', 'Carress')]).toEqual(['repeat', 'staff', 'e', 'Carres'])
    expect([at({ source: '' }), at({ products: [] }), at({ status: '' }), at({ visitOn: '2026-12-31' })]).toEqual(['source', 'products', 'status', 'visitOn'])
    expect([at({ brand: '' }), at({ brand: '' }, { ...home, brands: ['Carress', 'Akemi'] })]).toEqual([null, 'brand'])
    const won = { status: 'close_sales', items: ['A'], sales: '2,990', orderNo: 'SO-1' } as const
    expect([at({ ...won, items: [...won.items] }), at({ ...won, items: [] }), at({ ...won, items: ['A'], sales: '0' }), at({ ...won, items: ['A'], orderNo: '' }), at({ ...won, items: ['A'], visitOn: '2026-12-30', purchaseOn: '2026-12-29' })])
      .toEqual([null, 'items', 'sales', 'orderNo', 'purchaseOn'])
  })
  it('wants what Other is, and sends it as one more name', () => {
    expect([at({ staff: 'o' }), at({ staff: 'o', staffOther: 'Aina' }), at({ productOther: ' ' }), at({ products: [], productOther: 'Rug' })]).toEqual(['staffOther', null, 'products', null])
    const won = { status: 'close_sales', items: ['A'], sales: '1', orderNo: '1' } as const
    expect([at({ ...won, items: ['A'], itemOther: '' }), at({ ...won, items: [], itemOther: 'Rug' })]).toEqual(['items', null])
    expect(formPayload({ ...ok, products: ['A'], productOther: 'Rug, [round]' }).products).toEqual(['A', 'Rug round'])
    const h = homeFromRow({ me: 'Other', meId: 'o', visits: [{ by: 'Aina', addOns: 'Fabric, 1 seater' }] })
    expect([formOf(h.visits[0], h).staffOther, formOf(h.visits[0], h).addOns]).toEqual(['Aina', 'Fabric, 1 seater'])
  })
  it('sends an amount without its commas', () => {
    const p = formPayload({ ...ok, status: 'close_sales', sales: '2,990.50' })
    expect([p.sales, formPayload({ ...ok, sales: '10' }).sales]).toEqual(['2990.50', ''])
  })
  it('opens a visit as it was kept, and puts it back in its place', () => {
    const h = homeFromRow({ today: '2026-12-30', me: 'Elvis', shop: 'PJ', brands: ["2990's"], products: [], visits: [{ id: 'a', visitOn: '2026-12-28', name: 'Ana', phone: '0123456789', source: 'xhs', products: 'A, B', status: 'close_sales', sales: 2990, items: 'B' }] })
    const f = formOf(h.visits[0], h)
    expect([f.products, f.items, f.sales, f.purchaseOn]).toEqual([['A', 'B'], ['B'], '2990', '2026-12-30'])
    expect(withVisit(h.visits, { ...h.visits[0], id: 'b', visitOn: '2026-12-30' }).map(v => v.id)).toEqual(['b', 'a'])
    expect(withVisit(h.visits, { ...h.visits[0], name: 'Ana Lim' }).map(v => v.name)).toEqual(['Ana Lim'])
  })
  it('asks what the showroom put on its form, and no more', () => {
    const own: LogFieldDef = { key: 'x1', label: 'Budget', kind: 'number', section: 'sold', must: true, options: [] }
    const h = { ...home, fields: [...home.fields.filter(x => x.key !== 'repeat').map(x => (x.key === 'phone' ? { ...x, must: true } : x)), own] }
    expect([at({ repeat: '' }, h), at({ phone: '' }, h)]).toEqual([null, 'phone'])
    const won = { status: 'close_sales' as const, items: ['A'], sales: '1', orderNo: '1' }
    expect([formProblem({ ...ok, ...won }, h), at({ ...won, extra: { x1: 'lots' } }, h), at({ ...won, extra: { x1: '3,000' } }, h)]).toEqual([{ at: 'x1', why: 'Budget, please.' }, 'x1', null])
    expect(formPayload({ ...ok, extra: { x1: '3,000' } }, h.fields).extra).toEqual({ x1: '3000' })
    expect(asked(h.fields, h.sections, 'close_sales').map(x => x.key).slice(-7)).toEqual(['purchaseOn', 'orderNo', 'items', 'addOns', 'sales', 'x1', 'remarks'])
  })
  // 1 Jan 2027, the owner: "快选必填，打字和语音不必填"; "Status 后来改了，旧的原因要留着，新的另外写".
  it('asks why of the status alone, right under it, and never for more than one pick', () => {
    const h = { ...home, whys: showroomWhys() }, won = { status: 'close_sales' as const, items: ['A'], sales: '1', orderNo: '1' }
    const order = (status: LogForm['status']) => asked(h.fields, h.sections, status, h.whys).map(x => x.key).slice(8)
    expect([order(''), order('follow_up'), order('not_buying')]).toEqual([['status', 'remarks'], ['status', 'why_follow_up', 'remarks'], ['status', 'why_not_buying', 'remarks']])
    expect(order('close_sales').slice(0, 3)).toEqual(['status', 'why_close_sales', 'purchaseOn'])
    expect([formProblem(ok, h), formProblem({ ...ok, whys: { follow_up: { picks: [], said: '打了字' } } }, h), at({ whys: { follow_up: { picks: ['价钱'], said: '' } } }, h)]).toEqual([{ at: 'why_follow_up', why: 'Pick at least one.' }, { at: 'why_follow_up', why: 'Pick at least one.' }, null])
    // What was picked of another status answers nothing of this one.
    expect(at({ ...won, whys: { follow_up: { picks: ['价钱'], said: '' } } }, h)).toBe('why_close_sales')
    expect([at({}, { ...h, whys: h.whys.map(x => ({ ...x, must: false })) }), at({}, { ...h, whys: [] })]).toEqual([null, null])
  })
  it('sends why of the status it is saved with, and nothing where it was not asked', () => {
    const whys = { follow_up: { picks: ['价钱'], said: '太贵' }, close_sales: { picks: ['优惠'], said: '' } }
    expect([formPayload({ ...ok, whys }).why, formPayload({ ...ok, status: 'close_sales', whys }).why, 'why' in formPayload(ok), 'whys' in formPayload({ ...ok, whys })]).toEqual([whys.follow_up, whys.close_sales, false, false])
  })
  it('opens with what was said of each status, its picks as they are kept', () => {
    const h = homeFromRow({ today: '2026-12-30', whys: showroomWhys(), visits: [{ id: 'a', status: 'close_sales', extra: { why_close_sales: ['优惠'], why_follow_up: ['价钱'] }, whys: [{ status: 'close_sales', picks: ['优惠'], said: '' }, { status: 'follow_up', on: '2026-12-28', picks: ['价钱', '等 11.11'], said: '要问太太' }] }] })
    expect([h.whys.length, formOf(h.visits[0], h).whys]).toEqual([3, { close_sales: { picks: ['优惠'], said: '' }, follow_up: { picks: ['价钱', '等 11.11'], said: '要问太太' } }])
    // Read by the names of today; one deleted since, as it was.
    const renamed = h.whys.map(x => ({ ...x, options: x.options.map(o => (o.v === '价钱' ? { ...o, label: '太贵' } : o)) }))
    expect(inWords(h.visits[0].whys, renamed).map(w => w.picks)).toEqual([['优惠'], ['太贵', '等 11.11']])
    // From a database that says nothing of it.
    expect([homeFromRow({ visits: [{ id: 'a' }] }).whys, homeFromRow({ visits: [{ id: 'a' }] }).visits[0].whys]).toEqual([[], []])
  })
  it('keeps a product where the reports read it, under a new name or category', () => {
    expect([listed('Sofa', 'Boaat', "2990's"), listed('Rugs', 'Round'), listed('Bed frame', 'Oak'), renamed("[2990's] Sofa - Trrbu", 'Trrbu 2'), renamed('Bedframe', 'Oak')]).toEqual(["[2990's] Sofa - Boaat", 'Round', '[Bedframe] Bedframe - Oak', "[2990's] Sofa - Trrbu 2", 'Oak'])
  })
  it('reads a product as the showrooms’ lists write it', () => {
    expect(["[2990's] Sofa - Trrbu", '[Mattress] L1201S', 'Bedframe', '[Happi Sleep] Mattress - GridCool', '[Akemi] OASIS', 'Other', '[Carres] Mattress - Whisper·S', '[Sofa] AM 9055'].map(p => Object.values(shownProduct(p)).join('|')))
      .toEqual(["Sofa|Trrbu|2990's", 'Mattress|L1201S|', 'Bed frame|Bed frame|', 'Mattress|GridCool|Happi Sleep', 'Mattress|OASIS|Akemi', 'Other|Other|', 'Mattress|Whisper·S|Carres', 'Sofa|AM 9055|'])
    expect([typedAs('Dining', 'Marble'), typedAs('Bed frame', 'Oak'), typedAs(null, 'Lamp'), '[Dining] Dining table'].map(p => Object.values(shownProduct(p)).join('|'))).toEqual(['Dining|Marble|', 'Bed frame|Oak|', 'Other|Lamp|', 'Dining|Dining table|'])
    expect(namesIn(' A, B,, A ')).toEqual(['A', 'B'])
  })
})
