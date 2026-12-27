import { describe, expect, it } from 'vitest'
import { sampleId, sampleLibList, sampleLibTree } from '@/test/mkt-sample-library'
import {
  askKey, askOf, BIN_DAYS, binLeft, CO_COLOURS, coAt, coFromRow, coHistory, colourName, dirLines, dirTone, drawnWhole, extOf, factsOf, fileFromRow, files, findDirs, freshName,
  isText, kindName, kindOfUpload, leftBehind, libAt, libDay, libHref, libIx, libraryPath, linkHost, linkOf, listedName, missingName, NO_PAGE, NO_TREE, notArrived, pageFromRow,
  paperLook, placeOfUse, readingOf, readSize, readSource, shareAddress, shareEnds, shareOf, signOfUse, sizeLabel, smallPaths, taskFilesFromRow, treeFromRow, unmade, usualFor,
  zipNames, type LibFile, type LibTree,
} from './library'

// 2026-12-27 — the Library of Marketing View v2 (note 14; mig 20261227090000): first the company, then its folders, one in
// another, then the files, and what an AI reads in each. The tree and the lists are the handoff's own sample, answered as
// mkt_lib_tree() and mkt_lib_list() answer; what the database does is tests/member-sql/validate-marketing-library-folders.mjs.

const tree = treeFromRow(sampleLibTree())
const ix = libIx(tree)
const co = (code: string) => tree.subs.find(s => s.code === code)!
const dir = (key: string) => ix.dir(sampleId(key))!
const list = (ask: Parameters<typeof sampleLibList>[0]) => pageFromRow(sampleLibList(ask))
const file = (over: Partial<LibFile>): LibFile => ({
  id: 'x', kind: 'photo', preview: null, path: 'library/k/a.jpg', at: '2026-12-01T01:00:00Z', shape: null, folder: 'd', name: 'A', url: null, look: null, size: 1, mime: '', by: '', known: false, asked: false, gone: null, uses: [], ...over,
})

describe('what the database answers', () => {
  it('reads the companies, their folders and what stands on them', () => {
    expect(tree.subs.map(s => s.code)).toEqual(['2990', 'CAR', 'DC', 'HK', 'HC', 'CONTS', 'LUME'])
    expect([co('CAR').vision.length > 0, co('CAR').cover?.at, co('CAR').book?.name, co('LUME').client, co('LUME').empty]).toEqual([true, 62, 'Brand guide', true, true])
    expect(tree.tasks.every(t => t.sub && t.title)).toBe(true)
  })
  it('takes nothing it was not sent: a path outside the Library, a wrong code, a row that is none', () => {
    const f = fileFromRow({ id: 'a', kind: 'photo', name: 'A', path: 'brand/x/logo.png', preview: '../x', look: `library/${'0'.repeat(8)}-0000-4000-8000-000000000000/look~.webp`, uses: [{ id: 't', track: 'T', title: 'Post', open: true }, 'junk'] })!
    expect([f.path, f.preview, f.look, f.uses.length, f.known, f.reads]).toEqual([null, null, 'library/00000000-0000-4000-8000-000000000000/look~.webp', 1, false, undefined])
    expect([fileFromRow('x'), fileFromRow({}), coFromRow({ id: 'a' }), treeFromRow(null), pageFromRow(null)]).toEqual([null, null, null, NO_TREE, NO_PAGE])
    const shares = treeFromRow({ shares: [{ kind: 'file', id: 'a', code: '0'.repeat(32), download: false, expiry: '24h', expires: '2026-12-28T02:22:00Z' }, { kind: 'folder', id: 'b', code: 'nope' }, { kind: 'folder', id: 'c', code: '1'.repeat(32), expiry: 'forever' }] })
    expect(shares.shares.map(s => `${s.kind} ${s.id} ${s.download} ${s.expiry}`)).toEqual(['file a false 24h', 'folder c true 7d'])
    expect([shareOf(shares, 'file', 'a')?.code, shareOf(shares, 'folder', 'a')]).toEqual(['0'.repeat(32), null])
  })
  it('a task’s files: the Library’s own, or a link', () => {
    const path = `library/${sampleId('f001')}/brief.pdf`
    // Loo, 28 Dec 2026 (B11): "Library 的 file 里 WEN WEI for JOEY 是全大写."
    expect([fileFromRow({ id: 'f', by: 'WEN WEI for JOEY' })?.by, taskFilesFromRow([{ id: 'a', name: 'Brief', path, folder: 'Brand', by: 'NI KER' }])[0].by]).toEqual(['Wen Wei for Joey', 'Ni Ker'])
    expect(taskFilesFromRow([{ id: 'a', name: 'Brief', path, folder: 'Brand', by: 'Mei' }, { id: 'b', name: 'Drive', url: 'https://drive.google.com/x' }, { id: 'c', name: 'Elsewhere', path: 'brand/x/logo.png' }, 'junk']).map(f => `${f.name} ${f.path ?? f.url}`))
      .toEqual([`Brief ${path}`, 'Drive https://drive.google.com/x'])
  })
})

describe('folders, one in another', () => {
  it('counts what is in a folder however deep it lies, and wears the colour of the one at the top', () => {
    const deep = tree.folders.find(d => d.parent)!
    const top = ix.dir(deep.parent)!
    expect(ix.count(top.id)).toBe(top.n + ix.inside(top.id).reduce((n, d) => n + ix.count(d.id), 0))
    expect(ix.hue(deep)).toBe(top.color)
    expect(ix.way(deep.id).map(d => d.id)).toEqual([top.id, deep.id])
    expect(ix.count(co('2990').id)).toBe(tree.folders.filter(d => d.sub === co('2990').id).reduce((n, d) => n + d.n, 0))
  })
  it('lists them as they stand, but the one that is moved and what is in it', () => {
    const deep = tree.folders.find(d => d.parent && d.sub === co('2990').id)!
    const lines = dirLines(ix, co('2990').id)
    expect(lines.find(l => l.d.id === deep.id)?.deep).toBe(1)
    const left = dirLines(ix, co('2990').id, [deep.parent!]).map(l => l.d.id)
    expect([left.includes(deep.parent!), left.includes(deep.id)]).toEqual([false, false])
  })
  it('three pictures draw a folder — pictures alone where there are any; a logo stands among its papers', () => {
    expect(ix.faces(dir('n2990.photo').id).map(f => f.kind)).toEqual(['photo', 'photo', 'photo'])
    const brand = ix.faces(dir('n2990.brand').id)
    expect(brand.map(f => f.kind).sort()).toEqual(['paper', 'photo', 'zip'])
    // From the folders in it too, one of each before a second.
    const holds = tree.folders.find(d => !d.n && ix.inside(d.id).length > 0 && ix.count(d.id) > 0)
    if (holds) expect(ix.faces(holds.id).length).toBeGreaterThan(0)
  })
  it('names a new one, and offers the usual ones a company has not', () => {
    const own = { ...tree, folders: [...tree.folders, { ...dir('n2990.photo'), id: 'n1', name: 'New folder', parent: null, sub: co('LUME').id }] } as LibTree
    expect([freshName(ix, co('LUME').id), freshName(libIx(own), co('LUME').id)]).toEqual(['New folder', 'New folder 2'])
    expect(usualFor(ix, co('LUME').id).length).toBe(tree.usual.length)
    expect(usualFor(ix, co('2990').id)).toEqual([])
    expect([unmade(ix, co('LUME').id), unmade(ix, co('2990').id)]).toEqual([true, false])
    // The one its tasks fill by themselves is no folder made.
    expect(unmade(libIx({ ...own, folders: own.folders.filter(d => d.id === 'n1').map(d => ({ ...d, tasks: true })) }), co('LUME').id)).toBe(true)
  })
  it('a folder that stands in itself, which the database refuses, ends all the same', () => {
    const loop = libIx({ ...tree, folders: [{ ...dir('n2990.photo'), id: 'a', parent: 'b' }, { ...dir('n2990.photo'), id: 'b', parent: 'a' }] })
    expect(loop.way('a').length).toBe(2)
  })
})

describe('where the page is, and what it asks for', () => {
  it('an address leads to a place and back; what is not there any more is the companies', () => {
    const at = libAt(ix, { folder: dir('n2990.photo').id })
    expect([at, coAt(ix, at)?.code, libHref(ix, at)]).toEqual([{ t: 'dir', id: dir('n2990.photo').id }, '2990', `/marketing/library?folder=${dir('n2990.photo').id}`])
    expect(libHref(ix, libAt(ix, { co: 'car' }), { q: ' sofa ', file: 'f1' })).toBe('/marketing/library?co=CAR&q=sofa&file=f1')
    expect(libHref(ix, libAt(ix, { co: 'CAR', bin: '1' }))).toBe('/marketing/library?co=CAR&bin=1')
    expect([libAt(ix, { folder: 'gone' }), libAt(ix, { co: 'NONE' }), libHref(ix, { t: 'home' })]).toEqual([{ t: 'home' }, { t: 'home' }, '/marketing/library'])
  })
  it('a folder’s own files; without any the newest in it; a search over the whole company', () => {
    const photos = { t: 'dir', id: dir('n2990.photo').id } as const
    expect(askOf(ix, photos)).toEqual({ in: 'folder', folder: photos.id, sort: 'day', down: true })
    expect(askOf(ix, { t: 'co', id: co('CAR').id })).toMatchObject({ in: 'recent', sub: co('CAR').id })
    expect(askOf(ix, photos, { q: ' Brand  ', kinds: ['photo'] })).toMatchObject({ in: 'find', q: 'Brand', sub: co('2990').id, kinds: ['photo'] })
    expect(askOf(ix, { t: 'bin', co: null })).toEqual({ in: 'bin' })
    const holds = { ...tree, folders: tree.folders.map(d => (d.id === tree.folders.find(x => x.parent)!.parent ? { ...d, n: 0 } : d)) }
    const top = holds.folders.find(d => d.parent)!.parent!
    expect(askOf(libIx(holds), { t: 'dir', id: top })).toMatchObject({ in: 'recent', folder: top })
    expect(askKey({ in: 'find', q: 'SOFA' })).toBe(askKey({ in: 'find', q: 'sofa' }))
    expect(askKey({ in: 'folder', folder: 'a', sort: 'day', down: true })).not.toBe(askKey({ in: 'folder', folder: 'a', sort: 'day', down: false }))
  })
  it('a search names companies and folders: every word somewhere on the way, one of them in its own name', () => {
    expect(findDirs(ix, 'carres').cos.map(c => c.code)).toEqual(['CAR'])
    expect(findDirs(ix, 'brand').dirs.length).toBe(tree.folders.filter(d => /brand/i.test(d.name)).length)
    expect(findDirs(ix, 'carres brand').dirs.map(d => d.sub)).toEqual([co('CAR').id])
    expect(findDirs(ix, 'carres').dirs).toEqual([])
    expect(findDirs(ix, 'brand', co('CAR').id)).toEqual({ cos: [], dirs: [dir('carres.brand')] })
    expect(findDirs(ix, '  ')).toEqual({ cos: [], dirs: [] })
  })
  it('a file is found by a word that stands on it', () => {
    expect(list({ in: 'find', q: 'Buy 1 Free 1' }).files.length).toBeGreaterThan(0)
    expect(list({ in: 'find', q: 'latex', sub: co('CAR').id })).toMatchObject({ total: 1, others: 1 })
  })
})

describe('what an AI reads', () => {
  it('by its kind: the part without which it knows a name alone is asked for', () => {
    expect(readingOf({ kind: 'photo', reads: { shows: 'A sofa' } })).toMatchObject({ full: true, says: 'AI can read this', ring: 100 })
    expect(readingOf({ kind: 'photo', reads: { words: 'RM2990' } })).toMatchObject({ full: false, says: 'AI sees only the name' })
    expect(readingOf({ kind: 'video', reads: { shows: 'A woman' } })).toMatchObject({ full: false, says: 'AI sees only the cover', ring: 50 })
    expect(readingOf({ kind: 'link' }).says).toBe('AI sees only the link')
    expect((['photo', 'video', 'link', 'zip', 'paper'] as const).map(missingName)).toEqual(['Picture', 'Script', 'Inside', 'Inside', 'Words'])
    expect(readingOf({ kind: 'video' }).parts.filter(p => p.must).map(p => p.name)).toEqual(['Script'])
  })
  it('is read by itself where there is something to read: a picture, a PDF, an office file’s own words', () => {
    const look = 'library/k/look~.webp'
    expect(readSource(file({ look }))).toEqual({ path: look, as: 'picture' })
    expect(readSource(file({ kind: 'video', look }))).toEqual({ path: look, as: 'picture' })
    expect(readSource(file({}))).toBeNull()
    expect(['a.pdf', 'a.docx', 'a.xlsx', 'a.txt', 'a.pptx', 'a.ai'].map(n => readSource(file({ kind: 'paper', path: `library/k/${n}` }))?.as ?? null)).toEqual(['pdf', 'words', 'words', 'words', null, null])
    expect(readSource(file({ kind: 'paper', path: 'library/k/a.pdf', size: 21 * 1024 * 1024 }))).toBeNull()
    expect([readSource(file({ kind: 'zip', path: 'library/k/a.zip' })), readSource(file({ kind: 'link', path: null, url: 'https://x.co' }))]).toEqual([null, null])
    expect([isText({ name: 'a.md', type: '' }), isText({ name: 'a.docx', type: '' })]).toEqual([true, false])
  })
  it('a picture is shown to an AI as large as it needs, no larger — it is paid for by its size', () => {
    const tokens = ([w, h]: readonly [number, number]) => Math.ceil(w / 28) * Math.ceil(h / 28)
    const seen = [[6000, 4000], [1600, 1600], [1280, 1600], [900, 1600], [1080, 1920], [12000, 900], [1075, 1520]] as const
    for (const [w, h] of seen) {
      const to = readSize(w, h)
      expect([tokens(to) <= 1568, Math.max(...to) <= 1568, Math.abs(to[0] / to[1] / (w / h) - 1) < 0.02], `${w} × ${h} → ${to}`).toEqual([true, true, true])
    }
    // Not far under it either: the words on a poster are read.
    expect(seen.slice(0, 5).every(([w, h]) => tokens(readSize(w, h)) > 1480)).toBe(true)
    expect([readSize(800, 600), readSize(200, 4000)[0] > 0]).toEqual([[800, 600], true])
  })
})

describe('how a file is drawn and called', () => {
  it('its kind, from its type or its ending', () => {
    expect([['a.HEIC', ''], ['a', 'image/png'], ['a.mov', ''], ['a.zip', ''], ['a.pdf', 'application/pdf'], ['a', '']].map(([name, type]) => kindOfUpload({ name, type }))).toEqual(['photo', 'photo', 'video', 'zip', 'paper', 'paper'])
    expect([kindName(file({})), kindName(file({ kind: 'paper', path: 'library/k/a.pdf' })), kindName(file({ kind: 'link', path: null }))]).toEqual(['Photo', 'PDF', 'Link'])
    expect(['a.xlsx', 'a.key', 'a.pdf', null].map(paperLook)).toEqual(['grid', 'slide', 'page', 'page'])
    expect([extOf('a.tar.gz'), extOf('none'), extOf(null)]).toEqual(['GZ', 'FILE', 'FILE'])
  })
  it('a logo, or a very long picture, is drawn whole', () => {
    expect([{ preview: 'library/k/preview~cut.webp', shape: 1 }, { preview: 'library/k/preview~.webp', shape: 1 }, { preview: 'x', shape: 3 }, { preview: 'x', shape: 0.3 }].map(f => drawnWhole({ kind: 'photo', ...f }))).toEqual([true, false, true, true])
    expect(drawnWhole({ kind: 'video', preview: 'x', shape: 3 })).toBe(false)
  })
  it('says who, when and what — the year where it is not this one', () => {
    expect(factsOf(file({ by: 'Aina', at: '2026-11-26T01:00:00Z', path: 'library/k/a.webp' }), '2026-12-24')).toBe('Aina, 26 Nov · WEBP')
    expect(factsOf(file({ kind: 'link', path: null, url: 'https://drive.google.com/x', at: '2025-11-26T01:00:00Z' }), '2026-12-24')).toBe('26 Nov 2025 · Google Drive')
    // The office's day, not the server's.
    expect(libDay('2026-11-26T17:00:00Z')).toBe('27 Nov')
    expect([sizeLabel(12), sizeLabel(2048), sizeLabel(4.5 * 1024 * 1024), sizeLabel(2 * 1024 ** 3), files(1), files(3)]).toEqual(['12 B', '2 KB', '4.5 MB', '2.0 GB', '1 file', '3 files'])
  })
  it('what was deleted has its days counted down', () => {
    const now = Date.parse('2026-12-24T00:00:00Z')
    expect([binLeft('2026-12-24T00:00:00Z', now), binLeft('2026-12-14T00:00:00Z', now), binLeft('2026-01-01T00:00:00Z', now), binLeft(null, now)]).toEqual([BIN_DAYS, 50, 0, BIN_DAYS])
  })
  it('a link as it was pasted', () => {
    expect([linkOf('drive.google.com/x'), linkOf(' https://a.co '), linkOf('javascript:alert(1)'), linkOf('hello'), linkOf('two words.com'), linkOf('')]).toEqual(['https://drive.google.com/x', 'https://a.co', null, null, null, null])
    expect(['https://docs.google.com/a', 'https://www.dropbox.com/s', 'https://canva.com/d', 'nonsense', null].map(linkHost)).toEqual(['Google Drive', 'Dropbox', 'canva.com', 'Link', 'Link'])
  })
  it('says what did not arrive, and what it is not on', () => {
    expect([notArrived(['Lobby']), notArrived(['a', 'b', 'c'])]).toEqual(['Lobby did not arrive', '3 files did not arrive'])
    expect([leftBehind(['Lobby'], 'task'), leftBehind(['a', 'b'], 'campaign')]).toEqual(['Lobby is not on the task, it has not arrived yet', '2 files are not on the campaign, they have not arrived yet'])
  })
  it('its place in the bucket, the small pictures beside it', () => {
    expect(libraryPath('Poster, KL (final).JPG', 'u1')).toBe('library/u1/Poster-KL-final.jpg')
    expect(smallPaths('library/u1/a.jpg')).toEqual({ preview: 'library/u1/preview~.webp', look: 'library/u1/look~.webp', read: 'library/u1/read~.webp' })
    expect(drawnWhole({ kind: 'photo', preview: smallPaths('library/u1/a.png', true).preview, shape: 1 })).toBe(true)
    expect([listedName('Poster_KL final.jpg'), listedName('.jpg')]).toEqual(['Poster KL final', 'File'])
  })
  it('several in one ZIP: in their folders, no two of one name', () => {
    expect(zipNames([{ name: 'Logo', path: 'library/a/x.png' }, { name: 'logo', path: 'library/b/y.PNG' }, { name: 'A/B', path: 'library/c/z.pdf', in: ['2026: plan'] }])).toEqual(['Logo.png', 'logo (2).png', '2026 plan/A B.pdf'])
  })
})

describe('a company', () => {
  it('wears one of ten colours, and a folder its own', () => {
    expect(new Set(CO_COLOURS.map(c => c.v)).size).toBe(10)
    expect([colourName('rgb(44 104 196)'), colourName('oklch(0.70 0.12 235)')]).toEqual(['Blue', ''])
    expect(dirTone('oklch(0.62 0.13 340)')).toEqual({ '--c': 'oklch(.62 .13 340)', '--t': 'oklch(.93 .035 340)' })
  })
  it('its history says who changed what, the newest first', () => {
    const row = (id: number, was: object, now: object, more: object = {}) => ({ id, op: 'UPDATE', occurred_at: '2026-12-20T02:10:00Z', actor_name: 'Mei', old_row: was, new_row: now, ...more })
    expect(coHistory([
      row(1, { name: 'Lumen', dot: 'rgb(44 104 196)', profile: {} }, { name: 'Lumen Café', dot: 'rgb(206 38 84)', profile: { vision: 'Rest first', cover: 'f1' } }),
      row(2, { profile: { book: 'a', avatar_path: 'x' } }, { profile: { book: 'b' } }, { actor_name: '', actor_id: 'u' }),
      row(3, { profile: { at: 50 } }, { profile: { at: 62 } }),
      { id: 4, op: 'INSERT', occurred_at: '2026-12-21T02:10:00Z', new_row: {} },
      row(5, { offered: true, profile: {} }, { offered: false, profile: {} }), row(6, { offered: false }, { offered: true }), row(7, { name: 'A' }, { name: 'A', offered: true }),
    ])).toEqual([
      { id: 6, at: '20 Dec, 10:10', who: 'Mei', lines: ['Offered for new work'] }, { id: 5, at: '20 Dec, 10:10', who: 'Mei', lines: ['Not offered for new work'] },
      { id: 4, at: '21 Dec, 10:10', who: 'System', lines: ['Added'] },
      { id: 2, at: '20 Dec, 10:10', who: 'Removed account', lines: ['Logo taken off', 'Brand book changed'] },
      { id: 1, at: '20 Dec, 10:10', who: 'Mei', lines: ['Name: “Lumen” → “Lumen Café”', 'Colour: Blue → Red', 'Background added', 'Vision: – → “Rest first”'] },
    ])
  })
  it('a guest’s link says its address and its end, the office’s time', () => {
    expect(shareAddress('https://erp.houzsventure.com/', 'abc')).toBe('https://erp.houzsventure.com/l/abc')
    expect([shareEnds('2026-10-25T02:22:00Z'), shareEnds(null)]).toEqual(['Expires Sun 25 Oct, 10:22', 'Never expires'])
  })
})

describe('what uses a file', () => {
  it('leads to its page: a task, a campaign, minutes, or a product by its own id', () => {
    const uses = [{ id: 't1', track: 'TSK-CAR-2612-009' }, { id: 'd1', track: 'MKT-CAR-2612-003-D03' }, { id: 'c1', track: 'CMP-CAR-2612-001' }, { id: 'm1', track: 'MIN-2612-005' }, { id: 'k1', track: 'Product CAR' }]
    expect(uses.map(placeOfUse)).toEqual([
      '/marketing/projects/TSK-CAR-2612-009', '/marketing/projects/MKT-CAR-2612-003-D03', '/marketing/campaigns/CMP-CAR-2612-001', '/marketing/meeting-minutes/MIN-2612-005', '/marketing/product?brand=CAR&model=k1',
    ])
    expect(uses.map(u => [signOfUse(u).used, signOfUse(u).icon])).toEqual([['Used in a task', 'task'], ['Used in a task', 'task'], ['Used in a campaign', 'ads'], ['Used in minutes', 'note'], ['Used in a product', 'sofa']])
  })
})
