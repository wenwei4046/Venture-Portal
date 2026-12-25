import type { ReportBlock } from '@/lib/gl-report-blocks'
import type { AccountNode, ReportSection } from '@/lib/gl-reports'
import type { ToolContext } from '../tool'

/** What the tools' answers share: small, plain, the page's own figures (2026-12-25). */

export const r2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100
export const sum = <T>(rows: readonly T[], of: (row: T) => number | null | undefined): number => r2(rows.reduce((s, row) => s + (of(row) ?? 0), 0))

/** Without the fields that say nothing (null, '', [], undefined) — at the top level only. */
export function said<T extends object>(row: T): Partial<T> {
  return Object.fromEntries(Object.entries(row).filter(([, v]) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && v.length === 0))) as Partial<T>
}

/** Does any of these hold the words looked for? Nothing looked for: yes. */
export function finds(search: string | undefined, ...values: readonly unknown[]): boolean {
  if (!search) return true
  const wanted = search.toLowerCase().split(/\s+/).filter(Boolean)
  const text = values.filter(v => v !== null && v !== undefined).join(' ').toLowerCase()
  return wanted.every(w => text.includes(w))
}

const query = (path: string, params: Readonly<Record<string, string | undefined>>) => {
  const qs = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => !!e[1])).toString()
  return qs ? `${path}?${qs}` : path
}

/** Where the person sees this on the portal, and the files the page makes: opened in their browser, signed in as themselves. */
export function onPortal(ctx: Pick<ToolContext, 'link'>, path: string, params: Readonly<Record<string, string | undefined>> = {}, files?: { path?: string; params?: Readonly<Record<string, string | undefined>>; formats?: readonly ('xlsx' | 'pdf')[] }) {
  const file = (format: 'xlsx' | 'pdf') => ctx.link(query(files!.path ?? `${path}/export`, { format, ...params, ...files!.params }))
  const formats = files?.formats ?? ['xlsx', 'pdf']
  return {
    open_in_portal: ctx.link(query(path, params)),
    ...(files ? { download: { ...(formats.includes('xlsx') ? { excel: file('xlsx') } : {}), ...(formats.includes('pdf') ? { pdf: file('pdf') } : {}) } } : {}),
  }
}

// ── A financial statement ───────────────────────────────────────────────────

const lineOf = (node: AccountNode, compared: boolean): Record<string, unknown> => ({
  code: node.code,
  account: node.name,
  amount: r2(node.current),
  ...(compared ? { compared_with: r2(node.previous) } : {}),
  ...(node.children.length ? { of_which: node.children.map(c => lineOf(c, compared)) } : {}),
})

const sectionOf = (s: ReportSection, compared: boolean) => ({
  section: s.label,
  total: r2(s.current),
  ...(compared ? { compared_with: r2(s.previous) } : {}),
  accounts: (s.root ? s.root.children : s.nodes).map(n => lineOf(n, compared)),
})

/** A statement in the page's own order: its sections with their accounts, and the totals between them. */
export function statementOf(blocks: readonly ReportBlock[], compared: boolean) {
  return blocks.map(b => b.kind === 'section'
    ? sectionOf(b.section, compared)
    : { total_line: b.row.label, amount: r2(b.row.current), ...(compared ? { compared_with: r2(b.row.previous) } : {}), ...(b.row.sub ? { note: b.row.sub } : {}) })
}
