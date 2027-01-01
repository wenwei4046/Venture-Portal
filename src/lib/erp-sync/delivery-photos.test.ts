import { describe, expect, it } from 'vitest'
import { DELIVERIES_MAX, parseDeliveryPhotos, photoPath, pictureOf } from './delivery-photos'

// The photos of a 2990 delivery (contract §16, 2027-01-01): only the names the two sides agreed reach the database. Everything here is made up.
const sofa = { modelId: 'AB12', modelCode: 'KABBIN', layout: ' 2A  + L ', parts: ['2A(LHF)', 'L(RHF)'], seatSize: 28, fabricCode: 'EZ-002', colour: 'Sand', leg: '6"', specials: ['Latex seat'] }
const one = { deliveryId: 'do-1', doNo: '2990-DO-TEST-1', state: 'delivered', deliveredAt: '2026-12-12T18:30:00Z', town: 'Subang Jaya', homeType: 'Condo', photos: [{ photoId: 'photo-0001', n: 1, mime: 'image/webp', bytes: 90_000 }], sofas: [sofa] }
const sent = (over: object = {}, more: object = {}) => ({ companyId: 2, snapshotAt: '2026-12-12T20:00:00Z', deliveries: [{ ...one, ...over }], ...more })
const read = (over: object = {}, more: object = {}) => parseDeliveryPhotos(sent(over, more))
const first = (over: object = {}) => { const r = read(over); if (!r.ok) throw new Error(r.error); return r.batch.deliveries[0] }

describe('parseDeliveryPhotos', () => {
  it('a delivery as the database takes it: its day is the office’s, its words on one line', () => {
    expect(first()).toEqual({
      deliveryId: 'do-1', doNo: '2990-DO-TEST-1', state: 'delivered', deliveredOn: '2026-12-13', town: 'Subang Jaya', homeType: 'Condo', photos: [{ photoId: 'photo-0001', n: 1, mime: 'image/webp', bytes: 90_000 }],
      sofas: [{ modelId: 'ab12', modelCode: 'KABBIN', layout: '2A + L', parts: ['2A(LHF)', 'L(RHF)'], seatSize: '28', fabricCode: 'EZ-002', colour: 'Sand', leg: '6"', specials: ['Latex seat'] }],
    })
    expect(first({ deliveredAt: '2026-12-12' }).deliveredOn).toBe('2026-12-12')
  })
  it('a name, a number, an address, a price or a place sent by mistake is dropped, wherever it is', () => {
    const r = read({ customerName: 'SECRET', phone: 'SECRET', address: 'SECRET', postcode: 'SECRET', lat: 'SECRET', driver: 'SECRET', note: 'SECRET', photos: [{ ...one.photos[0], key: 'SECRET', gps: 'SECRET' }], sofas: [{ ...sofa, priceSen: 'SECRET', costSen: 'SECRET' }] }, { salesperson: 'SECRET' })
    expect(r.ok).toBe(true)
    expect(JSON.stringify(r)).not.toContain('SECRET')
  })
  it('withdrawn, it says nothing else — whatever is sent with it', () => {
    expect(first({ state: 'withdrawn' })).toEqual({ deliveryId: 'do-1', doNo: '2990-DO-TEST-1', state: 'withdrawn', deliveredOn: null, town: '', homeType: '', photos: [], sofas: [] })
    expect(first({ state: 'withdrawn', photos: undefined, sofas: undefined, deliveredAt: null }).photos).toEqual([])
  })
  it('what is missing or of another kind says nothing; a size may be words, or two', () => {
    expect(first({ town: null, homeType: 7, deliveredAt: 'soon', photos: [{ photoId: 'photo-0001' }], sofas: [{ seatSize: 'Flat', parts: 'no list', colour: null }, { seatSize: '24/28' }] })).toMatchObject({
      town: '', homeType: '7', deliveredOn: null, photos: [{ photoId: 'photo-0001', n: 0, mime: '', bytes: null }], sofas: [{ seatSize: 'Flat', parts: [], colour: '', modelId: '' }, { seatSize: '24/28' }],
    })
    expect(first({ town: 'x'.repeat(500) }).town).toHaveLength(80)
    // Delivered, and the ERP does not know when: it is taken, without a day.
    expect(first({ deliveredAt: null })).toMatchObject({ state: 'delivered', deliveredOn: null, town: 'Subang Jaya' })
  })
  it.each([
    [{}, { companyId: 1 }, "companyId must be 2 (2990's Home)"],
    [{}, { snapshotAt: 'yesterday' }, 'snapshotAt must be a time'],
    [{}, { deliveries: [] }, '1 to 50 deliveries in one call'],
    [{}, { deliveries: Array.from({ length: DELIVERIES_MAX + 1 }, (_, i) => ({ ...one, deliveryId: `do-${i}` })) }, '1 to 50 deliveries in one call'],
    [{}, { deliveries: [one, one] }, '2990-DO-TEST-1 is listed twice'],
    [{ deliveryId: 'a b' }, {}, 'a delivery needs its deliveryId'],
    [{ doNo: ' ' }, {}, 'do-1 needs its doNo'],
    [{ state: 'sent' }, {}, '2990-DO-TEST-1: state is "delivered" or "withdrawn"'],
    // A list that did not arrive is no empty one: every photo of it would be taken off.
    [{ photos: undefined }, {}, '2990-DO-TEST-1: photos and sofas must be lists'],
    [{ sofas: 'KABBIN' }, {}, '2990-DO-TEST-1: photos and sofas must be lists'],
    [{ photos: [{ photoId: '../../etc' }] }, {}, '2990-DO-TEST-1: a photo needs its photoId — 8 to 64 letters, digits, "-" or "_"'],
    [{ photos: Array.from({ length: 101 }, (_, i) => ({ photoId: `photo-${i}00000` })) }, {}, '2990-DO-TEST-1: at most 100 photos and 30 sofas on a delivery'],
    [{ sofas: ['KABBIN'] }, {}, '2990-DO-TEST-1: a sofa is an object'],
  ])('refuses the whole call, with the reason: %#', (over, more, error) => {
    expect(read(over, more)).toEqual({ ok: false, error })
  })
  it('what is no object at all is refused too', () => {
    for (const v of [null, 'x', [], 3]) expect(parseDeliveryPhotos(v).ok).toBe(false)
  })
})

describe('pictureOf', () => {
  const bytes = (...b: number[]) => new Uint8Array([...b, 0, 0, 0, 0])
  it('goes by the bytes, never by what they are called', () => {
    expect(pictureOf(bytes(0xff, 0xd8, 0xff, 0xe0))).toEqual({ mime: 'image/jpeg', ext: 'jpg' })
    expect(pictureOf(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toEqual({ mime: 'image/png', ext: 'png' })
    expect(pictureOf(new TextEncoder().encode('RIFF1234WEBPVP8 '))).toEqual({ mime: 'image/webp', ext: 'webp' })
    for (const no of ['', 'RIFF1234WAVEfmt ', '<svg onload=alert(1)>', '%PDF-1.7', 'GIF89a....', 'RIFF']) expect(pictureOf(new TextEncoder().encode(no))).toBeNull()
  })
  it('lies under its own id', () => {
    expect(photoPath('photo-0001', { mime: 'image/jpeg', ext: 'jpg' })).toBe('delivery/photo-0001/photo.jpg')
  })
})
