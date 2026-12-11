import { describe, expect, it } from 'vitest'
import { pageLines, pdfText, textFresh, textKind, textLabel } from './file-text'
import { agentAutoFiles, autoReads, forOutlet, knowledgeText, outletsOf, switchedOff, type DataFolder } from './data-center'
import type { DataFile } from './agent'

describe('reading a file into words (2026-12-11)', () => {
  it('knows which reader a file takes', () => {
    expect(textKind({ name: 'Price.pdf', mime: '' })).toBe('pdf')
    expect(textKind({ name: 'Price list.xlsx', mime: '' })).toBe('sheet')
    expect(textKind({ name: 'catalogue.docx', mime: '' })).toBe('word')
    expect(textKind({ name: 'note.txt', mime: 'text/plain' })).toBe('text')
    expect(textKind({ name: 'sofa.jpg', mime: 'image/jpeg' })).toBeNull()
  })

  it('keeps a price list’s rows as rows, its columns apart', () => {
    const lines = pageLines([
      { x: 30, y: 5, text: 'RM 2,990' }, { x: 2, y: 5, text: 'Sofa' }, { x: 6, y: 5.2, text: 'Oslo' },
      { x: 2, y: 7, text: 'Bed' }, { x: 30, y: 7, text: 'RM 1,590' },
    ])
    expect(lines).toEqual(['Sofa Oslo | RM 2,990', 'Bed | RM 1,590'])
  })

  it('reads a PDF of pictures as a scan', () => {
    expect(pdfText([[{ x: 1, y: 1, text: 'p1' }], []]).scan).toBe(true)
    const words = Array.from({ length: 20 }, (_, i) => ({ x: 1, y: i, text: 'L-shape sofa, three seater' }))
    const r = pdfText([words])
    expect(r).toMatchObject({ pages: 1, scan: false })
    expect(r.text.startsWith('— Page 1 —\n')).toBe(true)
  })

  it('reads a replaced file again', () => {
    expect(textFresh({ ver: 2, textVer: 1 })).toBe(false)
    expect(textFresh({ ver: 2, textVer: 2 })).toBe(true)
    expect(textFresh({ ver: 1, textVer: null })).toBe(false)
  })

  it('says how a file was read', () => {
    const f = { kind: 'file' as const, name: 'a.pdf', mime: 'application/pdf', ver: 1 }
    expect(textLabel({ ...f, textVer: null }).label).toBe('Reading…')
    expect(textLabel({ ...f, textVer: 1, hasContent: true, pagesRead: 12 }).label).toBe('Read · 12 pages')
    expect(textLabel({ ...f, textVer: 1, hasContent: false })).toEqual({ label: 'Scanned PDF — the AI reads the pages as pictures', ok: true })
    expect(textLabel({ ...f, textVer: 1, checkError: 'locked' })).toEqual({ label: 'locked', ok: false })
    expect(textLabel({ kind: 'file', name: 'x.pptx', mime: '', ver: 1 }).ok).toBe(false)
  })
})

const file = (id: string, over: Partial<DataFile> = {}): DataFile => ({
  id, brandId: 'b1', category: '', kind: 'file', name: `${id}.pdf`, path: `files/${id}`, url: null, mime: 'application/pdf', sizeBytes: 10, ver: 1,
  validFrom: null, validUntil: null, status: 'active', updatedByName: '', updatedAt: '2026-12-01', usedBy: [], folderId: null, ...over,
} as DataFile)
const folder = (id: string, parentId: string | null, outletIds: string[] = []): DataFolder => ({ id, brandId: 'b1', parentId, name: id, color: null, updatedAt: '', outletIds })

describe('the AI reads every file, by outlet (2026-12-11)', () => {
  const folders = [folder('price', null, ['kl']), folder('kl-sofa', 'price'), folder('all', null)]
  const files = [
    file('a', { folderId: 'kl-sofa' }), file('b', { folderId: 'all' }), file('c', { folderId: 'kl-sofa', outletIds: ['pj'] }),
    file('shared', { brandId: null }), file('other', { brandId: 'b2' }), file('old', { validUntil: '2026-01-01' }),
  ]

  it('a file takes its own outlets, else its nearest folder’s', () => {
    expect(outletsOf(files[0], folders)).toEqual(['kl'])
    expect(outletsOf(files[1], folders)).toEqual([])
    expect(outletsOf(files[2], folders)).toEqual(['pj'])
    expect(forOutlet(['kl'], undefined)).toBe(true)
    expect(forOutlet(['kl'], 'pj')).toBe(false)
  })

  it('reads the brand’s files and Shared without picking, never another brand’s', () => {
    expect(autoReads('b1', files, folders, []).map(r => r.file.id)).toEqual(['a', 'b', 'c', 'shared', 'old'])
  })

  it('reads in a chat only the files for its outlet, the ended ones never', () => {
    expect(agentAutoFiles('b1', files, folders, [], '2026-12-11', 'kl').map(r => r.file.id)).toEqual(['a', 'b', 'shared'])
    expect(agentAutoFiles('b1', files, folders, [], '2026-12-11', 'pj').map(r => r.file.id)).toEqual(['b', 'c', 'shared'])
    expect(agentAutoFiles('b1', files, folders, [], '2026-12-11', null).map(r => r.file.id)).toEqual(['a', 'b', 'c', 'shared'])
  })

  it('Knowledge switches a file off — its own pick over its folder’s', () => {
    expect(switchedOff(files[0], [{ kind: 'folder', ref: 'price', paused: true }], folders)).toBe(true)
    expect(switchedOff(files[0], [{ kind: 'folder', ref: 'price', paused: true }, { kind: 'file', ref: 'a', paused: false }], folders)).toBe(false)
    // An old pick that is on changes nothing: everything is read.
    expect(switchedOff(files[1], [{ kind: 'folder', ref: 'price', paused: false }], folders)).toBe(false)
  })

  it('hands the agent each file’s words under its folder, with its outlets', () => {
    const out = knowledgeText([{ file: files[0], as: 'text', text: 'Sofa | RM 2,990', outlets: ['kl'] }, { file: files[1], as: 'not-read', why: 'locked', outlets: [] }], folders, [], id => (id === 'kl' ? 'KL' : id))
    expect(out).toContain('## price › kl-sofa')
    expect(out).toContain('for KL only')
    expect(out).toContain('<file id="file-a" name="a.pdf">\nSofa | RM 2,990\n</file>')
    expect(out).toContain('NOT read — locked')
  })
})
