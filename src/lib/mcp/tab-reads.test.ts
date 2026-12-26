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

  // 27 Dec 2026: Performance's Overview leads whoever is no manager on to the posts, and so stood on Marketing's own tab too.
  it('leaves what is spent and sold to the managers’ tab, though everybody in Marketing may open Performance', async () => {
    const { TAB_READS } = await import('./tab-reads.generated')
    for (const reads of [scanned, TAB_READS]) {
      expect(reads['mkt.projects'].filter(n => /^report_|^mkt_perf_/.test(n))).toEqual([])
      expect(reads['mkt.tracking']).toEqual(expect.arrayContaining(['report_erp_read', 'report_read', 'mkt_perf_goods']))
    }
  })

  it.skipIf(process.env.AI_PAGES === 'write')('has every tab, or says why not', () => {
    expect(PERMISSION_TABS.filter(t => !TAB_DATA[t.id] && !NOTHING_TO_READ.has(t.id)).map(t => t.id), 'run: npm run ai:pages').toEqual([])
  })
})
