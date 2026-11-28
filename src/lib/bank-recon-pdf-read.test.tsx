// @vitest-environment node
import React from 'react'
import { describe, expect, it } from 'vitest'
import { Document, Page, Text, View } from '@react-pdf/renderer'
import { renderPdfBuffer } from '@/lib/export/pdf'
import { looksLikeHlb, parseHlbPdf } from './bank-recon-pdf'
import { readPdfPages } from './bank-recon-pdf-read'

// pdf2json 4.1.1 (2026-11-29): a statement PDF rendered for real, read by the upload's own reader and parsed by the
// HLB template — the read the bank-recon tests (items typed by hand) never reach.

const COLS = [70, 230, 75, 75, 75] as const
const RIGHT = [false, false, true, true, true] as const

function Row({ cells }: { cells: Array<string | null> }) {
  return (
    <View style={{ flexDirection: 'row', marginBottom: 6 }}>
      {/* An empty cell draws nothing, as the bank's does (a blank Text would be read as a run of its own). */}
      {cells.map((c, i) => c == null
        ? <View key={i} style={{ width: COLS[i] }} />
        : <Text key={i} style={{ width: COLS[i], textAlign: RIGHT[i] ? 'right' : 'left' }}>{c}</Text>)}
    </View>
  )
}

/** An HLB PRIMEBIZ-like page: the bank's name, the column heads, the opening, three days and a continuation line. */
function Statement() {
  return (
    <Document>
      <Page size="A4" style={{ padding: 36, fontSize: 9, fontFamily: 'Helvetica' }}>
        <Text style={{ marginBottom: 14 }}>HONG LEONG BANK</Text>
        <Row cells={['Date', 'Transaction Description', 'Deposit', 'Withdrawal', 'Balance']} />
        <Row cells={[null, 'Balance from previous statement', null, null, '10,000.00']} />
        <Row cells={['01-11-2026', 'TRANSFER FROM CARRES', '1,000.00', null, '11,000.00']} />
        <Row cells={['02-11-2026', 'SERVICE CHARGE', null, '1.60', '10,998.40']} />
        <Row cells={[null, 'Ref %20AB', null, null, null]} />
        <Row cells={['03-11-2026', 'REBATE 100%', '0.40', null, '10,998.80']} />
      </Page>
    </Document>
  )
}

describe('readPdfPages (pdf2json 4.1.1)', () => {
  it('a statement rendered for real reads and parses whole: the rows by their y, the columns by their x, the tie-out', async () => {
    const pages = await readPdfPages(await renderPdfBuffer(<Statement />))
    if ('error' in pages) throw new Error(pages.error)
    expect(looksLikeHlb(pages)).toBe(true)
    expect(parseHlbPdf(pages)).toEqual({
      bank: 'hlb',
      lines: [
        { date: '2026-11-01', description: 'TRANSFER FROM CARRES', amount: 1000 },
        { date: '2026-11-02', description: 'SERVICE CHARGE · Ref %20AB', amount: -1.6 },
        { date: '2026-11-03', description: 'REBATE 100%', amount: 0.4 },
      ],
      opening: 10000,
      closing: 10998.8,
      skipped: 0,
    })
  })

  it('the words come as written — a lone "%" and a "%20" stay (3.x encoded them, and decoding 4’s words throws on "100%")', async () => {
    const pages = await readPdfPages(await renderPdfBuffer(<Statement />))
    if ('error' in pages) throw new Error(pages.error)
    const words = pages.flatMap((p) => p.items.map((i) => i.text))
    expect(words).toContain('REBATE 100%')
    expect(words).toContain('Ref %20AB')
  })

  it('reads a PDF handed in as a view into a larger buffer — a small upload sits in Node’s pool (3.x: "Invalid XRef stream header")', async () => {
    const pdf = await renderPdfBuffer(<Statement />)
    const big = new Uint8Array(pdf.length + 64)
    big.set(pdf, 64)
    const view = big.subarray(64)
    expect(view.byteOffset).toBe(64)
    const pages = await readPdfPages(view)
    if ('error' in pages) throw new Error(pages.error)
    expect(parseHlbPdf(pages)).toMatchObject({ opening: 10000, closing: 10998.8 })
  })

  it('a file that is not a PDF is said in words, never thrown', async () => {
    const out = await readPdfPages(new TextEncoder().encode('not a pdf at all'))
    expect(out).toEqual({ error: expect.stringMatching(/^Could not read the PDF: /) })
  })
})
