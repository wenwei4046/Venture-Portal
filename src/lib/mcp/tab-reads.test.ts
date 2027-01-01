import { writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PERMISSION_TABS } from '@/lib/permission-tabs'
import { scanTabReads } from '@/test/tab-reads'
import { TAB_DATA } from './page-data'

/**
 * Which tables and reports each tab's pages read (2026-12-24) — what an AI may ask for with that tab.
 * `npm run ai:pages` writes the list from the pages as they are.
 */
const FILE = 'src/lib/mcp/tab-reads.generated.ts'
const scanned = scanTabReads()

if (process.env.AI_PAGES === 'write') {
  const rows = Object.entries(scanned).map(([tab, names]) => `  '${tab}': [\n${names.map(n => `    '${n}',\n`).join('')}  ],\n`)
  writeFileSync(FILE, `// Written by \`npm run ai:pages\` from the pages themselves (src/test/tab-reads.ts). Do not edit by hand.\nexport const TAB_READS: Readonly<Record<string, readonly string[]>> = {\n${rows.join('')}}\n`)
}

/** Tabs an AI has nothing to read by: they are not listed on AI Connector. */
const NOTHING_TO_READ = new Set([
  'pri.switch_views',
  // Read from the watch outside Venture, not from the database.
  'pri.system_health',
  // Worked out by the server from its engine, or a screen of the app's own.
  'rev.income', 'rev.honours', 'rev.brand_weeks', 'rev.scheme', 'rev.comm_ratio',
])

describe('what each tab lets an AI read', () => {
  it.skipIf(process.env.AI_PAGES === 'write')('names nothing its pages no longer read', async () => {
    const { TAB_READS } = await import('./tab-reads.generated')
    const gone = Object.entries(TAB_READS).flatMap(([tab, names]) => names.filter(n => !scanned[tab]?.includes(n)).map(n => `${tab} ${n}`))
    expect(gone, 'run: npm run ai:pages').toEqual([])
  })

  it('opens nothing by the page that lists every tool: a tool opens by its own page', () => {
    expect(scanned['pri.settings'].filter(n => /^(crm_|lead_|mkt_|member_|hiring_|att_|journal_|gl_|loans$|invoices$)/.test(n))).toEqual([])
  })

  it('opens Marketing’s tasks and campaigns by none of the Claim tabs: there they are only picked from', () => {
    const claim = Object.keys(scanned).filter(id => /claims/.test(id))
    expect(claim).toContain('mkt.my_claims')
    expect(claim.filter(id => scanned[id].some(n => n.startsWith('mkt_')))).toEqual([])
  })

  // 27 Dec 2026: each page of Performance is taken off alone, so none of the others — nor the managers' tools — may read it back.
  it.skipIf(process.env.AI_PAGES === 'write')('leaves what is spent and sold to Performance’s own boxes, page by page', async () => {
    const { TAB_READS } = await import('./tab-reads.generated')
    const money = (names: readonly string[] = []) => names.filter(n => /^(report_(scope|read|erp_read|products_read)|mkt_perf_\w+)$/.test(n))
    for (const reads of [scanned, TAB_READS]) {
      const by = Object.fromEntries(Object.keys(reads).filter(t => t.startsWith('mkt.')).map(t => [t, money(reads[t])]).filter(([, l]) => l.length))
      expect(by).toEqual({ 'mkt.perf_overview': ['mkt_perf_outlets', 'report_erp_read'], 'mkt.perf_ads': ['mkt_perf_outlets', 'report_erp_read'], 'mkt.perf_products': ['mkt_perf_goods', 'report_erp_read'] })
      expect(reads['mkt.perf_social']).toEqual(expect.arrayContaining(['mkt_board', 'mkt_contents_list']))
    }
  })

  it.skipIf(process.env.AI_PAGES === 'write')('has every tab, or says why not', () => {
    expect(PERMISSION_TABS.filter(t => !TAB_DATA[t.id] && !NOTHING_TO_READ.has(t.id)).map(t => t.id), 'run: npm run ai:pages').toEqual([])
  })
})
