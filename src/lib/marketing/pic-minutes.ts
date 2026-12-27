// Minutes that stand on their own, as the PIC reads them on their link (Marketing View v2, 2026-12-27 — note 09; mig 20261227060000):
// what `mkt_pic_minutes` answers whoever holds the code — the sections they may see, and where their answer stands. Pure.

import { periodWords } from './board'
import { dateWords, receiptTime } from './pic'

export type PicMinState = 'waiting' | 'approved' | 'changing'
export interface PicMinFile { key: string; name: string; size: number; mime: string }
export type PicMinValue =
  | { t: 'text'; text: string }
  /** Numbered: what was talked about, and what was said of it. */
  | { t: 'points'; list: { topic: string; notes: string }[] }
  | { t: 'ticks'; list: string[] }
  | { t: 'table'; cols: string[]; rows: string[][] }
  | { t: 'files'; list: PicMinFile[] }
export interface PicMinSection { name: string; value: PicMinValue }
export interface PicMinutes {
  title: string
  code: string
  /** The day of the meeting, in words. */
  on: string
  state: PicMinState
  /** When they were sent: an answer is to what was sent then. */
  sentAt: string | null
  writer: string
  people: string[]
  reply: { decision: 'approved' | 'changes'; name: string; reason: string; at: string } | null
  by: { name: string; at: string } | null
  pic: { name: string; at: string } | null
  sections: PicMinSection[]
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const strs = (v: unknown) => (Array.isArray(v) ? v.map(str) : [])
const signed = (v: unknown) => (isObj(v) && str(v.name) ? { name: str(v.name), at: receiptTime(str(v.at) || null) } : null)

function valueOf(type: string, ask: string, v: unknown): PicMinValue | null {
  if (type === 'File') {
    const list = (Array.isArray(v) ? v : []).filter(isObj).filter(f => /^[0-9a-f-]{36}$/i.test(str(f.key))).map(f => ({ key: str(f.key), name: str(f.name) || 'File', size: Number(f.size) || 0, mime: str(f.mime) }))
    return list.length ? { t: 'files', list } : null
  }
  if (type === 'Table' || type === 'Free space') {
    if (!isObj(v)) return null
    const cols = (Array.isArray(v.cols) ? v.cols : []).map(c => (isObj(c) ? { name: str(c.name), day: c.type === 'Date' } : { name: str(c), day: false }))
    const rows = (Array.isArray(v.rows) ? v.rows : []).filter(Array.isArray).map(strs).filter(r => r.some(c => c.trim()))
    if (!rows.length) return null
    if (ask === 'points') return { t: 'points', list: rows.map(r => ({ topic: r[0] ?? '', notes: r[1] ?? '' })) }
    if (ask === 'decide') return { t: 'ticks', list: rows.map(r => r[0] ?? '') }
    const names = [...cols.map(c => c.name), ...strs(v.xcols)]
    return { t: 'table', cols: names, rows: rows.map(r => names.map((_, i) => (cols[i]?.day ? dateWords(r[i] ?? '') : r[i] ?? ''))) }
  }
  if (type === 'Campaign period') {
    const day = (x: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(str(x)) ? str(x) : '')
    return isObj(v) && day(v.from) && day(v.to) ? { t: 'text', text: periodWords(day(v.from), day(v.to)) } : null
  }
  const text = Array.isArray(v) ? strs(v).filter(Boolean).join(', ') : type === 'Date' ? dateWords(str(v)) : str(v).trim()
  return text ? { t: 'text', text } : null
}

/** `mkt_pic_minutes(code)`: the page, or null — no minutes have that code. */
export function picMinutesFromRow(v: unknown): PicMinutes | null {
  if (!isObj(v) || !str(v.code)) return null
  const reply = isObj(v.reply) ? v.reply : null
  const by = isObj(v.signed) ? v.signed : {}
  return {
    title: str(v.title) || 'Minutes', code: str(v.code), on: dateWords(str(v.on)), state: v.state === 'approved' || v.state === 'changing' ? v.state : 'waiting',
    sentAt: str(v.sentAt) || null, writer: str(v.writer), people: strs(v.people).filter(Boolean),
    reply: reply ? { decision: reply.decision === 'approved' ? 'approved' : 'changes', name: str(reply.name), reason: str(reply.reason), at: receiptTime(str(reply.at) || null) } : null,
    by: signed(by.by), pic: signed(by.pic),
    sections: (Array.isArray(v.sections) ? v.sections : []).filter(isObj).flatMap(s => {
      const value = valueOf(str(s.type), str(s.ask), s.value)
      return value ? [{ name: str(s.name), value }] : []
    }),
  }
}
/** A photo a browser draws where it stands. */
export const picDraws = (f: Pick<PicMinFile, 'mime'>) => /^image\/(jpeg|png|webp|gif|avif)$/i.test(f.mime)
