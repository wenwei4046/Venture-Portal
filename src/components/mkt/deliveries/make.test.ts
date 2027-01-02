import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// 2027-01-01 — the version of a photo customers see: smaller where it was large, a JPG drawn afresh, so that nothing a phone hides in a photo is in it, under the one name the
// database lets be in use (validate-marketing-delivery-review.mjs). Nobody is asked about it, no AI either: making it costs nothing.

const mocks = vi.hoisted(() => ({ upload: vi.fn(), remove: vi.fn(), drawn: vi.fn() }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ storage: { from: () => ({ upload: mocks.upload, remove: mocks.remove }) } }) }))

import { keepEdit, makeFront, makeHome, takeBack } from './make'

const size = { w: 400, h: 300 }
const asked = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(size, { w: 400, h: 300 })
  mocks.upload.mockResolvedValue({ error: null })
  mocks.remove.mockResolvedValue({ error: null })
  vi.stubGlobal('fetch', asked)
  vi.stubGlobal('createImageBitmap', vi.fn(async (b: Blob) => { if (b.type === 'image/heic') throw new Error('cannot'); return { width: size.w, height: size.h, close: () => undefined } }))
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ({ fillRect: () => undefined, drawImage: mocks.drawn }) as unknown as CanvasRenderingContext2D) as never)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, done: BlobCallback, type?: string) { done(new Blob([`${this.width}x${this.height}`], { type })) })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const photo = (type = 'image/webp') => new Blob(['bytes'], { type })
const sent = async () => Promise.all(mocks.upload.mock.calls.map(async ([path, file]) => [path.replace(/[0-9a-f-]{36}/, '<id>'), await (file as Blob).text(), (file as Blob).type]))

describe('makeHome', () => {
  it('drawn afresh, the way it was held, the whole of it; the version and its small picture go up, and nobody is asked', async () => {
    const r = await makeHome(photo(), 'sofa.webp')
    expect(vi.mocked(createImageBitmap).mock.calls[0][1]).toEqual({ imageOrientation: 'from-image' })
    expect(mocks.drawn.mock.calls.map(x => x.slice(1))).toEqual([[0, 0, 400, 300], [0, 0, 400, 300]])
    expect(await sent()).toEqual([['product/<id>/home.jpg', '400x300', 'image/jpeg'], ['product/<id>/small.jpg', '400x300', 'image/jpeg']])
    const id = mocks.upload.mock.calls[0][0].split('/')[1]
    expect(r).toEqual({ ok: true, home: { id, path: `product/${id}/home.jpg`, preview: `product/${id}/small.jpg`, name: 'sofa.webp' } })
    expect(asked).not.toHaveBeenCalled()
  })
  it('a large one is made smaller; one a browser cannot open is said', async () => {
    Object.assign(size, { w: 4000, h: 3000 })
    expect((await makeHome(photo('image/jpeg'))).ok).toBe(true)
    expect((await sent()).map(x => x[1])).toEqual(['2000x1500', '640x480'])
    expect(await makeHome(photo('image/heic'))).toEqual({ ok: false, why: 'this browser cannot open it' })
  })
  it('not taken by the bucket: in its words; without its small picture it does', async () => {
    mocks.upload.mockResolvedValueOnce({ error: { message: 'The file could not be sent. Check the connection and try again.' } })
    expect(await makeHome(photo())).toEqual({ ok: false, why: 'The file could not be sent. Check the connection and try again.' })
    mocks.upload.mockReset().mockRejectedValueOnce(new Error('down'))
    expect(await makeHome(photo())).toEqual({ ok: false, why: 'it could not be saved. Please try again' })
    mocks.upload.mockReset().mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: { message: 'no' } })
    const r = await makeHome(photo())
    expect(r.ok && 'preview' in r.home).toBe(false)
  })
  // 2027-01-02: the photo its POS shows of a product, put up in Marketing alone (mig 20270109100000).
  it('the one the POS’s catalogue shows: a JPG of its own, 1600 px at the most, its small picture beside it', async () => {
    Object.assign(size, { w: 4000, h: 3000 })
    const r = await makeFront(photo('image/png'), 'KABBIN.png')
    expect(await sent()).toEqual([['product/<id>/front.jpg', '1600x1200', 'image/jpeg'], ['product/<id>/small.jpg', '640x480', 'image/jpeg']])
    const id = mocks.upload.mock.calls[0][0].split('/')[1]
    expect(r).toEqual({ ok: true, photo: { id, path: `product/${id}/front.jpg`, preview: `product/${id}/small.jpg`, name: 'KABBIN.png', mime: 'image/jpeg' } })
    expect(await makeFront(photo('image/heic'))).toEqual({ ok: false, why: 'this browser cannot open it' })
    mocks.upload.mockResolvedValueOnce({ error: { message: 'Too large.' } })
    expect(await makeFront(photo())).toEqual({ ok: false, why: 'Too large.' })
  })
  it('one that was changed by hand is kept under a name of its own, which is never what customers see', async () => {
    const c = Object.assign(document.createElement('canvas'), { width: 300, height: 400 })
    const r = await keepEdit(c)
    expect([await sent(), r]).toEqual([[['product/<id>/edit.jpg', '300x400', 'image/jpeg']], { ok: true, path: mocks.upload.mock.calls[0][0] }])
    mocks.upload.mockResolvedValueOnce({ error: { message: 'The file could not be sent. Check the connection and try again.' } })
    expect(await keepEdit(c)).toEqual({ ok: false, why: 'The file could not be sent. Check the connection and try again.' })
  })
  it('made for nothing, both files are taken out again', async () => {
    await takeBack({ id: 'a', path: 'product/a/home.jpg', preview: 'product/a/small.jpg' })
    expect(mocks.remove).toHaveBeenCalledExactlyOnceWith(['product/a/home.jpg', 'product/a/small.jpg'])
  })
})
