import { describe, expect, it } from 'vitest'
import { sharedBrandHref, sharedFileHref, sharedFromRow, sharedGroups } from './share'

// 2026-10-23 — ⑥-3: a Library file's or folder's guest link, the stranger's page (mkt_lib_shared); since 2026-12-27 a
// folder shows the folders in it, and a link kept in the Library opens where it points. Marketing's side: library.test.ts.

const CODE = '0123456789abcdef0123456789abcdef'
const id = (n: number) => `30000000-0000-4000-8000-00000000000${n}`

describe('the stranger’s page', () => {
  const page = sharedFromRow({
    kind: 'folder', name: 'Christmas 2026', folder: 'Christmas 2026', download: true, expires: null,
    sub: { name: 'Carres', code: 'CAR', dot: 'rgb(206 38 84)', client: false, profile: { avatar_path: 'brand/k/logo.webp', banner_path: 'library/k/look~.webp', at: 62, vision: 'Rest first' } },
    files: [
      { id: id(1), name: 'Brief', ext: 'PDF', size: 2048, mime: 'application/pdf', at: '2026-10-24T01:00:00Z', in: '', pic: true },
      { id: 'not-an-id', name: 'x', ext: 'PDF', size: 1, mime: 'x' },
      { id: id(2), name: 'Odd', ext: '../x', size: '9', mime: 'image/png', in: 'Posters' },
      { id: id(3), name: 'Footage', ext: 'LINK', in: 'Posters', url: 'https://drive.google.com/x' },
      { id: id(4), name: 'Bad link', in: 'Posters', url: 'javascript:alert(1)' },
    ],
  })!

  it('reads what mkt_lib_shared answers — never more', () => {
    expect(page.sub).toEqual({ code: 'CAR', name: 'Carres', dot: 'rgb(206 38 84)', logo: 'brand/k/logo.webp', cover: 'library/k/look~.webp', at: 62 })
    expect(page.files.map(f => `${f.name} ${f.ext} ${f.size} ${f.pic} ${f.url}`)).toEqual(['Brief PDF 2048 true null', 'Odd FILE 9 false null', 'Footage LINK 0 false https://drive.google.com/x', 'Bad link FILE 0 false null'])
    expect([sharedFromRow(null), sharedFromRow({ kind: 'file' })]).toEqual([null, null])
    expect(sharedFromRow({ kind: 'file', sub: { code: 'HC' } })?.sub).toMatchObject({ logo: null, cover: null, at: 50 })
  })
  it('its files by the folder they stand in, its own first', () => {
    expect(sharedGroups(page.files).map(g => `${g.in}: ${g.files.map(f => f.name).join(', ')}`)).toEqual([': Brief', 'Posters: Odd, Footage, Bad link'])
  })
  it('fetches its files, their small pictures and its brand’s through the link', () => {
    expect([sharedFileHref(CODE, id(1)), sharedFileHref(CODE, id(1), 'download'), sharedFileHref(CODE, id(1), 'small'), sharedBrandHref(CODE, 'banner')])
      .toEqual([`/l/${CODE}/f/${id(1)}`, `/l/${CODE}/f/${id(1)}?download=1`, `/l/${CODE}/f/${id(1)}?small=1`, `/l/${CODE}/b/banner`])
  })
})
