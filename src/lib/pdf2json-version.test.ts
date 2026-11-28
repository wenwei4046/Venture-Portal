import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// pdf2json stays at exactly 4.1.1 (2026-11-29; 3.1.5 from 2026-10-21 until then). Bank reconciliation reads uploaded
// statements by the coordinates it reports (lib/bank-recon-pdf.ts groups a row by y within a fixed tolerance and finds
// the columns by x), as do the PDF layout tests and the worker smoke (tools/smoke-worker-pdf.mjs).
// - 3.2.x is unusable: on bank-produced PDFs it put every text run at one point (x −0.25, y the page's height less
//   0.75), and on ours it moved every y down a page.
// - 4.0 put them back. On 2026-11-29, 4.1.1 read 2,482 runs of six real PDFs (two HLB receipts, three of Carress's
//   bank statements, one of the portal's own reports) with 3.1.5's x, y, w, fonts, fills and lines to the unit.
// - 4 hands a run's words as plain UTF-8 (3 URI-encoded them; nothing decodes them now) and reads a buffer at any
//   offset (#437 — 3.x misread a small upload, a slice of Node's pool).
// - It bundles no @xmldom/xmldom (its own small XML reader since 3.1.6), so npm audit's high is gone.
// Before trusting another version, compare its runs with this one's on real statements first.
const ROOT = resolve(__dirname, '../..')
const read = (path: string) => JSON.parse(readFileSync(resolve(ROOT, path), 'utf8'))

describe('pdf2json', () => {
  it('stays at exactly 4.1.1', () => {
    expect(read('package.json').dependencies['pdf2json']).toBe('4.1.1')
    expect(read('node_modules/pdf2json/package.json').version).toBe('4.1.1')
  })
})
