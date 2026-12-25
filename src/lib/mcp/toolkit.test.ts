import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { OPEN_PAGES, PAGE_TABS } from '@/lib/page-tabs'
import { PERMISSION_TABS, TAB_BY_ID } from '@/lib/permission-tabs'
import { browserOnly } from '@/test/server-graph'
import { PAGES_WITHOUT, SENDS_ON, TABS_WITHOUT, isForm } from './coverage'
import { REPORTS } from './page-data'
import { schemaOf } from './tool'
import { TOOLKIT } from './toolkit'
import { TOOLS } from './tools'

vi.mock('server-only', () => ({}))

/**
 * The portal's functions as an AI's tools, held together (2026-12-25 — the owner: "要确保每个 function 本身都 list 出来"): a
 * new page of the portal gets a tool, or a line in coverage.ts saying why it has none — this fails until it does.
 */
const routes = new Set(TOOLKIT.flatMap(t => t.pages))
const tabs = new Set(TOOLKIT.flatMap(t => t.tabs))
const known = (route: string) => route in PAGE_TABS || OPEN_PAGES.has(route)

/** Open to everybody let in, because each answers about whoever asks and nobody else. A new one is a decision. */
const ABOUT_THE_CALLER = new Set<string>([
  'my_profile', 'my_attendance', 'my_leave', 'my_pay', 'my_requests', 'my_memos_and_letters', 'my_files', 'my_notifications', 'my_team',
])

describe('every page of the portal', () => {
  it('has a tool, or says why not', () => {
    const without = [...Object.keys(PAGE_TABS), ...OPEN_PAGES].filter(r => !routes.has(r) && !PAGES_WITHOUT[r] && !SENDS_ON.has(r) && !isForm(r))
    expect(without, 'write its tool (src/lib/mcp/toolkit), or its reason (coverage.ts)').toEqual([])
  })

  it('is not both listed as having none and answered for, nor named after it is gone', () => {
    expect(Object.keys(PAGES_WITHOUT).filter(r => routes.has(r) || !known(r))).toEqual([])
    expect(Object.keys(TABS_WITHOUT).filter(t => tabs.has(t) || !TAB_BY_ID.has(t))).toEqual([])
    expect([...SENDS_ON].filter(r => routes.has(r) || PAGES_WITHOUT[r] || !/\bredirect\(/.test(readFileSync(`src/app/(portal)${r}/page.tsx`, 'utf8')))).toEqual([])
  })

  it('leaves no box of the permission matrix without a tool or a reason', () => {
    const explained = new Set(Object.entries(PAGE_TABS as Readonly<Record<string, readonly string[]>>).filter(([r]) => PAGES_WITHOUT[r]).flatMap(([, ids]) => ids))
    expect(PERMISSION_TABS.filter(t => !tabs.has(t.id) && !TABS_WITHOUT[t.id] && !explained.has(t.id)).map(t => t.id)).toEqual([])
  })
})

describe('every tool', () => {
  it('has a name of its own, never one of the database’s or of the general five', () => {
    const names = TOOLKIT.map(t => t.name)
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([])
    expect(names.filter(n => !/^[a-z][a-z0-9_]{2,59}$/.test(n) || TOOLS.some(t => t.name === n))).toEqual([])
    // run_report reaches both by name: the tool would stand in front of the function.
    expect(names.filter(n => REPORTS.has(n))).toEqual([])
  })

  it('stands for pages and tabs that exist, or answers about the caller alone', () => {
    expect(TOOLKIT.flatMap(t => [...t.pages.filter(p => !known(p)), ...t.tabs.filter(id => !TAB_BY_ID.has(id))].map(x => `${t.name}: ${x}`))).toEqual([])
    expect(TOOLKIT.filter(t => t.tabs.length === 0 && !ABOUT_THE_CALLER.has(t.name)).map(t => t.name)).toEqual([])
  })

  it('says what it answers and what each argument is, short enough to be read among the others', () => {
    expect(TOOLKIT.filter(t => t.about.length < 30 || t.about.length > 600 || !/[.!?…)]$/.test(t.about) || t.title.length > 40).map(t => `${t.name} (${t.about.length})`)).toEqual([])
    expect(TOOLKIT.flatMap(t => Object.entries(schemaOf(t).properties as Record<string, { description?: string }>).filter(([, p]) => !p.description).map(([name]) => `${t.name}.${name}`))).toEqual([])
  })

  it('runs on the server: nothing it reads with pulls in what only a browser can run', () => {
    expect(browserOnly('src/lib/mcp/toolkit/index.ts').map(b => `${b.file} [${b.why}] by ${b.by.slice(-2).join(' <- ')}`)).toEqual([])
  })
})
