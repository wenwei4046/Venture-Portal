import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// 2027-01-01 — the version of a photo customers see (Loo: "照片上印着的地址、地图和 GPS，做给顾客看的版本时自动盖掉 … 原图留着"): looked over, covered where something tells whose home it is, and
// looked over again before it is let go. What is painted where is cover.test.ts; the database takes nothing but this file (validate-marketing-delivery-review.mjs). Drawn
// here: a grey photo of 400 × 300 with a black strip.

const mocks = vi.hoisted(() => ({ marks: vi.fn(), upload: vi.fn(), remove: vi.fn() }))
vi.mock('@/lib/storage/stage', () => import('@/test/stage-in-place'))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ storage: { from: () => ({ upload: mocks.upload, remove: mocks.remove }) } }) }))

import { makeHome, takeBack } from './make'

const STRIP = { left: 20, top: 250, right: 380, bottom: 280 }
/** The canvas a photo is drawn on, as far as it is used: what stands on it, and what each picture of it was made from. */
let sheet: { data: Uint8ClampedArray; width: number; height: number }
const size = { w: 400, h: 300 }
const dark = () => { let n = 0; for (let i = 0; i < sheet.data.length; i += 4) if (sheet.data[i] === 0) n++; return n }
/** How much of the strip stood there each time it was looked at. */
let seen: number[]

beforeEach(() => {
  vi.clearAllMocks()
  seen = []
  size.w = 400
  size.h = 300
  mocks.upload.mockResolvedValue({ error: null })
  mocks.remove.mockResolvedValue({ error: null })
  mocks.marks.mockImplementation(async () => { seen.push(dark()); return dark() ? [STRIP] : [] })
  vi.stubGlobal('fetch', vi.fn(async (url: string) => Response.json(await mocks.marks(new URL(url, 'http://localhost')))))
  vi.stubGlobal('createImageBitmap', vi.fn(async (b: Blob) => { if (b.type === 'image/heic') throw new Error('cannot'); return { width: size.w, height: size.h, close: () => undefined } }))
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    const [w, h] = [this.width, this.height]
    return {
      fillRect: () => undefined,
      // The photo, with its strip; the small one is drawn from the large.
      drawImage: (from: unknown) => {
        if (from instanceof HTMLCanvasElement) return
        sheet = { data: new Uint8ClampedArray(w * h * 4).fill(200), width: w, height: h }
        for (let y = STRIP.top; y < STRIP.bottom; y++) for (let x = STRIP.left; x < STRIP.right; x++) sheet.data.fill(0, (y * w + x) * 4, (y * w + x) * 4 + 3)
      },
      getImageData: () => ({ ...sheet, data: new Uint8ClampedArray(sheet.data) }),
      putImageData: (to: typeof sheet) => { sheet = to },
    } as unknown as CanvasRenderingContext2D
  } as never)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, done: BlobCallback, type?: string) { done(new Blob([`${this.width}x${this.height}`], { type })) })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const photo = (type = 'image/webp') => new Blob(['bytes'], { type })
const sent = async () => Promise.all(mocks.upload.mock.calls.map(async ([path, file]) => [path.replace(/[0-9a-f-]{36}/, '<id>'), await (file as Blob).text(), (file as Blob).type]))

describe('makeHome', () => {
  it('a printed strip is covered, and looked for again on what would go out; then the version and its small picture go up', async () => {
    const r = await makeHome(photo(), 'sofa.webp')
    expect(seen).toEqual([360 * 30, 0])
    expect(await sent()).toEqual([['product/<id>/home.jpg', '400x300', 'image/jpeg'], ['product/<id>/small.jpg', '400x300', 'image/jpeg']])
    const id = mocks.upload.mock.calls[0][0].split('/')[1]
    expect(r).toEqual({ ok: true, home: { id, path: `product/${id}/home.jpg`, preview: `product/${id}/small.jpg`, name: 'sofa.webp' } })
    // Shown to the AI as it would go out, with its size — by a GET, which no press waits behind.
    const url = mocks.marks.mock.calls[0][0] as URL
    expect([url.pathname, JSON.parse(url.searchParams.get('photo')!).type, url.searchParams.get('w'), url.searchParams.get('h')]).toEqual(['/marketing/product/prints', 'image/jpeg', '400', '300'])
  })
  it('nothing found is asked twice', async () => {
    mocks.marks.mockResolvedValue([])
    expect((await makeHome(photo())).ok).toBe(true)
    expect(mocks.marks).toHaveBeenCalledTimes(2)
  })
  it('found at the second look alone, it is covered all the same', async () => {
    mocks.marks.mockResolvedValueOnce([]).mockResolvedValueOnce([STRIP]).mockResolvedValue([])
    expect((await makeHome(photo())).ok).toBe(true)
    expect([mocks.marks.mock.calls.length, dark()]).toEqual([3, 0])
  })
  it('still there at the last look, or too much of it: nothing goes up, and why is said', async () => {
    mocks.marks.mockResolvedValue([STRIP])
    expect(await makeHome(photo())).toEqual({ ok: false, why: 'an address or a map on it could not be covered' })
    expect(mocks.marks).toHaveBeenCalledTimes(4)
    mocks.marks.mockClear().mockResolvedValue([{ left: 0, top: 0, right: 400, bottom: 120 }])
    expect(await makeHome(photo())).toEqual({ ok: false, why: 'an address or a map on it could not be covered' })
    expect([mocks.marks.mock.calls.length, mocks.upload.mock.calls.length]).toEqual([1, 0])
  })
  it('nobody could look: asked once more, then it is not made', async () => {
    mocks.marks.mockReset().mockResolvedValueOnce(null).mockResolvedValue([])
    expect((await makeHome(photo())).ok).toBe(true)
    expect(mocks.marks).toHaveBeenCalledTimes(3)
    mocks.upload.mockClear()
    mocks.marks.mockReset().mockRejectedValue(new Error('down'))
    expect(await makeHome(photo())).toEqual({ ok: false, why: 'nobody could check it for an address. Please try again' })
    expect([mocks.marks.mock.calls.length, mocks.upload.mock.calls.length]).toEqual([2, 0])
    // Signed out meanwhile, the sign-in page answers: that is no look.
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html></html>', { headers: { 'content-type': 'text/html' } })))
    expect(await makeHome(photo())).toEqual({ ok: false, why: 'nobody could check it for an address. Please try again' })
  })
  it('a large one is made smaller; one a browser cannot open is said', async () => {
    Object.assign(size, { w: 4000, h: 3000 })
    mocks.marks.mockResolvedValue([])
    expect((await makeHome(photo('image/jpeg'))).ok).toBe(true)
    expect((await sent()).map(x => x[1])).toEqual(['2000x1500', '640x480'])
    expect(await makeHome(photo('image/heic'))).toEqual({ ok: false, why: 'this browser cannot open it' })
  })
  it('not taken by the bucket: in its words; without its small picture it does', async () => {
    mocks.upload.mockResolvedValueOnce({ error: { message: 'The file could not be sent. Check the connection and try again.' } })
    expect(await makeHome(photo())).toEqual({ ok: false, why: 'The file could not be sent. Check the connection and try again.' })
    mocks.upload.mockReset().mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: { message: 'no' } })
    const r = await makeHome(photo())
    expect(r.ok && 'preview' in r.home).toBe(false)
  })
  it('made for nothing, both files are taken out again', async () => {
    await takeBack({ id: 'a', path: 'product/a/home.jpg', preview: 'product/a/small.jpg' })
    expect(mocks.remove).toHaveBeenCalledExactlyOnceWith(['product/a/home.jpg', 'product/a/small.jpg'])
  })
})
