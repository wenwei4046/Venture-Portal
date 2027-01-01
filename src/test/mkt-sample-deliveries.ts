// Deliveries of 2990's sofas as `mkt_delivery_book()` answers them (mig 20270101210000), all made up: no customer, no address, and every photo drawn. For the tests of Marketing ›
// Product › From deliveries and of a product's own Homes, and for a page drawn to be looked at.

type Row = Record<string, unknown>
export const SOFAS = { kabbin: 'bbbbbbbb-0000-4000-8000-000000000001', xammar: 'bbbbbbbb-0000-4000-8000-000000000002', annsa: 'bbbbbbbb-0000-4000-8000-000000000003' }
const sofa = (modelId: string, modelCode: string, more: Row = {}): Row => ({ modelId, modelCode, layout: '2A + L', parts: ['2A(LHF)', 'L(RHF)'], seatSize: '28', fabricCode: 'EZ-002', colour: 'Sand', leg: '6"', specials: [], ...more })
const photo = (id: string, n: number, more: Row = {}): Row => ({ id, n, path: `delivery/${id}/photo.webp`, stands: null, key: null, by: null, at: null, off: false, passed: [], ...more })
const used = (key: string, at: string, by = 'Mei Ling'): Row => ({ stands: 'use', key, by, at })

/** Four of KABBIN, one of a model nobody knows, two of a delivery that brought two models, one of a delivery with two KABBINs that are not the same. */
export const sampleDeliveries = (): Row[] => [
  { id: 'd1', no: '2990-DO-TEST-1', on: '2026-12-31', town: 'Subang Jaya', home: 'Condo', sofas: [sofa(SOFAS.kabbin, 'KABBIN')], photos: [1, 2, 3, 4].map(n => photo(`photo-000${n}`, n)) },
  { id: 'd2', no: '2990-DO-TEST-2', on: '2026-12-30', town: 'Klang', home: 'Landed', sofas: [sofa(SOFAS.xammar, 'XAMMAR', { layout: '1A + CNR + 2A', parts: ['1A(LHF)', 'CNR', '2A(RHF)'], colour: 'Stone', fabricCode: 'BF-07' }), sofa(SOFAS.annsa, 'ANNSA', { layout: '3S', parts: ['3S'], colour: '' })], photos: [photo('photo-0005', 1), photo('photo-0006', 2)] },
  { id: 'd3', no: '2990-DO-TEST-3', on: '2026-12-29', town: '', home: '', sofas: [sofa('', 'OLD NAME', { layout: '', parts: [], seatSize: '', fabricCode: '', colour: '', leg: '' })], photos: [photo('photo-0007', 1)] },
  { id: 'd4', no: '2990-DO-TEST-4', on: '2026-12-28', town: 'Shah Alam', home: 'Landed', sofas: [sofa(SOFAS.kabbin, 'KABBIN', { colour: 'Oat' }), sofa(SOFAS.kabbin, 'KABBIN', { layout: '3S', parts: ['3S'], colour: 'Oat' })], photos: [photo('photo-0008', 1)] },
  { id: 'd5', no: '2990-DO-TEST-5', on: '2026-12-20', town: 'Cheras', home: 'Condo', sofas: [sofa(SOFAS.kabbin, 'KABBIN')], photos: [photo('photo-0009', 1, used(SOFAS.kabbin, '2026-12-31T02:00:00Z')), photo('photo-0010', 2, used(SOFAS.kabbin, '2026-12-31T02:01:00Z')), photo('photo-0011', 3, { stands: 'no', key: SOFAS.kabbin, by: 'Mei Ling', at: '2026-12-31T02:02:00Z', passed: [SOFAS.kabbin] })] },
]
const home = (n: number, from: string): Row => ({
  id: `h${n}`, path: `product/h${n}/home.jpg`, preview: `product/h${n}/small.jpg`, mime: 'image/jpeg', from, area: 'Cheras', lay: '2A + L', say: '', ok: true,
  facts: { layout: '2A + L', shape: 'L-shape', seatSize: '28', fabricCode: 'EZ-002', colour: 'Sand', leg: '6"', homeType: 'Condo', town: 'Cheras', deliveredMonth: '2026-12', parts: ['2A(LHF)', 'L(RHF)'] },
})
export const sampleHomes = (): Record<string, Row> => ({ 'photo-0009': home(9, 'photo-0009'), 'photo-0010': home(10, 'photo-0010') })

/** What a tab of them reads. */
export function sampleBook(tab: 'new' | 'use' | 'no' = 'new', key: string | null = null, all: Row[] = sampleDeliveries(), homes = sampleHomes()): Row {
  const photos = (d: Row) => d.photos as Row[]
  const is = (p: Row) => (p.stands === 'use' ? 'use' : p.off || !p.path ? null : p.stands === 'no' ? 'no' : 'new')
  const n = { new: 0, use: 0, no: 0 }
  for (const p of all.flatMap(photos)) { const at = is(p); if (at) n[at]++ }
  const mine = (d: Row, p: Row) => is(p) === tab && (key === null || (tab === 'new' ? (d.sofas as Row[]).some(s => s.modelId === key) && !(p.passed as string[]).includes(key) : p.key === key))
  const here = all.filter(d => photos(d).some(p => mine(d, p)))
  return { n, photos: here.flatMap(d => photos(d).filter(p => mine(d, p)).map(p => p.id)), more: false, deliveries: here, homes: tab === 'use' ? homes : {} }
}
