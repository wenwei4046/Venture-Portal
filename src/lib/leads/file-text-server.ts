import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Output } from 'pdf2json'
import type { DataFile } from './agent'
import { FILE_TEXT_MAX, pdfText, textKind, type TextRun } from './file-text'

// Lead View › Data Center: the server reads a file's words once and keeps them on the file (2026-12-11, mig
// 20261211130000) — after an upload or a replace, and when the agent meets a file not read yet. Never throws.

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

/**
 * Read one file of the Data Center and keep its words (`lead_file_text`) with the client handed in — the person's
 * session on the Data Center, or the webhook's service role. Returns what was read, kept or not; null when the file
 * has no reader or could not be fetched.
 */
export async function readAndKeep(client: SupabaseClient, f: Pick<DataFile, 'id' | 'ver' | 'path' | 'name' | 'mime' | 'kind'>): Promise<FileRead | null> {
  if (f.kind !== 'file' || !f.path || !textKind(f)) return null
  const { data } = await client.storage.from('lead-data').download(f.path)
  if (!data) return null
  const read = await fileText(new Uint8Array(await data.arrayBuffer()), f)
  const { error } = await client.rpc('lead_file_text', { p_id: f.id, p_ver: f.ver, p_content: read.text, p_pages: read.pages, p_error: read.error })
  if (error) console.warn('[lead-file-text] not kept', error.code)
  return read
}
