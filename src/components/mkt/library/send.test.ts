import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// 2026-12-27 — files on their way into the Library (note 14): one question for all of them, the bytes straight to where the
// answer says, the small pictures made meanwhile beside them; each file its own answer; filed, or kept to be sent again.

const actions = vi.hoisted(() => ({ prepareMktFiles: vi.fn(), fileMktLib: vi.fn() }))
vi.mock('@/lib/marketing/library-actions', () => actions)
const bucket = vi.hoisted(() => ({ upload: vi.fn(), remove: vi.fn() }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ storage: { from: () => bucket } }) }))
const looks = vi.hoisted(() => ({ looksOf: vi.fn() }))
vi.mock('./looks', () => looks)

import { renderHook, act } from '@testing-library/react'
import { bring, takeBack } from './send'
import { letGo, onFiled, sendAgain, sendTo, stillOut, useGoing } from './sending'

const NONE = { preview: null, look: null, read: null, shape: null, cut: false }
const file = (name: string, type = 'image/png', body = 'bytes') => new File([body], name, { type })
const MB = 1024 * 1024
const large = (name: string, mb: number, type = 'video/quicktime') => Object.defineProperty(file(name, type), 'size', { value: mb * MB })
const asked = () => actions.prepareMktFiles.mock.calls.map(c => c[0].map((f: { path: string }) => f.path.split('/')[2]))
/** What R2 is sent, and what it answers. */
const puts: { url: string; type: string; body: unknown }[] = []
let status = (_: string) => 200
class Sender {
  upload: { onprogress?: (e: { lengthComputable: boolean; loaded: number; total: number }) => void } = {}
  status = 0
  onload?: () => void
  onerror?: () => void
  private to = ''
  private type = ''
  open(_: string, url: string) { this.to = url }
  setRequestHeader(k: string, v: string) { if (k === 'content-type') this.type = v }
  send(body: unknown) {
    puts.push({ url: this.to, type: this.type, body })
    this.upload.onprogress?.({ lengthComputable: true, loaded: 1, total: 2 })
    setTimeout(() => { this.status = status(this.to); this.onload?.() }, 0)
  }
}

beforeEach(() => {
  puts.length = 0
  status = () => 200
  vi.stubGlobal('XMLHttpRequest', Sender)
  looks.looksOf.mockReset().mockResolvedValue(NONE)
  actions.prepareMktFiles.mockReset().mockImplementation(async (list: { path: string; type: string }[]) => ({ ok: true, plans: list.map(f => ({ ok: true, backend: 'r2', url: `r2:${f.path}`, headers: { 'content-type': f.type } })) }))
  actions.fileMktLib.mockReset()
  bucket.upload.mockReset().mockResolvedValue({ data: {}, error: null })
  bucket.remove.mockReset().mockResolvedValue({ data: [], error: null })
})
afterEach(() => vi.unstubAllGlobals())

describe('bytes on their way', () => {
  it('one question for all of them, each straight to its place, with the pictures made of it beside it', async () => {
    const small = new Blob(['s'], { type: 'image/webp' })
    looks.looksOf.mockImplementation(async (f: File) => (f.name === 'logo.png' ? { preview: small, look: small, shape: 2.2, cut: true } : NONE))
    const heard: string[] = []
    const out = await bring([file('logo.png'), file('plan.xlsx', '')], { part: (i, n) => heard.push(`${i} ${n}`), drawn: i => heard.push(`drawn ${i}`) })
    expect(actions.prepareMktFiles.mock.calls.map(c => c[0].map((f: { path: string }) => f.path.replace(/[0-9a-f-]{36}/, 'k')))).toEqual([['library/k/logo.png', 'library/k/plan.xlsx'], ['library/k/preview~cut.webp', 'library/k/look~.webp']])
    expect(out.map(r => r.ok && [r.file.name, r.file.preview?.split('/')[2] ?? null, r.file.shape])).toEqual([['logo.png', 'preview~cut.webp', 2.2], ['plan.xlsx', null, null]])
    // All three of one file lie in one folder of the bucket.
    const at = out[0].ok ? out[0].file : null
    expect(new Set([at!.path, at!.preview!, at!.look!].map(p => p.split('/')[1])).size).toBe(1)
    expect(puts.find(p => p.url.endsWith('plan.xlsx'))?.type).toBe('application/octet-stream')
    expect(heard).toEqual(expect.arrayContaining(['0 0.5', '1 0.5', 'drawn 0']))
  })
  it('where a picture is larger than an AI needs, the one made for it lies beside the other two — the Library is not told of it', async () => {
    const small = new Blob(['s'], { type: 'image/webp' })
    looks.looksOf.mockResolvedValue({ ...NONE, preview: small, look: small, read: small, shape: 1 })
    const [x] = await bring([file('poster.png')])
    expect(asked()[1]).toEqual(['preview~.webp', 'look~.webp', 'read~.webp'])
    expect(x.ok && x.file.read).toMatch(/^library\/[0-9a-f-]{36}\/read~\.webp$/)
    // Refused by what they were for: all four are taken back.
    if (x.ok) await takeBack([x.file])
    expect(bucket.remove).toHaveBeenCalledExactlyOnceWith([x.ok && x.file.path, ...['preview', 'look', 'read'].map(n => expect.stringMatching(new RegExp(`/${n}~\\.webp$`)))])
  })
  it('a link lasts a quarter of an hour: a film’s is asked for as its turn comes, one after another, and nothing waits for it', async () => {
    const ends: (() => void)[] = []
    // A film goes on until it is let through; anything else is there at once.
    vi.stubGlobal('XMLHttpRequest', class extends Sender {
      send(body: unknown) {
        puts.push({ url: (this as unknown as { to: string }).to, type: '', body })
        const there = () => { this.status = 200; this.onload?.() }
        if ((body as File).size >= 40 * MB) ends.push(there)
        else setTimeout(there, 0)
      }
    })
    const said = bring([large('one.mov', 900), file('a.png'), large('two.mov', 700), file('b.png'), large('three.mov', 50)])
    await vi.waitFor(() => expect(ends.length).toBe(1))
    await vi.waitFor(() => expect(puts.map(p => p.url.split('/')[2])).toEqual(expect.arrayContaining(['a.png', 'b.png'])))
    // Two films wait, and no link was made for them yet.
    expect(asked().flat().filter((n: string) => n.endsWith('.mov'))).toEqual(['one.mov'])
    ends[0]()
    await vi.waitFor(() => expect(ends.length).toBe(2))
    expect(asked().flat().filter((n: string) => n.endsWith('.mov'))).toEqual(['one.mov', 'two.mov'])
    ends[1]()
    await vi.waitFor(() => expect(ends.length).toBe(3))
    ends[2]()
    expect((await said).map(x => x.ok && x.file.name)).toEqual(['one.mov', 'a.png', 'two.mov', 'b.png', 'three.mov'])
  })
  it('large photos: no more links at once than are on their way before the first runs out', async () => {
    await bring(Array.from({ length: 5 }, (_, i) => large(`${i}.tif`, 25, 'image/tiff')))
    expect(asked()).toEqual([['0.tif', '1.tif'], ['2.tif', '3.tif'], ['4.tif']])
  })
  it('a text file brings its own words', async () => {
    const [r] = await bring([file('notes.txt', 'text/plain', '  Booth 4, two sofas ')])
    expect(r.ok && r.file.text).toBe('Booth 4, two sofas')
  })
  it('one refused, one cut off: each says why, the rest are in; its small pictures failing keeps nobody out', async () => {
    actions.prepareMktFiles.mockImplementationOnce(async (list: { path: string }[]) => ({ ok: true, plans: list.map((f, i) => (i === 0 ? { ok: false, message: 'This kind of file is not taken.' } : { ok: true, backend: 'r2', url: f.path, headers: {} })) }))
      .mockResolvedValueOnce({ ok: false, reason: 'no' })
    looks.looksOf.mockResolvedValue({ ...NONE, preview: new Blob(['s']), shape: 1 })
    status = url => (url.endsWith('b.png') ? 500 : 200)
    const out = await bring([file('a.exe', ''), file('b.png'), file('c.png')])
    expect(out.map(r => (r.ok ? [r.file.name, r.file.preview] : r.reason))).toEqual(['This kind of file is not taken.', 'It could not be sent. Check the connection and try again.', ['c.png', null]])
    // What was cut off leaves no row behind.
    expect(bucket.remove).toHaveBeenCalledExactlyOnceWith([expect.stringContaining('b.png')])
  })
  it('nobody may, or the line is down: every one says so', async () => {
    actions.prepareMktFiles.mockResolvedValue({ ok: false, reason: 'You cannot add files here.' })
    expect((await bring([file('a.png'), file('b.png')])).map(r => !r.ok && r.reason)).toEqual(['You cannot add files here.', 'You cannot add files here.'])
    actions.prepareMktFiles.mockRejectedValue(new Error('offline'))
    expect((await bring([file('a.png')]))[0].ok).toBe(false)
  })
})

describe('into a folder', () => {
  it('filed together under their listed names; one that did not arrive waits, and goes again', async () => {
    const filed: string[] = []
    const off = onFiled((folder, list) => filed.push(`${folder}: ${list.map(f => f.name).join(', ')}`))
    actions.fileMktLib.mockImplementation(async (_: string, list: { name: string }[]) => ({ ok: true, files: list.map(f => ({ id: f.name, name: f.name })) }))
    const { result } = renderHook(() => useGoing())
    let down = true
    status = url => (down && url.endsWith('b.png') ? 500 : 200)
    const leave = () => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return !e.defaultPrevented }
    let going: ReturnType<typeof sendTo>
    const hears = vi.fn()
    act(() => { going = sendTo('dir', [file('a_1.png'), file('b.png')], vi.fn(), hears) })
    expect([result.current.length, leave(), stillOut(going!.ids).map(g => g.name)]).toEqual([2, false, ['a 1', 'b']])
    const came = await act(async () => going!.came)
    expect([came.map(f => f.name), filed, result.current.map(g => `${g.name} ${!!g.failed}`), leave()]).toEqual([['a 1'], ['dir: a 1'], ['b true'], true])
    // Whoever sent them hears what is in, and can say what is not.
    expect([hears.mock.calls, stillOut(going!.ids).map(g => g.name)]).toEqual([[[[{ id: 'a 1', name: 'a 1' }]]], ['b']])
    down = false
    await act(async () => { await sendAgain(result.current[0].id) })
    expect([filed, result.current]).toEqual([['dir: a 1', 'dir: b'], []])
    off()
  })
  it('refused by the folder, all of them wait with its words; let go, they are gone', async () => {
    actions.fileMktLib.mockResolvedValue({ ok: false, reason: 'That folder is not there any more.' })
    const { result } = renderHook(() => useGoing())
    await act(async () => { await sendTo('gone', [file('a.png')], vi.fn()).came })
    expect(result.current.map(g => g.failed)).toEqual(['That folder is not there any more.'])
    act(() => letGo(result.current[0].id))
    expect(result.current).toEqual([])
  })
  it('its answer lost as it is filed, it is asked for once more: the same list, so never a second one', async () => {
    const filed = vi.fn(async (_: string, list: { name: string }[]) => ({ ok: true, files: list.map(f => ({ id: f.name, name: f.name })) }))
    actions.fileMktLib.mockImplementation(filed)
    actions.fileMktLib.mockRejectedValueOnce(new Error('Failed to fetch'))
    const going = sendTo('dir', [file('a.png')], vi.fn())
    expect([(await going.came).map(f => f.name), stillOut(going.ids).length]).toEqual([['a'], 0])
    expect([actions.fileMktLib.mock.calls.length, actions.fileMktLib.mock.calls[1]]).toEqual([2, actions.fileMktLib.mock.calls[0]])
    // Refused is an answer: it is not asked twice.
    actions.fileMktLib.mockResolvedValueOnce({ ok: false, reason: 'That folder is not there any more.' })
    const other = sendTo('dir', [file('b.png')], vi.fn())
    expect([await other.came, stillOut(other.ids).map(g => g.failed), actions.fileMktLib.mock.calls.length]).toEqual([[], ['That folder is not there any more.'], 3])
  })
  it('over 2 GB is refused before it is sent', async () => {
    const big = file('film.mov', 'video/quicktime')
    Object.defineProperty(big, 'size', { value: 3 * 1024 ** 3 })
    const refuse = vi.fn()
    await sendTo('dir', [big], refuse).came
    expect([refuse.mock.calls, puts.length]).toEqual([[['film.mov is over 2 GB. Add it as a link.']], 0])
  })
  it('however many are let go together, none is left out', async () => {
    actions.fileMktLib.mockImplementation(async (_: string, list: { name: string }[]) => ({ ok: true, files: list.map(f => ({ id: f.name, name: f.name })) }))
    const refuse = vi.fn()
    const many = Array.from({ length: 640 }, (_, i) => file(`p${i}.png`))
    const going = sendTo('dir', many, refuse)
    expect(going.ids.length).toBe(640)
    expect([(await going.came).length, refuse.mock.calls.length, stillOut(going.ids).length]).toEqual([640, 0, 0])
    expect(actions.fileMktLib.mock.calls.every(c => c[1].length <= 20)).toBe(true)
  })
})
