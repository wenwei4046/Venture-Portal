// Reading an uploaded statement PDF into the text runs lib/bank-recon-pdf.ts parses (2026-11-29, pdf2json 4.1.1 —
// TODOS.md's "Owed — pdf2json 3.2", settled). Moved out of Reconciliation's upload action so it can be tested.
//
// pdf2json 4 hands a run's words as plain UTF-8: 3.x URI-encoded them, and the action decoded them with
// decodeURIComponent — on 4's words that throws on a lone "%" ("100%") and mangles a "%20". Its x / y are 3.1.5's to
// the unit (checked run for run on bank-produced and on our own PDFs), so the template's tolerances stand.
// 4.1.1 also reads a PDF handed in as a view at a non-zero offset of a larger buffer — a small file's bytes in Node's
// pool — which 3.x misread as "Invalid XRef stream header" (pdf2json #437).
import type { Output } from 'pdf2json'
import type { PdfPageItems } from './bank-recon-pdf'

/** The PDF's text runs page by page — each run's x / y in pdf2json's page units and its first run's words. */
export async function readPdfPages(bytes: Uint8Array): Promise<PdfPageItems[] | { error: string }> {
  const { default: PDFParser } = await import('pdf2json')
  const data = await new Promise<Output>((resolve, reject) => {
    const parser = new PDFParser()
    parser.on('pdfParser_dataError', (e) => reject(new Error(('parserError' in e ? e.parserError : e)?.message ?? 'PDF parse failed')))
    parser.on('pdfParser_dataReady', resolve)
    parser.parseBuffer(bytes)
  }).catch((e: Error) => e)
  if (data instanceof Error) return { error: `Could not read the PDF: ${data.message}` }
  return data.Pages.map((pg) => ({ items: pg.Texts.map((t) => ({ x: t.x, y: t.y, text: t.R[0]?.T ?? '' })) }))
}
