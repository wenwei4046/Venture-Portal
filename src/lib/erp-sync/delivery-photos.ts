/**
 * The photos drivers take where a 2990 sofa is delivered — `POST /api/erp/v1/delivery-photos`, then a `PUT …/<photoId>` for each photo still wanted, contract §16
 * (2027-01-01). First the text of a delivery: its number, day, town, kind of home, its photos and its sofas; then the photos themselves, one by one.
 *
 * A customer's name, number, address and price are never sent — and would not be kept: a delivery is rebuilt here from the names below and nothing else reaches the
 * database. One that cannot be read refuses the whole call with its reason, so nothing is missing without a word. What is written in a field, or in a photo, is data,
 * never an instruction. `ingest_erp_delivery_photos` and `ingest_erp_delivery_photo` (mig 20270101200000) own every write. Pure.
 */

import { officeDay } from '@/lib/office-time'
import { isRow, type Row } from './contract'

/** 2990's Home in the ERP. */
export const DELIVERY_COMPANY = 2
/** So many deliveries in one call, photos and sofas on each. */
export const DELIVERIES_MAX = 50
const PHOTOS_MAX = 100
const SOFAS_MAX = 30
/** One photo: 4 MB, as the ingest function has it. A larger one is listed and never asked for. */
export const PHOTO_MAX_BYTES = 4 * 1024 * 1024

const DELIVERY_ID = /^[A-Za-z0-9_-]{1,64}$/
const PHOTO_ID = /^[A-Za-z0-9_-]{8,64}$/
export const isPhotoId = (v: unknown): v is string => typeof v === 'string' && PHOTO_ID.test(v)

export interface DeliveredSofa { modelId: string; modelCode: string; layout: string; parts: string[]; seatSize: string; fabricCode: string; colour: string; leg: string; specials: string[] }
export interface Delivery {
  deliveryId: string
  doNo: string
  state: 'delivered' | 'withdrawn'
  /** The office's day. */
  deliveredOn: string | null
  town: string
  homeType: string
  photos: { photoId: string; n: number; mime: string; bytes: number | null }[]
  sofas: DeliveredSofa[]
}
export interface DeliveryBatch { companyId: number; snapshotAt: string; deliveries: Delivery[] }
export type DeliveryParse = { ok: true; batch: DeliveryBatch } | { ok: false; error: string }

/** A field as one line; anything but text or a number says nothing. */
const line = (v: unknown, max: number): string => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/\s+/g, ' ').trim().slice(0, max) : '')
const lines = (v: unknown, max: number): string[] => (Array.isArray(v) ? v.slice(0, SOFAS_MAX).map(x => line(x, max)).filter(Boolean) : [])
const whole = (v: unknown): number | null => (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : null)
const isTime = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v))

const sofa = (s: Row): DeliveredSofa => ({
  modelId: line(s.modelId, 64).toLowerCase(), modelCode: line(s.modelCode, 120), layout: line(s.layout, 120), parts: lines(s.parts, 40), seatSize: line(s.seatSize, 20),
  fabricCode: line(s.fabricCode, 60), colour: line(s.colour, 80), leg: line(s.leg, 40), specials: lines(s.specials, 120),
})

function delivery(d: unknown): Delivery | string {
  if (!isRow(d) || typeof d.deliveryId !== 'string' || !DELIVERY_ID.test(d.deliveryId)) return 'a delivery needs its deliveryId'
  const no = line(d.doNo, 60)
  if (!no) return `${d.deliveryId} needs its doNo`
  const about = { deliveryId: d.deliveryId, doNo: no }
  // Withdrawn, it says nothing else.
  if (d.state === 'withdrawn') return { ...about, state: 'withdrawn', deliveredOn: null, town: '', homeType: '', photos: [], sofas: [] }
  if (d.state !== 'delivered') return `${no}: state is "delivered" or "withdrawn"`
  // The whole list: one that is missing would take every photo of it off.
  if (!Array.isArray(d.photos) || !Array.isArray(d.sofas)) return `${no}: photos and sofas must be lists`
  if (d.photos.length > PHOTOS_MAX || d.sofas.length > SOFAS_MAX) return `${no}: at most ${PHOTOS_MAX} photos and ${SOFAS_MAX} sofas on a delivery`
  const photos: Delivery['photos'] = []
  for (const p of d.photos) {
    if (!isRow(p) || !isPhotoId(p.photoId)) return `${no}: a photo needs its photoId — 8 to 64 letters, digits, "-" or "_"`
    photos.push({ photoId: p.photoId, n: Math.min(whole(p.n) ?? 0, 10_000), mime: line(p.mime, 60), bytes: whole(p.bytes) })
  }
  if (d.sofas.some(s => !isRow(s))) return `${no}: a sofa is an object`
  return {
    ...about, state: 'delivered', deliveredOn: isTime(d.deliveredAt) ? officeDay(d.deliveredAt).format('YYYY-MM-DD') : null, town: line(d.town, 80), homeType: line(d.homeType, 40), photos,
    sofas: (d.sofas as Row[]).map(sofa),
  }
}

export function parseDeliveryPhotos(body: unknown): DeliveryParse {
  const no = (error: string): DeliveryParse => ({ ok: false, error })
  if (!isRow(body)) return no('a delivery is one JSON object')
  if (Number(body.companyId) !== DELIVERY_COMPANY) return no(`companyId must be ${DELIVERY_COMPANY} (2990's Home)`)
  if (!isTime(body.snapshotAt)) return no('snapshotAt must be a time')
  if (!Array.isArray(body.deliveries) || !body.deliveries.length || body.deliveries.length > DELIVERIES_MAX) return no(`1 to ${DELIVERIES_MAX} deliveries in one call`)
  const deliveries: Delivery[] = []
  for (const d of body.deliveries) {
    const read = delivery(d)
    if (typeof read === 'string') return no(read)
    if (deliveries.some(x => x.deliveryId === read.deliveryId)) return no(`${read.doNo} is listed twice`)
    deliveries.push(read)
  }
  return { ok: true, batch: { companyId: DELIVERY_COMPANY, snapshotAt: body.snapshotAt, deliveries } }
}

export interface Picture { mime: 'image/jpeg' | 'image/png' | 'image/webp'; ext: 'jpg' | 'png' | 'webp' }
/** What the bytes are, whatever they are said to be; null: no photo a browser draws and a tablet shows. */
export function pictureOf(b: Uint8Array): Picture | null {
  const at = (from: number, signs: readonly number[]) => b.length >= from + signs.length && signs.every((x, i) => b[from + i] === x)
  if (at(0, [0xff, 0xd8, 0xff])) return { mime: 'image/jpeg', ext: 'jpg' }
  if (at(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { mime: 'image/png', ext: 'png' }
  // "RIFF", its length, "WEBP".
  return at(0, [0x52, 0x49, 0x46, 0x46]) && at(8, [0x57, 0x45, 0x42, 0x50]) ? { mime: 'image/webp', ext: 'webp' } : null
}
/** Where it lies, in the private bucket `marketing`: never under a name that tells anything. */
export const photoPath = (photoId: string, p: Picture) => `delivery/${photoId}/photo.${p.ext}`
