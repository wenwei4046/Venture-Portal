// @ in what is written on a task (2026-12-31 — the user, of its Note: "put @ can tag people or can select file from library"). The words stay words — "@Aina",
// "@Raya poster.jpg" —, so whoever reads them elsewhere (the client's link, a PDF, an AI) reads them as they are; which person or which file of the Library each is stands
// beside them (`mkt_work_marks`, mig 20261231050000). Pure.

import { nameOnLine } from './things'

export interface WorkMark {
  k: 'person' | 'file'
  /** Their People record, or the file's id. */
  id: string
  /** As it stands behind the @. */
  as: string
}

export function marksFromRow(v: unknown): WorkMark[] {
  return (Array.isArray(v) ? v : []).flatMap((r): WorkMark[] =>
    ((r?.k === 'person' || r?.k === 'file') && typeof r.id === 'string' && typeof r.as === 'string' && r.id && r.as ? [{ k: r.k, id: r.id, as: r.as }] : []))
}

/** @ and what is typed after it, at `end`: from where, and what. Not the @ of an address; behind a name that is whole the words go on, unless a longer one begins so. */
export function markAt(text: string, end: number, taken: readonly string[]): { from: number; q: string } | null {
  const m = /(^|[^A-Za-z0-9._%+-])[@＠]([^\s@＠][^\n@＠]{0,59})?$/.exec(text.slice(0, end))
  if (!m) return null
  const q = m[2] ?? ''
  const typed = q.toLowerCase()
  if (taken.some(as => typed.startsWith(`${as.toLowerCase()} `)) && !taken.some(as => as.toLowerCase().startsWith(typed))) return null
  return { from: end - q.length - 1, q }
}

/** What a file is called behind its @: its name on one line; where another file goes by it on this task, a number after it. */
export function fileLabel(file: { id: string; name: string }, taken: readonly WorkMark[]): string {
  const name = nameOnLine(file.name) || 'File'
  const free = (as: string) => !taken.some(m => m.as.toLowerCase() === as.toLowerCase() && !(m.k === 'file' && m.id === file.id))
  return [name, ...Array.from({ length: 98 }, (_, i) => `${name} ${i + 2}`)].find(free) ?? name
}

const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** The words with what they name told apart: the longest name first, and never the beginning of a longer word. */
export function markBits(text: string, marks: readonly WorkMark[]): { v: string; mark?: WorkMark }[] {
  const names = [...new Set(marks.map(m => m.as))].sort((a, b) => b.length - a.length)
  if (!names.length || !/[@＠]/.test(text)) return text ? [{ v: text }] : []
  return text.split(new RegExp(`([@＠](?:${names.map(escaped).join('|')})(?![A-Za-z0-9]))`, 'gi')).flatMap((v, i) => {
    if (!v) return []
    const mark = i % 2 ? marks.find(m => m.as.toLowerCase() === v.slice(1).toLowerCase()) : undefined
    return [mark ? { v, mark } : { v }]
  })
}
/** Those the words name, each once. */
export const marksIn = (text: string, marks: readonly WorkMark[]): WorkMark[] => [...new Set(markBits(text, marks).flatMap(b => b.mark ?? []))]
