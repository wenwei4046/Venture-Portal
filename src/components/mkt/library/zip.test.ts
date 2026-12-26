import { afterEach, describe, expect, it, vi } from 'vitest'
import JSZip from 'jszip'
import { fileFromRow } from '@/lib/marketing/library'

// 2026-10-25 — gap 79: a folder's Download as ZIP, made in the browser — each file fetched afresh from its own link, put
// in by its listed name, the ZIP saved as <name>.zip. Since 2026-12-27 a folder in it is a folder of the ZIP, and a link
// kept in the Library, which has no bytes, is not in it.

vi.mock('@/lib/storage/browser', () => ({ fileRoute: (b: string, p: string, as?: string) => `/files/${b}/${p}${as ? `?as=${as}` : ''}` }))

import { saveFile, saveZip } from './zip'

const at = (n: number) => `library/00000000-0000-4000-8000-00000000000${n}`
const file = (id: string, name: string, path: string | null, more: object = {}) => ({ ...fileFromRow({ id, name, path, folder: 'f1', kind: path ? 'photo' : 'link', at: '2026-12-01T01:00:00Z' })!, ...more })
const FILES = [file('a', 'Logo pack', `${at(1)}/logo.zip`), file('b', 'KJ showroom', `${at(2)}/kj.jpg`, { in: ['Posters'] }), file('c', 'Footage', null)]
const saved: string[] = []
const click = () => vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { saved.push(`${this.download} ${this.getAttribute('href')}`) })

afterEach(() => {
  saved.length = 0
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('a folder’s ZIP, made in the browser', () => {
  it('fetches each file afresh, puts it in by its name and its folder, and saves <name>.zip', async () => {
    const asked: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      asked.push(`${url} ${init?.cache}`)
      return new Response(`bytes of ${url}`)
    }))
    let made: Blob | null = null
    vi.spyOn(URL, 'createObjectURL').mockImplementation(b => { made = b as Blob; return 'blob:the-zip' })
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    click()
    const steps: string[] = []
    await saveZip(FILES, 'Christmas 2026', (done, all) => steps.push(`${done}/${all}`))
    expect(asked).toEqual([`/files/marketing/${at(1)}/logo.zip no-store`, `/files/marketing/${at(2)}/kj.jpg no-store`])
    expect([steps, saved]).toEqual([['1/2', '2/2'], ['Christmas 2026.zip blob:the-zip']])
    expect(document.querySelector('a[download]')).toBeNull()
    const z = await JSZip.loadAsync(await (made as unknown as Blob).arrayBuffer())
    expect(Object.keys(z.files).filter(n => !n.endsWith('/'))).toEqual(['Logo pack.zip', 'Posters/KJ showroom.jpg'])
    expect(await z.file('Posters/KJ showroom.jpg')!.async('string')).toBe(`bytes of /files/marketing/${at(2)}/kj.jpg`)
  })

  it('stops at a file it cannot fetch — nothing saved', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response('', { status: url.endsWith('kj.jpg') ? 404 : 200 })))
    click()
    await expect(saveZip(FILES, 'Christmas 2026', () => {})).rejects.toThrow('KJ showroom: HTTP 404')
    expect(saved).toEqual([])
  })

  it('one file alone goes under its name, its ending said once; a link has nothing to save', () => {
    click()
    saveFile(FILES[1])
    saveFile({ ...FILES[1], name: 'kj.JPG' })
    saveFile(FILES[2])
    expect(saved).toEqual([`KJ showroom.jpg /files/marketing/${at(2)}/kj.jpg?as=KJ showroom.jpg`, `kj.JPG /files/marketing/${at(2)}/kj.jpg?as=kj.JPG`])
  })
})
