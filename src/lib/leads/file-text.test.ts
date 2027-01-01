import { describe, expect, it } from 'vitest'
import { pageLines, pdfText, textKind } from './file-text'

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
})
