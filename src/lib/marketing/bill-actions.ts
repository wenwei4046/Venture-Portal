'use server'

import type { SupabaseClient } from '@supabase/supabase-js'
import { revalidatePath } from 'next/cache'
import { requireActionOn } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { alreadySays, bookFromRow, ownOn, type Book, type BookLine, type LinePatch } from './bill-book'
import { heard } from './heard'

/**
 * Billing's writes (Marketing View v2, 2026-12-27 — note 17, migs 20261227100000, 20261227160000, 20261227224500 and 20261227234000), all Marketing · Manage — and those of
 * Builder › Product › Sold, which are the same: a product put on a company's bill, a line changed — only what changed, on the count it was read at —,
 * stopped, cancelled, removed and put back, a month's lines submitted to Finance and taken back. Each asks its gate here and its cell again in the database, and answers with the lines it touched as they
 * stand now. A refusal answers in words (production masks a thrown message), with the whole book where somebody was faster. No answer from
 * the database — nor of how it stands, once it is written — is thrown as none: the page asks again, or reads what became of it (heard.ts).
 */
export type BillAnswer =
  | { ok: true; read: number; lines: BookLine[]; gone: string[]; bills: { id: string; line: string }[]; was: string | null; did: 'removed' | 'stopped' | null; back: string[] }
  | { ok: false; reason: string; book?: Book; /** The line it was sold again as: that one is billed now. */ newer?: string; /** Nothing was submitted: Finance billed for the month themselves, and nobody has been told. */ asks?: true }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isId = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)
const isMonth = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v)
/** Submitted at once, at most (mkt_bill_confirm). */
const MANY = 200
const UNSAVED = 'It could not be saved. Please try again.'
const GONE = 'That line is not on the bill any more.'

const client = async () => (await createClient()) as unknown as SupabaseClient
/** Both show the book. */
const drawAgain = () => { revalidatePath('/marketing/billing'); revalidatePath('/marketing/products') }
/** …and what a task is for stands on its own page too. */
const drawTasks = () => revalidatePath('/marketing', 'layout')
type Refused = { message?: string; code?: string; details?: string } | null

async function book(db: SupabaseClient): Promise<Book | null> {
  const { data, error } = await db.rpc('mkt_bill_book')
  return error ? null : bookFromRow(data)
}
/** What a refusal of ours carries: its words are the page's. Anything else is the database's own trouble, in words of its own. */
const OURS = ['22023', 'P0002', 'PT409', '42501']
/** Refused: in those words; somebody was faster — or the line is gone — and the page learns how it stands. */
async function refused(db: SupabaseClient, error: Refused, fallback = UNSAVED): Promise<BillAnswer> {
  heard(error)
  const ours = OURS.includes(error?.code ?? '')
  const now = ours ? await book(db) : null
  if (error?.code === 'PT409' && !now) throw new Error('No answer: how it stands could not be read')
  return { ok: false, reason: (ours && error?.message?.trim()) || fallback, ...(now ? { book: now } : {}), ...(error?.code === 'PT409' && isId(error.details) ? { newer: error.details } : {}) }
}
/** The lines touched, as they stand now; one not there any more is gone. */
async function answer(db: SupabaseClient, ids: readonly string[], more: Partial<Extract<BillAnswer, { ok: true }>> = {}): Promise<BillAnswer> {
  const now = (await book(db)) ?? (await book(db))
  if (!now) throw new Error('No answer: it is saved, and how it stands could not be read')
  const lines = now.lines.filter(l => ids.includes(l.id))
  return { ok: true, read: now.read, lines, gone: ids.filter(id => !lines.some(l => l.id === id)), bills: [], was: null, did: null, back: [], ...more }
}

/** The page read again (its Venture button). */
export async function readMktBills(): Promise<{ ok: true; book: Book } | { ok: false; reason: string }> {
  await requireActionOn(['/marketing/billing', '/marketing/products'], 'marketing', 'manage')
  const now = await book(await client())
  return now ? { ok: true, book: now } : { ok: false, reason: 'It could not be read. Please try again.' }
}

/** A product on a company's bill, at its list price, from this month on. `id` is the page's own: sent twice, it is there once. */
export async function addMktSold(id: string, sub: string, product: string, month: string): Promise<BillAnswer> {
  await requireActionOn(['/marketing/billing', '/marketing/products'], 'marketing', 'manage')
  if (!isId(id) || !isId(sub) || !isId(product) || !isMonth(month)) return { ok: false, reason: UNSAVED }
  const db = await client()
  const { error } = await db.rpc('mkt_sold_add', { p_id: id, p_sub: sub, p_product: product, p_month: `${month}-01` })
  if (error) return refused(db, error)
  drawAgain()
  return answer(db, [id])
}

/** One that ended, on the same company's bill once more: whole, as it was sold, in one request. `rev`: the count of the line it is sold again from — what
 * somebody changed of that one, or sold again themselves, is not what was pressed. `id` is the page's own: sent twice, it is there once. */
export async function sellMktAgain(id: string, of: string, rev: number, month: string): Promise<BillAnswer> {
  await requireActionOn(['/marketing/billing', '/marketing/products'], 'marketing', 'manage')
  if (!isId(id) || !isId(of) || !Number.isInteger(rev) || !isMonth(month)) return { ok: false, reason: UNSAVED }
  const db = await client()
  const { error } = await db.rpc('mkt_sold_again', { p_id: id, p_of: of, p_rev: rev, p_month: `${month}-01` })
  if (error) return refused(db, error)
  drawAgain()
  return answer(db, [id, of])
}

/** What changed of a line. `quiet`: words or a price still being typed — the page is not drawn again for them. */
export async function saveMktSold(id: string, rev: number, patch: LinePatch, quiet = false): Promise<BillAnswer> {
  await requireActionOn(['/marketing/billing', '/marketing/products'], 'marketing', 'manage')
  if (!isId(id) || !Number.isInteger(rev) || !patch || typeof patch !== 'object') return { ok: false, reason: GONE }
  const { note, kind, over, first, last, price } = patch
  if ((first && !isMonth(first)) || (last && !isMonth(last)) || (price && !isMonth(price.month))) return { ok: false, reason: 'Pick the month.' }
  const db = await client()
  const { error } = await db.rpc('mkt_sold_save', {
    p_id: id, p_rev: rev, p_patch: {
      ...(note !== undefined ? { note: String(note) } : {}), ...(kind ? { kind } : {}), ...(over ? { over, ...(first ? { first: `${first}-01` } : {}) } : {}),
      ...(last !== undefined ? { last: last ? `${last}-01` : null } : {}), ...(price ? { price: { month: `${price.month}-01`, amount: price.amount } } : {}),
    },
  })
  if (error) return refused(db, error)
  if (!quiet) drawAgain()
  return answer(db, [id])
}

/** Off the bill from this month on: removed, or stopped — then `was` is what its last month was. `bills`: what was submitted of those months, taken
 * back with it — all of it, or nothing is done; `back`: those that went back with it, not before it. */
export async function cutMktSold(id: string, rev: number, month: string, bills: readonly string[] = []): Promise<BillAnswer> {
  await requireActionOn(['/marketing/billing', '/marketing/products'], 'marketing', 'manage')
  if (!isId(id) || !Number.isInteger(rev) || !isMonth(month)) return { ok: false, reason: GONE }
  if (!Array.isArray(bills) || !bills.every(isId)) return { ok: false, reason: 'Pick what to take back.' }
  const db = await client()
  const of = { p_id: id, p_rev: rev, p_month: `${month}-01` }
  const { data, error } = await (bills.length ? db.rpc('mkt_sold_cancel', { ...of, p_bills: bills }) : db.rpc('mkt_sold_cut', of))
  if (error) return refused(db, error)
  drawAgain()
  const { did, was, back } = (data ?? {}) as { did?: unknown; was?: unknown; back?: unknown }
  return answer(db, [id], { did: did === 'stopped' ? 'stopped' : 'removed', was: typeof was === 'string' ? was.slice(0, 7) : null, back: Array.isArray(back) ? back.filter(isId) : [] })
}

/** One removed put back, within the hour. */
export async function restoreMktSold(id: string): Promise<BillAnswer> {
  await requireActionOn(['/marketing/billing', '/marketing/products'], 'marketing', 'manage')
  if (!isId(id)) return { ok: false, reason: GONE }
  const db = await client()
  const { error } = await db.rpc('mkt_sold_restore', { p_id: id })
  if (error) return refused(db, error, 'It could not be put back. Please try again.')
  drawAgain()
  return answer(db, [id])
}

/** A task that exists, for this line from now on — or for none (`line` null). `lines`: those whose tasks change with it. */
export async function tieMktTask(line: string | null, task: string, lines: readonly string[]): Promise<BillAnswer> {
  await requireActionOn(['/marketing/billing', '/marketing/products'], 'marketing', 'manage')
  if ((line !== null && !isId(line)) || !isId(task) || !Array.isArray(lines) || !lines.every(isId)) return { ok: false, reason: UNSAVED }
  const db = await client()
  const { error } = await db.rpc('mkt_sold_task', { p_sold: line, p_project: task })
  if (error) return refused(db, error)
  drawTasks()
  return answer(db, lines)
}

/** The same, from the task's page. */
export async function linkMktBill(task: string, line: string | null): Promise<{ ok: true } | { ok: false; reason: string }> {
  await requireActionOn(['/marketing/projects/[id]', '/marketing/campaigns/[id]', '/marketing/meeting-minutes/[id]'], 'marketing', 'manage')
  if ((line !== null && !isId(line)) || !isId(task)) return { ok: false, reason: UNSAVED }
  const { error } = await (await client()).rpc('mkt_sold_task', { p_sold: line, p_project: task })
  heard(error)
  if (error) return { ok: false, reason: (OURS.includes(error.code ?? '') && error.message.trim()) || UNSAVED }
  drawTasks()
  return { ok: true }
}

/** Submit bill: these lines' month handed to Finance, each at the amount that stood on the page — another by now, and none is. `bill`: the id the
 * page gives each one's bill, so that it knows its own from somebody else's; the answer's `bills` are those this call made. `known`: the invoices Finance made
 * themselves that whoever presses was told of. Another by now, for one of these companies and that month, and nothing is submitted yet: that is said, and it
 * goes once it is pressed knowing it (2026-12-27 — the user: "Submit 前提醒"). It is never refused for them. */
export async function submitMktBills(month: string, lines: readonly { id: string; amount: number; bill: string }[], known: readonly string[] = []): Promise<BillAnswer> {
  await requireActionOn(['/marketing/billing', '/marketing/products'], 'marketing', 'manage')
  const list = Array.isArray(lines) ? lines.filter(l => isId(l?.id) && isId(l.bill) && Number.isFinite(l.amount)) : []
  if (!isMonth(month) || !list.length || list.length !== lines.length) return { ok: false, reason: 'Pick what to submit.' }
  const db = await client()
  const now = await book(db)
  if (!now) throw new Error('No answer: what Finance billed could not be read')
  const whose = new Set(now.lines.filter(l => list.some(x => x.id === l.id)).map(l => l.co))
  const own = ownOn(now.own, month).filter(o => whose.has(o.co))
  const told = now.cos.filter(c => own.some(o => o.co === c.id && !known.includes(o.id)))
  if (told.length) return { ok: false, reason: `${told.map(c => alreadySays(c, own.filter(o => o.co === c.id), month)).join('. ')}. Nothing was submitted.`, book: now, asks: true }
  const bills: { id: string; line: string }[] = []
  for (let i = 0; i < list.length; i += MANY) {
    const part = list.slice(i, i + MANY)
    const { data, error } = await db.rpc('mkt_bill_confirm', { p_month: `${month}-01`, p_projects: part.map(l => l.id), p_seen: Object.fromEntries(part.map(l => [l.id, { amount: l.amount, bill: l.bill }])) })
    if (error) {
      if (i) drawAgain()
      return refused(db, error, 'It could not be submitted. Please try again.')
    }
    const made = (data as { bills?: unknown } | null)?.bills
    if (Array.isArray(made)) bills.push(...made.flatMap((b: { id?: unknown; line?: unknown }) => (isId(b?.id) && isId(b.line) ? [{ id: b.id, line: b.line }] : [])))
  }
  drawAgain()
  return answer(db, list.map(l => l.id), { bills })
}

/** Taken back from Finance, one or a whole submission — until an invoice of theirs has it. `lines`: whose they are. */
export async function takeBackMktBills(bills: readonly string[], lines: readonly string[]): Promise<BillAnswer> {
  await requireActionOn(['/marketing/billing', '/marketing/products'], 'marketing', 'manage')
  const ids = Array.isArray(bills) ? bills.filter(isId) : []
  if (!ids.length || ids.length !== bills.length || !Array.isArray(lines) || !lines.every(isId)) return { ok: false, reason: 'Pick what to take back.' }
  const db = await client()
  for (let i = 0; i < ids.length; i += MANY) {
    const { error } = await db.rpc('mkt_bills_withdraw', { p_bills: ids.slice(i, i + MANY) })
    if (error) return refused(db, error, 'It could not be taken back. Please try again.')
  }
  drawAgain()
  return answer(db, lines)
}
