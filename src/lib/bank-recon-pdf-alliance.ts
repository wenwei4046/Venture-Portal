// Alliance Bank's two PDFs, read for Reconciliation (2026-12-28 — the user, sending Venture's statements for March to
// December 2026: "可以，帮我加"). Coordinates are pdf2json's, as in lib/bank-recon-pdf.ts (Hong Leong's).
//
// Statement of Account (the month's):
//   txn row:  DDMMYY at x≈3.4 | type at x≈6.0 | debit or credit | running balance "79,000.00 CR"
//   below it: the bank's reference, the remark, who it is with — at the type's own x, and carried on to the top of the
//   next page when the page ends first.
//   Starts with BEGINNING BALANCE, ends with ENDING BALANCE and the debit / credit totals.
// Transaction History (the online download, any range of days):
//   newest first, no opening balance; each cell wraps inside a narrow column, words cut where the column ends.
//
// Every row of both prints the balance after it, so nothing is taken on trust: in or out is what the balance did, the
// amount has to be the one printed, and one row that does not follow from the one before refuses the whole file.

import { r2, toRows, type PdfPageItems, type PdfParsedStatement, type PdfTextItem } from './bank-recon-pdf'

const SEND = 'send this file to Claude to tune the template.'
const MONEY_RE = /^[\d,]+\.\d{2}$/
const BALANCE_RE = /^([\d,]+\.\d{2})\s*(CR|DR)$/
/** The bank's own references: AOBIFT08042026273255, RPP260406277067104, 2604131610480777. */
const REF_RE = /^((AOB|RPP)[A-Z0-9]*\d{6,}|\d{12,})$/

const has = (pages: PdfPageItems[], re: RegExp) => pages.some((p) => p.items.some((i) => re.test(i.text.trim())))

/** The month's statement — by its own column heads and web address: a payee may be called anything, a bank included. */
export function looksLikeAllianceStatement(pages: PdfPageItems[]): boolean {
  return has(pages, /^Keterangan Urusniaga$/i) && has(pages, /alliancebank\.com\.my/i)
}

/** The online Transaction History — it names no bank; its title and its wrapped column heads are its own. */
export function looksLikeAllianceHistory(pages: PdfPageItems[]): boolean {
  return has(pages, /^Transaction History$/i) && has(pages, /^Account Number$/i) && has(pages, /^Transactio$/) && has(pages, /^Recipient'$/)
}

export const looksLikeAlliance = (pages: PdfPageItems[]): boolean => looksLikeAllianceStatement(pages) || looksLikeAllianceHistory(pages)

export function parseAlliancePdf(pages: PdfPageItems[]): PdfParsedStatement | { error: string } {
  return looksLikeAllianceStatement(pages) ? parseStatement(pages) : parseHistory(pages)
}

const money = (s: string) => r2(Number(s.replace(/,/g, '')))

/** The parts of a description, the bank's references left out and nothing said twice (it prints remark and name twice). */
function describe(parts: string[]): string {
  const said: string[] = []
  for (const part of parts.map((p) => p.replace(/\s+/g, ' ').trim())) {
    if (part && !REF_RE.test(part) && !said.includes(part)) said.push(part)
  }
  return said.join(' · ')
}

/** A real calendar day as YYYY-MM-DD, or null. */
function isoDay(y: string, m: string, d: string): string | null {
  const iso = `${y}-${m}-${d}`
  const t = new Date(`${iso}T00:00:00Z`)
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === iso ? iso : null
}

function parseStatement(pages: PdfPageItems[]): PdfParsedStatement | { error: string } {
  const lines: Array<{ date: string; parts: string[]; amount: number }> = []
  let opening: number | null = null
  let closing: number | null = null
  let balance = 0
  /** Where the type and the lines under it start. */
  let detailX: number | null = null

  for (const page of pages) {
    let inTable = false
    for (const row of toRows(page.items.filter((i) => i.text.trim() !== ''))) {
      const texts = row.map((i) => i.text.trim())
      if (texts.some((t) => /^Keterangan Urusniaga$/i.test(t))) { inTable = true; continue }
      if (!inTable || closing !== null) continue

      const day = texts[0].match(/^(\d{2})(\d{2})(\d{2})$/)
      const printed = texts.map((t) => t.match(BALANCE_RE)).find((m) => m != null)
      if (day && printed) {
        const after = money(printed[1]) * (printed[2] === 'DR' ? -1 : 1)
        if (texts.includes('BEGINNING BALANCE')) { opening = balance = after; continue }
        if (texts.includes('ENDING BALANCE')) { closing = after; continue }
        const date = isoDay(`20${day[3]}`, day[2], day[1])
        const amounts = texts.filter((t) => MONEY_RE.test(t))
        const moved = r2(after - balance)
        if (opening === null || !date || amounts.length !== 1 || Math.abs(Math.abs(moved) - money(amounts[0])) > 0.004) {
          return { error: `The row "${texts.join(' ')}" does not follow from the balance before it (RM ${balance.toFixed(2)}) — ${SEND}` }
        }
        detailX = row[1].x
        lines.push({ date, amount: moved, parts: texts.slice(1).filter((t) => !MONEY_RE.test(t) && !BALANCE_RE.test(t)) })
        balance = after
        continue
      }
      // Under a transaction: its reference, remark and name. Anything elsewhere is the foot of the page.
      if (detailX !== null && Math.abs(row[0].x - detailX) <= 0.1) lines[lines.length - 1].parts.push(texts.join(' '))
      else inTable = false
    }
  }

  if (opening === null || closing === null) return { error: `No beginning and ending balance found in the PDF — ${SEND}` }
  if (Math.abs(balance - closing) > 0.004) {
    return { error: `The transactions end at RM ${balance.toFixed(2)}, the statement at RM ${closing.toFixed(2)} — ${SEND}` }
  }
  if (lines.length === 0) return { error: 'The statement has no transactions.' }
  return {
    bank: 'alliance',
    lines: lines.map((l) => ({ date: l.date, description: describe(l.parts), amount: l.amount })),
    opening,
    closing,
    skipped: 0,
  }
}

/** A wrapped cell in one string. The column cuts a long word anywhere ("NOVEMBE" / "R"): cut words are joined again. */
function unwrap(cell: string[]): string {
  let out = ''
  cell.forEach((line, i) => {
    // Cut, not wrapped: the line above is filled by a reference or a word whose last letter or two did not fit.
    const last = i === 0 ? '' : (cell[i - 1].split(' ').pop() ?? '')
    const next = line.split(/[ /]/)[0]
    const cut = last.endsWith('-') || /^[a-z]/.test(line) || (last.length >= 7 && (/[\d/]/.test(last) || next.length <= 2))
    out += i > 0 && !cut ? ` ${line}` : line
  })
  return out
}

function parseHistory(pages: PdfPageItems[]): PdfParsedStatement | { error: string } {
  type Txn = { date: string; amount: number; credit: boolean; after: number; cells: [string[], string[], string[]] }
  const txns: Txn[] = []

  for (const page of pages) {
    const at = (re: RegExp) => page.items.filter((i) => re.test(i.text.trim())).sort((a, b) => a.y - b.y || a.x - b.x)
    const heads = at(/^Reference$/)
    const [type] = at(/^Description$/)
    const [credit] = at(/^Credit$/)
    const [other] = at(/^Recipient'$/)
    const [lastHead] = at(/^Details$/)
    if (heads.length < 2 || !type || !credit || !other || !lastHead) continue
    const from = [type.x - 1.2, heads[0].x - 0.3, heads[1].x - 0.3, other.x - 0.3]

    for (const row of toRows(page.items.filter((i) => i.text.trim() !== '' && i.y > lastHead.y + 0.3))) {
      const texts = row.map((i) => i.text.trim())
      if (/^Page \d+ of/i.test(texts[0]) || texts.includes('Total Amount:')) break
      const day = texts.map((t) => t.match(/^(\d{2})\/(\d{2})\/(\d{4})$/)).find((m) => m != null)
      if (day) {
        const sums = row.filter((i) => i.x > other.x && /^-?[\d,]+\.\d{2}$/.test(i.text.trim()))
        const date = isoDay(day[3], day[2], day[1])
        if (!date || sums.length !== 2) return { error: `The row "${texts.join(' ')}" has no readable amount and balance — ${SEND}` }
        // Right-aligned: a credit starts no further left than its head by more than a digit or two.
        txns.push({ date, amount: money(sums[0].text.trim()), credit: sums[0].x > credit.x - 1, after: money(sums[1].text.trim()), cells: [[], [], []] })
      }
      const txn = txns[txns.length - 1]
      if (!txn) continue
      const put = (i: PdfTextItem) => {
        const col = [0, 1, 2].find((c) => i.x >= from[c] && i.x < from[c + 1])
        if (col !== undefined) txn.cells[col].push(i.text.trim())
      }
      row.forEach(put)
    }
  }

  if (txns.length === 0) return { error: `No transactions parsed from the PDF — ${SEND}` }
  txns.reverse() // oldest first
  const signed = (t: Txn) => (t.credit ? t.amount : -t.amount)
  const opening = r2(txns[0].after - signed(txns[0]))
  let balance = opening
  for (const t of txns) {
    if (Math.abs(r2(balance + signed(t)) - t.after) > 0.004) {
      return { error: `${t.date}: RM ${t.amount.toFixed(2)} does not lead from the balance before it (RM ${balance.toFixed(2)}) to RM ${t.after.toFixed(2)} — ${SEND}` }
    }
    balance = t.after
  }
  return {
    bank: 'alliance',
    lines: txns.map((t) => ({
      date: t.date,
      amount: signed(t),
      description: describe([t.cells[0].join(' '), ...unwrap(t.cells[1]).split('/'), ...unwrap(t.cells[2]).split('/')]),
    })),
    opening,
    closing: balance,
    skipped: 0,
  }
}
