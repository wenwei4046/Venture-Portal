import 'server-only'
import type { Output } from 'pdf2json'
import { FILE_TEXT_MAX, pdfText, textKind, type TextRun } from './file-text'

// The server reads a file's words (2026-12-11; since Lead View's Data Center went, 2027-01-02, for Marketing's Library alone). Never throws.

export type FileRead = { text: string; pages: number; error: '' } | { text: ''; pages: 0; error: string }

/** A file's bytes as words: a PDF page by page (a scan reads as no words), a spreadsheet sheet by sheet, Word, a note. */
export async function fileText(bytes: Uint8Array, f: { name: string; mime: string }): Promise<FileRead> {
  const kind = textKind(f)
  try {
    if (kind === 'pdf') {
      const { default: PDFParser } = await import('pdf2json')
      const data = await new Promise<Output>((resolve, reject) => {
        const parser = new PDFParser()
        parser.on('pdfParser_dataError', e => reject(new Error(('parserError' in e ? e.parserError : e)?.message ?? 'PDF parse failed')))
        parser.on('pdfParser_dataReady', resolve)
        parser.parseBuffer(Buffer.from(bytes))
      })
      const pages: TextRun[][] = data.Pages.map(pg => pg.Texts.map(t => ({ x: t.x, y: t.y, w: (t as { w?: number }).w, text: t.R.map(r => r.T).join('') })))
      const read = pdfText(pages)
      return read.scan ? { text: '', pages: 0, error: '' } : { text: read.text, pages: read.pages, error: '' }
    }
    if (kind === 'sheet') {
      const { read, utils } = await import('xlsx')
      const book = read(bytes, { type: 'array' })
      const sheets = book.SheetNames.map(name => ({ name, csv: utils.sheet_to_csv(book.Sheets[name], { blankrows: false }).trim() })).filter(s => s.csv)
      return { text: sheets.map(s => `— Sheet ${s.name} —\n${s.csv}`).join('\n\n').slice(0, FILE_TEXT_MAX), pages: sheets.length, error: '' }
    }
    if (kind === 'word') {
      const mammoth = await import('mammoth')
      const { value } = await mammoth.extractRawText({ buffer: Buffer.from(bytes) })
      return { text: value.replace(/\n{3,}/g, '\n\n').trim().slice(0, FILE_TEXT_MAX), pages: 1, error: '' }
    }
    if (kind === 'text') return { text: new TextDecoder().decode(bytes).slice(0, FILE_TEXT_MAX), pages: 1, error: '' }
    return { text: '', pages: 0, error: 'The AI can’t read this type of file.' }
  } catch (e) {
    console.warn('[lead-file-text] could not read', kind, e instanceof Error ? e.message : 'unknown')
    return { text: '', pages: 0, error: 'The file could not be read — is it damaged or locked with a password?' }
  }
}
