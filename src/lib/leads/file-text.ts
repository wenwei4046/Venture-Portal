// A file's words (2026-12-11, for Lead View's Data Center; since that went, 2027-01-02, Marketing's Library alone — lib/marketing/library-ai.ts). The
// pure parts: how a PDF's text runs become lines a price list can be read from, and what kind of file is read how. The reader is file-text-server.ts.

/** A file's words kept at most. */
export const FILE_TEXT_MAX = 600_000

/** A PDF read to fewer words than this a page is a scan (pictures of pages): the agent reads the PDF itself instead. */
export const SCAN_CHARS_PER_PAGE = 40

export type TextKind = 'pdf' | 'sheet' | 'word' | 'text'

/** Which reader turns this file into words; null = none (a picture, an old .doc …): the agent sees it as it is. */
export function textKind(f: { name: string; mime: string }): TextKind | null {
  const n = f.name.toLowerCase()
  if (f.mime === 'application/pdf' || n.endsWith('.pdf')) return 'pdf'
  if (/\.(xlsx|xlsm|xls|ods)$/.test(n) || /spreadsheetml|ms-excel|opendocument\.spreadsheet/.test(f.mime)) return 'sheet'
  if (n.endsWith('.docx') || /wordprocessingml/.test(f.mime)) return 'word'
  if (/\.(txt|md|csv|tsv)$/.test(n) || /^text\//.test(f.mime)) return 'text'
  return null
}

export interface TextRun { x: number; y: number; w?: number; text: string }

/**
 * A page's text runs as lines, top to bottom: runs whose y are within half a unit are one line, read left to right;
 * a wide gap between two runs (a table's next column) becomes " | ", so a price list's rows stay rows.
 */
export function pageLines(runs: TextRun[]): string[] {
  const sorted = runs.filter(r => r.text.trim()).slice().sort((a, b) => a.y - b.y || a.x - b.x)
  const lines: TextRun[][] = []
  for (const r of sorted) {
    const last = lines[lines.length - 1]
    if (last && Math.abs(last[0].y - r.y) <= 0.5) last.push(r)
    else lines.push([r])
  }
  return lines.map(line => {
    line.sort((a, b) => a.x - b.x)
    let out = ''
    let end = -Infinity
    for (const r of line) {
      const t = r.text.replace(/\s+/g, ' ')
      // pdf2json's x is in page units (~0.25 of a character); its runs carry no width, so a run is guessed to end
      // about 0.5 units a character after its start.
      const gap = r.x - end
      out += out ? (gap > 2.5 ? ' | ' : gap > 0.15 || !/^[,.;:)%]/.test(t) ? ' ' : '') + t : t
      end = r.x + (r.w ?? t.length * 0.5)
    }
    return out.replace(/ {2,}/g, ' ').trim()
  }).filter(Boolean)
}

/** A PDF's pages as text, each under "— Page n —"; `scan` when it holds too few words to be more than pictures. */
export function pdfText(pages: TextRun[][]): { text: string; pages: number; scan: boolean } {
  const parts = pages.map((runs, i) => `— Page ${i + 1} —\n${pageLines(runs).join('\n')}`)
  const words = pages.reduce((n, runs) => n + runs.reduce((m, r) => m + r.text.trim().length, 0), 0)
  return { text: parts.join('\n\n').slice(0, FILE_TEXT_MAX), pages: pages.length, scan: words < SCAN_CHARS_PER_PAGE * Math.max(1, pages.length) }
}
