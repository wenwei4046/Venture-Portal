import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { PersonCells, Scope, SensitiveField } from './permission-matrix'
import { CELL_KEYS, FUNCTIONS, PROD, cellsOf, grantsOf, keysOf } from './permission-tabs.fixtures'
import { viewKeysOf, type FunctionKey } from './permission-actions'
import {
  PERMISSION_TABS, TAB_VIEWS, appOnly, boxesOf, cellRows, cellsFromTabs, cellsOutOfStep, columnTally, gainsOf, grantOf, hasBox, heldTabs, isTabView,
  lossesOf, parseGrant, personCellRows, personTicks, reapplied, sameTicks, tabsFromCells, tabsOfView, templateTicks, ticksOfPerson, toggleBox,
  toggleColumn, toggleRow, toggleView, viewCount, viewTally, viewTicks,
} from './permission-tabs'

const moved = (key: string) => tabsFromCells(cellsOf(PROD[key].cells), keysOf(key))
/** The cells that take effect today: a cell counts only while its function's pages open (canDo, has_action). */
const held = (key: string) => {
  const keys = keysOf(key)
  return new Map([...cellsOf(PROD[key].cells)].filter(([cell]) => {
    const opens = viewKeysOf(cell.split('.')[0] as FunctionKey)
    return opens.length === 0 || opens.some(k => keys.has(k))
  }))
}
const views = (grants: Set<string>) => TAB_VIEWS.filter(v => viewCount(v.id, grants).seen > 0).map(v => v.id)

describe('the tab catalog (HR revamp 8)', () => {
  it('names every cell a function really has, at a reach it allows', () => {
    for (const t of PERMISSION_TABS) {
      for (const cells of Object.values(t.opens)) {
        for (const cell of cells ?? []) {
          const [fn, action] = cell.split('.')
          expect(FUNCTIONS[fn]?.actions, `${t.id} → ${cell}`).toContain(action)
          expect(FUNCTIONS[fn]?.scopes, `${t.id} → ${cell} at ${t.reach}`).toContain(t.reach)
        }
      }
    }
  })

  it('has one id per tab, an Overview in every portal view, and the handoff’s lists in order', () => {
    expect(new Set(PERMISSION_TABS.map(t => t.id)).size).toBe(PERMISSION_TABS.length)
    for (const v of ['hr', 'fin', 'pri', 'dept']) expect(PERMISSION_TABS.find(t => t.id === `${v}.overview`)).toBeDefined()
    expect(PERMISSION_TABS.filter(t => t.view === 'hr').map(t => t.label)).toEqual([
      'Overview', 'HR Costing', 'Payroll', 'Payment', 'Director Salary', 'Director Pool', 'Comm Cal', 'Sales Groups', 'Rules',
      'People Management', 'Permissions', 'Hierarchy', 'Member Services',
      // Round 2 (20261011060000), in the handoff's order.
      'Documentation', 'Hiring requests', 'Hiring insights', 'Talent Bank',
      // HR › Attendance (20261015030000), in the sidebar's order.
      'Attendance today', 'Attendance records', 'Attendance requests', 'Leave balances', 'Month close', 'Attendance settings', 'Readiness',
      // One's own claims (2026-10-29), above the rooms as the sidebar has it — and Claim & approve, the department's (PR ③).
      'Claim', 'Claim & approve', 'Meeting Rooms', 'Guest Link', 'Audit Log',
    ])
    expect(PERMISSION_TABS.filter(t => t.view === 'rev').map(t => t.label).slice(0, 8)).toEqual([
      'Today', 'Insight', 'Quote', 'Arena', 'Profile · My income', 'Profile · Requests', 'Profile · Waiting list & replacements', 'Profile · Team & capacity',
    ])
  })

  // 2026-10-16 — the user: Finance view › Claims deleted ("i will build another tab for it. so delete
  // this version first"). Every department's claims keep a box: the Principal view's, where its sidebar
  // lists Claims — so the full-access templates keep claims at All and nobody is narrowed by a save.
  it('has no Finance view › Claims; every department’s claims are Principal view › Claims', () => {
    expect(PERMISSION_TABS.filter(t => t.view === 'fin').map(t => t.label)).not.toContain('Claims')
    expect(parseGrant('fin.claims.view')).toBeNull()
    const pri = PERMISSION_TABS.find(t => t.id === 'pri.claims')!
    expect(pri.reach).toBe('all')
    expect(pri.opens).toEqual({ view: ['claims.view'], create: ['claims.create'], edit: ['claims.edit'], approve: ['claims.approve', 'claims.void'] })
    for (const key of ['ultimate', 'full']) {
      expect([...moved(key)].filter(g => g.includes('claims')).sort(), key).toEqual(['pri.claims.approve', 'pri.claims.create', 'pri.claims.edit', 'pri.claims.view'])
    }
    // Finance · Checker's two claims cells went with the box (mig 20261016140000): it ticks no claims box anywhere.
    expect([...moved('fin_checker')].filter(g => g.includes('claims'))).toEqual([])
    expect(views(moved('fin_checker'))).not.toContain('pri')
  })

  // 2026-10-29 (the claim process): every view has its own Claim — one's own requests only, never a department's.
  it('gives the HR and Finance views a Claim of their own, at Own, beside the Department view’s', () => {
    for (const id of ['hr.my_claims', 'fin.my_claims', 'mkt.my_claims', 'dept.my_claims']) {
      const t = PERMISSION_TABS.find(x => x.id === id)!
      expect([t.label, t.reach], id).toEqual(['Claim', 'own'])
      expect(t.opens).toEqual({ view: ['claims.view'], create: ['claims.create'], edit: ['claims.edit'] })
    }
    // Worked out from cells, a Finance or an HR template ticks its own view's beside the Department view's (one reach,
    // side by side) — the same cells; Staff · Basic keeps the Department view's alone.
    expect([...moved('fin_maker')].filter(g => g.includes('my_claims')).sort()).toEqual(['dept.my_claims.create', 'dept.my_claims.view', 'fin.my_claims.create', 'fin.my_claims.view'])
    expect([...moved('staff')].filter(g => g.includes('my_claims')).sort()).toEqual(['dept.my_claims.create', 'dept.my_claims.edit', 'dept.my_claims.view'])
    for (const key of ['fin_maker', 'hr', 'staff']) {
      expect(lossesOf(cellsOf(PROD[key].cells), moved(key)), key).toEqual([])
    }
  })

  // 2026-10-29 (the claim process's PR ③): Claim & approve in every staff view — the department's requests read and
  // approved, at the holder's department; nobody's cells tick it until a template holds Claims at Dept.
  it('gives every staff view a Claim & approve at Dept', () => {
    for (const view of ['hr', 'fin', 'mkt', 'dept']) {
      const t = PERMISSION_TABS.find(x => x.id === `${view}.claims_approve`)!
      expect([t.label, t.reach], view).toEqual(['Claim & approve', 'dept'])
      expect(t.opens).toEqual({ view: ['claims.view'], approve: ['claims.approve'] })
    }
    for (const key of ['ultimate', 'full', 'fin_maker', 'hr', 'staff']) {
      expect([...moved(key)].filter(g => g.includes('claims_approve')), key).toEqual([])
    }
  })

  // The migration that gave HR · Payroll's stored ticks the HR view's Claim (20261029180000): the cells it holds, none more.
  it('HR · Payroll’s stored Claim ticks stand for cells it already holds', () => {
    const sql = readFileSync(resolve(process.cwd(), 'supabase/migrations/20261029180000_payment_requests.sql'), 'utf8')
    const block = /SELECT t\.id, 'hr\.my_claims', a\s+FROM public\.permission_templates t, unnest\(ARRAY\[([^\]]*)\]\) a\s+WHERE t\.key = 'hr'/.exec(sql)
    expect(block).not.toBeNull()
    const ticks = [...block![1].matchAll(/'(\w+)'/g)].map(m => grantOf('hr.my_claims', m[1] as never))
    expect(gainsOf(cellsOf(PROD.hr.cells), ticks)).toEqual([])
  })

  it('reads a stored box back, and refuses one that does not exist', () => {
    expect(parseGrant('hr.payroll.edit')?.tab.label).toBe('Payroll')
    expect(parseGrant('hr.overview.create')).toBeNull()
    expect(parseGrant('nope.view')).toBeNull()
    expect(hasBox(PERMISSION_TABS.find(t => t.id === 'hr.director_pool')!, 'approve')).toBe(false)
  })

  it('derives the cells underneath: the user’s merges, the widest reach', () => {
    expect([...cellsFromTabs(['fin.payments.view', 'fin.payments.approve', 'dept.my_claims.create', 'pri.claims.create'])].sort()).toEqual([
      ['claims.create', 'all'], ['treasury.approve', 'all'], ['treasury.export', 'all'], ['treasury.view', 'all'], ['treasury.void', 'all'],
    ])
    expect(cellsFromTabs(['dept.my_claims.view']).get('claims.view')).toBe('own')
  })
})

describe('moving the templates onto tabs loses nothing', () => {
  it.each(Object.keys(PROD))('%s keeps every cell it held', key => {
    expect(lossesOf(held(key), moved(key))).toEqual([])
  })

  // What a template gains when it is next saved — the cells its ticks write that it did not store:
  // the user's merges only (point 2: export with view, void with approve, manage with edit).
  it('gains only the merges the user chose', () => {
    const gains = Object.fromEntries(Object.keys(PROD).map(k => [k, gainsOf(cellsOf(PROD[k].cells), moved(k))]))
    expect(gains).toEqual({
      director: ['dept_reports.export:all', 'treasury.void:all', 'venture_pool.export:all'],
      fin_checker: ['dept_pool.export:all', 'treasury.void:all'],
      fin_maker: ['billing.export:all', 'treasury.export:all', 'venture_pool.export:all'],
      full: [],
      hr: ['revenue.export:all', 'team.manage:all'],
      mkt_manager: [],
      mkt_staff: [],
      office: [],
      revenue_director: [],
      revenue_team: [],
      staff: [],
      ultimate: [],
    })
  })

  // A stored cell that opened nothing (its pages were held back) is not carried over.
  it('drops only cells that opened nothing', () => {
    const drops = Object.fromEntries(Object.keys(PROD).map(k => [k, lossesOf(cellsOf(PROD[k].cells), moved(k))]).filter(([, d]) => d.length))
    expect(drops).toEqual({ office: ['reports.view:all'] })
  })

  it('puts each template in the views its pages are in — the company-wide ones out of the Department view', () => {
    // Full access holds Lead View whole (mig 20261016300000).
    expect(views(moved('full'))).toEqual(['hr', 'fin', 'pri', 'mkt', 'rev', 'lead'])
    // Marketing's two templates (2026-10-23): worked out from their cells, Staff · Basic's claims and rooms tick the
    // Department view's tabs beside Marketing's (one reach, side by side) — so the migration stores their ticks.
    expect(views(moved('mkt_staff'))).toEqual(['dept', 'mkt'])
    expect(views(moved('fin_maker'))).toEqual(['fin', 'dept'])
    expect(views(moved('staff'))).toEqual(['dept'])
    expect(views(moved('hr'))).toEqual(['hr', 'dept'])
    expect(views(moved('revenue_team'))).toEqual(['rev'])
    // Every portal template books a room (round 2) — Staff · Basic from its own view, the Department view.
    expect([...moved('staff')].sort()).toEqual([
      'dept.meeting_rooms.create', 'dept.meeting_rooms.view', 'dept.my_claims.create', 'dept.my_claims.edit', 'dept.my_claims.view', 'dept.overview.view',
    ])
  })
})

describe('Marketing’s two templates keep their ticks (migs 20261023214000, 20261227203000)', () => {
  // The rows the migrations store for each, read off the migrations themselves.
  const sql = ['20261023214000_marketing_permission.sql', '20261227203000_marketing_performance_for_all.sql'].map(f => readFileSync(resolve(process.cwd(), 'supabase/migrations', f), 'utf8')).join('\n')
  const stored = (key: string) => new Set([...sql.matchAll(new RegExp(`\\('${key}', '(mkt\\.\\w+)', '(\\w+)'\\)`, 'g'))].map(m => grantOf(m[1], m[2] as never)))

  it.each(['mkt_manager', 'mkt_staff'])('%s: Marketing’s view only — every cell it holds, none more', key => {
    const ticks = stored(key)
    expect(ticks.size).toBeGreaterThan(0)
    expect(views(ticks)).toEqual(['mkt'])
    expect(lossesOf(cellsOf(PROD[key].cells), ticks)).toEqual([])
    expect(gainsOf(cellsOf(PROD[key].cells), ticks)).toEqual([])
    // …and they are what the cells give in Marketing's view.
    expect([...ticks].sort()).toEqual([...moved(key)].filter(g => g.startsWith('mkt.')).sort())
  })

  it('the manager tracks; the staff does not', () => {
    expect(stored('mkt_manager').has('mkt.tracking.view')).toBe(true)
    expect(stored('mkt_staff').has('mkt.tracking.view')).toBe(false)
  })

  // 27 Dec 2026, the user: "只要是 marketing 的人都可以看到完，除非我关掉".
  it('everybody has Performance, each page a box of its own — which opens none of the managers’ tools', () => {
    const pages = PERMISSION_TABS.filter(t => t.id.startsWith('mkt.perf_'))
    expect(pages.map(t => t.label)).toEqual(['Performance · Overview', 'Performance · Ads', 'Performance · Products', 'Performance · Social Media'])
    for (const key of ['mkt_manager', 'mkt_staff']) for (const t of pages) expect(stored(key).has(grantOf(t.id, 'view')), `${key} ${t.id}`).toBe(true)
    expect([...cellsFromTabs(pages.map(t => grantOf(t.id, 'view')))]).toEqual([['marketing.view', 'all']])
  })
})

it('counts a view the way the rail does', () => {
  // Sixteen Revenue app tabs since 2026-10-11 (the rest of Profile: My honours, My brand weeks, Commission scheme); seventeen
  // since 2026-10-20 (IT requests — the desk of IT support); twenty-one since 2026-11-27 (Insight · Commission ratio).
  expect(viewCount('rev', new Set([grantOf('rev.today', 'view'), grantOf('rev.quote', 'create')]))).toEqual({ seen: 1, of: 21 })
})

describe('what the Permissions tab and a person’s window work with', () => {
  it('ticks a box with its View, and taking View away takes the tab', () => {
    const on = toggleBox(new Set(), 'fin.payments', 'approve')
    expect([...on].sort()).toEqual(['fin.payments.approve', 'fin.payments.view'])
    expect([...toggleBox(on, 'fin.payments', 'view')]).toEqual([])
    expect([...toggleBox(new Set(), 'hr.overview', 'create')]).toEqual([])
  })

  it('“all” ticks every box a tab has, and again none', () => {
    const all = toggleRow(new Set(), 'hr.director_pool')
    expect([...all].sort()).toEqual(['hr.director_pool.edit', 'hr.director_pool.view'])
    expect(toggleRow(all, 'hr.director_pool').size).toBe(0)
  })

  it('writes the cells the ticks stand for, the database’s way', () => {
    expect(cellRows(['dept.my_claims.view', 'dept.my_claims.create'])).toEqual([
      { function_key: 'claims', action: 'create', scope: 'own' },
      { function_key: 'claims', action: 'view', scope: 'own' },
    ])
  })

  it('a template shows the ticks it stored, else the ones its cells give', () => {
    const stored = templateTicks({ grants: {}, sensitive: [], baseRole: 'staff', tabs: ['dept.my_claims.view', 'nope.view'] }, CELL_KEYS)
    expect([...stored]).toEqual(['dept.my_claims.view'])
    const t = PROD.staff
    expect(templateTicks({ grants: grantsOf(t.cells), sensitive: t.sensitive, baseRole: t.baseRole, tabs: null }, CELL_KEYS)).toEqual(moved('staff'))
  })

  it('lays a person’s boxes over the title, and writes only the cells that differ', () => {
    const base = moved('fin_maker')
    // carrie on production: void on invoices, held back from Reconciliation.
    const ticks = personTicks(base, [
      { tab: 'fin.invoice', action: 'approve', granted: true },
      { tab: 'fin.reconciliation', action: 'view', granted: false }, { tab: 'fin.reconciliation', action: 'create', granted: false }, { tab: 'fin.reconciliation', action: 'edit', granted: false },
      { tab: 'fin.journal_entries', action: 'view', granted: false }, { tab: 'fin.journal_entries', action: 'create', granted: false }, { tab: 'fin.journal_entries', action: 'edit', granted: false },
    ])
    expect(boxesOf(base, ticks)).toHaveLength(7)
    expect(personCellRows(cellsOf(PROD.fin_maker.cells), ticks)).toEqual([
      { function_key: 'billing', action: 'export', scope: 'all' },
      { function_key: 'billing', action: 'void', scope: 'all' },
      { function_key: 'reconciliation', action: 'create', scope: null },
      { function_key: 'reconciliation', action: 'edit', scope: null },
      { function_key: 'reconciliation', action: 'view', scope: null },
      { function_key: 'treasury', action: 'export', scope: 'all' },
      { function_key: 'venture_pool', action: 'export', scope: 'all' },
    ])
    expect(sameTicks(personTicks(base, []), base)).toBe(true)
  })

  it('a box whose tab they cannot View is not theirs', () => {
    const ticks = personTicks(new Set(['dept.overview.view']), [{ tab: 'fin.invoice', action: 'approve', granted: true }])
    expect([...ticks]).toEqual(['dept.overview.view'])
  })
})

// carrie on production (2026-10-11): Finance · Maker, with six cells of her own from before tabs.
const CARRIE: PersonCells = {
  'billing.export': 'all', 'billing.void': 'all', 'treasury.export': 'all',
  'reconciliation.create': 'none', 'reconciliation.edit': 'none', 'reconciliation.view': 'none',
}
const record = (key: string, tabs: string[] | null = null) => ({ grants: grantsOf(PROD[key].cells), sensitive: PROD[key].sensitive, baseRole: PROD[key].baseRole, tabs })
const theirs = (key: string, cells: PersonCells, boxes: Parameters<typeof personTicks>[1] = []) => ticksOfPerson(record(key), { boxes, cells }, CELL_KEYS)
const savedAs = (ticks: Set<string>) => ({ ticks, cells: cellsFromTabs(ticks) })

describe('a person’s own boxes follow their template', () => {
  it('reads a person’s ticks: their boxes over the title, else what their own cells give, else the title’s', () => {
    expect(theirs('staff', {})).toEqual(moved('staff'))
    expect(theirs('staff', {}, [{ tab: 'dept.my_claims', action: 'edit', granted: false }]).has('dept.my_claims.edit')).toBe(false)
    // carrie’s cells: void on billing (both of its tabs’ Approve), held back from Reconciliation and Journal Entries.
    expect(boxesOf(moved('fin_maker'), theirs('fin_maker', CARRIE))).toEqual([
      { tab: 'fin.billing_allocator', action: 'approve', granted: true },
      { tab: 'fin.invoice', action: 'approve', granted: true },
      { tab: 'fin.journal_entries', action: 'create', granted: false },
      { tab: 'fin.journal_entries', action: 'edit', granted: false },
      { tab: 'fin.journal_entries', action: 'view', granted: false },
      { tab: 'fin.reconciliation', action: 'create', granted: false },
      { tab: 'fin.reconciliation', action: 'edit', granted: false },
      { tab: 'fin.reconciliation', action: 'view', granted: false },
    ])
  })

  it('her template’s first save on tabs: her boxes kept, her cells only what the template no longer gives', () => {
    const before = moved('fin_maker')
    const again = reapplied(before, theirs('fin_maker', CARRIE), savedAs(before))
    expect(again.tabs).toHaveLength(8)
    // The exports are the template’s own now (the user’s merge), so they are no longer hers.
    expect(again.cells).toEqual([
      { function_key: 'billing', action: 'void', scope: 'all' },
      { function_key: 'reconciliation', action: 'create', scope: null },
      { function_key: 'reconciliation', action: 'edit', scope: null },
      { function_key: 'reconciliation', action: 'view', scope: null },
    ])
    // And she loses none of the cells she held.
    const held = new Map([...cellsOf(PROD.fin_maker.cells)].filter(([c]) => !c.startsWith('reconciliation.')))
    for (const c of ['billing.export', 'billing.void', 'treasury.export']) held.set(c, 'all')
    expect(lossesOf(held, personTicks(before, again.tabs))).toEqual([])
  })

  it('a box held back from one tab does not hold back what the template later gives through another', () => {
    const before = moved('staff')
    const mine = personTicks(before, [{ tab: 'dept.my_claims', action: 'edit', granted: false }])
    expect(personCellRows(cellsOf(PROD.staff.cells), mine)).toEqual([{ function_key: 'claims', action: 'edit', scope: null }])
    // Later the template edits everybody’s claims (Principal › Claims · Edit): their old ✕ would have closed it.
    const after = new Set([...before, 'pri.overview.view', 'pri.claims.view', 'pri.claims.edit'])
    expect(reapplied(before, mine, savedAs(after))).toEqual({ tabs: [{ tab: 'dept.my_claims', action: 'edit', granted: false }], cells: [] })
  })

  it('a cell given with an old tick does not outlive it', () => {
    const before = moved('fin_maker')
    const mine = personTicks(before, [{ tab: 'fin.invoice', action: 'approve', granted: true }])
    // The template stops showing Invoice at all: Approve on it goes with it, and billing.void with that.
    const after = new Set([...before].filter(g => !g.startsWith('fin.invoice.') && !g.startsWith('fin.billing_allocator.')))
    expect(reapplied(before, mine, savedAs(after))).toEqual({ tabs: [], cells: [] })
  })

  it('says when their stored cells are not what their boxes give over today’s template', () => {
    const base = moved('staff')
    const mine = personTicks(base, [{ tab: 'dept.my_claims', action: 'edit', granted: false }])
    expect(cellsOutOfStep(cellsOf(PROD.staff.cells), mine, { 'claims.edit': 'none' })).toBe(false)
    expect(cellsOutOfStep(cellsOf(PROD.staff.cells), mine, {})).toBe(true)
    expect(cellsOutOfStep(cellsOf(PROD.staff.cells), mine, { 'claims.edit': 'own' })).toBe(true)
  })
})

// 2026-10-11 — the user: a Select all to tick, "+ New template" as a window (a name and the views it
// can see), and — a note they passed on — a ticked tab whose page would not open says why.
describe('Select all, the New template window and the boxes that open nothing yet', () => {
  const rev = (ids: string[]) => new Set(ids.map(id => `rev.${id}`))

  it('Select all over a column ticks that box on every tab that has it, View with it — again, none', () => {
    const none = new Set<string>()
    expect(columnTally(none, 'rev', 'create')).toEqual({ tally: 'none', boxes: 5 })
    const creates = toggleColumn(none, 'rev', 'create')
    expect([...creates].sort()).toEqual([...rev(['quote.create', 'quote.view', 'requests.create', 'requests.view', 'rooms.create', 'rooms.view', 'track.create', 'track.view', 'training.create', 'training.view'])].sort())
    expect(columnTally(creates, 'rev', 'create').tally).toBe('all')
    expect(columnTally(creates, 'rev', 'view').tally).toBe('some')
    // All ticked: the click unticks the column, and only it.
    expect([...toggleColumn(creates, 'rev', 'create')].sort()).toEqual([...rev(['quote.view', 'requests.view', 'rooms.view', 'track.view', 'training.view'])].sort())
    // Unticking View takes each tab with it.
    expect(toggleColumn(toggleColumn(creates, 'rev', 'view'), 'rev', 'view').size).toBe(0)
    // The Revenue app has no Approve box at all.
    expect(columnTally(none, 'rev', 'approve')).toEqual({ tally: 'none', boxes: 0 })
    expect(toggleColumn(none, 'rev', 'approve').size).toBe(0)
  })

  it('Select all over the view ticks every box it has — again, none — and leaves the other views alone', () => {
    const other = new Set(['hr.payroll.view'])
    const every = toggleView(other, 'dept')
    expect(viewTally(every, 'dept')).toBe('all')
    expect(viewCount('dept', every)).toEqual({ seen: 4, of: 4 })
    expect(every.has('dept.my_claims.edit')).toBe(true)
    expect(every.has('hr.payroll.view')).toBe(true)
    expect([...toggleView(every, 'dept')]).toEqual(['hr.payroll.view'])
    expect(viewTally(new Set(['dept.overview.view']), 'dept')).toBe('some')
  })

  it('a new template’s ticks: View on every tab of the views picked, nothing else', () => {
    const ticks = viewTicks(['dept', 'rev'])
    expect(ticks.size).toBe(tabsOfView('dept').length + tabsOfView('rev').length)
    expect([...ticks].every(g => g.endsWith('.view'))).toBe(true)
    expect(viewCount('hr', ticks).seen).toBe(0)
    expect(appOnly(['rev'])).toBe(true)
    expect(appOnly(['rev', 'dept'])).toBe(false)
    expect(appOnly([])).toBe(false)
    expect(isTabView('fin')).toBe(true)
    expect(isTabView('nope')).toBe(false)
  })

  it('says why a ticked tab would not open — or nothing, when it does', () => {
    const held = (ticks: string[], sensitive: SensitiveField[], baseRole = 'staff') =>
      Object.fromEntries(heldTabs(new Set(ticks), sensitive, baseRole, CELL_KEYS))
    // Pay pages want Salary amounts.
    expect(held(['hr.payroll.view'], [])).toEqual({ 'hr.payroll': 'Not open yet — it shows pay: tick Salary amounts' })
    expect(held(['hr.payroll.view'], ['salary'])).toEqual({})
    // The ledgers want a treasury tab's View.
    expect(held(['fin.invoice.view'], [])).toEqual({ 'fin.invoice': 'Not open yet — it needs the View of a treasury tab too (Payments, Receipt, Fund IN …)' })
    expect(held(['fin.invoice.view', 'fin.payments.view'], [])).toEqual({})
    // The Principal's own pages open for a tick, whatever the template's kind (2026-10-16, mig 20261016210000:
    // no key waits for the kind — the owner: "Edit Permission 的优先级是高于 Title 和 Template 的").
    expect(held(['pri.settings.view'], [])).toEqual({})
    expect(held(['pri.settings.view'], [], 'principal')).toEqual({})
    // A Revenue app account opens no portal page — said before the salary, which would not help.
    expect(held(['hr.payroll.view', 'rev.today.view'], [], 'revenue_member')).toEqual({ 'hr.payroll': 'Does not open — a Revenue app account opens only the Revenue app' })
    // A box that is not ticked: Member Services opens with its Edit, Permissions with People Management's View.
    expect(held(['hr.member_services.view'], [])).toEqual({ 'hr.member_services': 'Not open yet — its page opens with its Edit box ticked too' })
    expect(held(['hr.member_services.view', 'hr.member_services.edit'], [])).toEqual({})
    expect(held(['hr.permissions.view'], ['salary'])).toEqual({ 'hr.permissions': 'Not open yet — its page opens with People Management · View ticked too' })
    // The Quote's catalogue is read with the key its Create gives.
    expect(held(['rev.quote.view'], [], 'revenue_member')).toEqual({ 'rev.quote': 'Not open yet — its page opens with its Create box ticked too' })
    expect(held(['rev.quote.view', 'rev.requests.view', 'rev.requests.create'], [], 'revenue_member')).toEqual({})
    // …but the Principal opens the Revenue app as the Principal, with no member keys.
    expect(held(['rev.quote.view'], [], 'principal')).toEqual({})
    // HR's Audit Log shows the changes of what else is open.
    expect(held(['hr.audit_log.view'], [])).toEqual({ 'hr.audit_log': 'Not open yet — it shows the changes of what its other boxes open, and none of them is ticked' })
    expect(held(['hr.audit_log.view', 'hr.documentation.view'], [])).toEqual({})
    // The CRM's Control panel opens with CRM · View at All, not a key; the Overview with nothing.
    expect(held(['rev.crm_team.view', 'dept.overview.view'], [], 'revenue_member')).toEqual({})
    // People Management opens through the directory without the Salary tick.
    expect(held(['hr.people.view', 'hr.hierarchy.view'], [])).toEqual({})
  })

  it('every template as production holds it opens every tab its ticks show (worked out from its cells)', () => {
    for (const key of Object.keys(PROD)) {
      expect(Object.fromEntries(heldTabs(moved(key), PROD[key].sensitive, PROD[key].baseRole, CELL_KEYS)), key).toEqual({})
    }
  })
})
