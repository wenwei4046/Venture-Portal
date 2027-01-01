import { describe, expect, it } from 'vitest'
import { calledName, foldNotices, mktNoticesFromRow, mktSearchFromRow, mktShellFromRow, noticeAge, noticeWords, titleWords, type MktNotice } from './shell'
import { DEFAULT_LOOK, lookFromCookie, lookToCookie, lookWords } from './look'
import { mktFinancePage, mktFramedPage, mktNavActive, mktNavRows, mktNewPage, mktOwnPage, mktTaskPage, mktTitle } from './nav'
import { isMarketingView } from '../marketing-view'
import { opensPage, userTabs, type PageRoute } from '../page-tabs'

describe("Marketing's shell", () => {
  it('reads mkt_shell() and draws nothing for what it leaves out', () => {
    const s = mktShellFromRow({
      today: '2026-10-22',
      me: { id: 'a', full: 'Sia Josiah', title: 'MARKETING MANAGER', team: 'manager' },
      subs: [
        { id: '1', code: 'CAR', name: 'Carres', dot: 'oklch(0.70 0.12 235)', emoji: '🛋️', count: 0 },
        { id: '2', code: '2990', name: '2990', count: 2 },
        { id: '3', code: 'HK', name: 'Hookka', count: '1' },
        { code: 'BAD' },
      ],
      counts: { myspace: 3, calendar: 1, projects: -2 },
      notices: 4,
    })
    expect(s.me).toMatchObject({ first: 'Sia', team: 'manager', role: null })
    expect(s.subs.map(x => x.code)).toEqual(['CAR', '2990', 'HK'])
    expect(s.counts).toEqual({ myspace: 3, calendar: 1, projects: 0, tracking: 0, claims: 0, product: 0 })
    expect(mktShellFromRow(null).subs).toEqual([])
  })

  it('reads the bell and the search', () => {
    expect(mktNoticesFromRow([{ id: 'n1', title: 'On the plan', at: '2026-10-22T02:00:00Z', read: false, ref: 'p1' }, { title: 'no id' }]))
      .toEqual([{ id: 'n1', title: 'On the plan', body: '', ref: 'p1', at: '2026-10-22T02:00:00Z', read: false, type: null, refKind: 'mkt_project' }])
    expect(mktSearchFromRow({ projects: [{ trackId: 'MKT-CAR-2610-001', title: 'Year-End' }], people: [{ id: 'u', first: 'Mei' }] }))
      .toEqual({ projects: [{ trackId: 'MKT-CAR-2610-001', title: 'Year-End', kind: '', status: '', sub: null }], people: [{ id: 'u', first: 'Mei', full: '', title: null, team: null }] })
    const now = new Date('2026-10-22T10:00:00Z')
    expect(noticeAge('2026-10-22T08:00:00Z', now)).toBe('2h ago')
    expect(noticeAge('2026-10-22T09:59:30Z', now)).toBe('now')
    expect(noticeAge('2026-10-20T10:00:00Z', now)).toBe('2d ago')
    expect(noticeAge('2026-09-01T10:00:00Z', now)).toBe('1 Sep')
  })

  it('keeps Appearance in a cookie, field by field', () => {
    expect(lookFromCookie(lookToCookie({ size: 'XL', font: 'IBM Plex', density: 'compact' }))).toEqual({ size: 'XL', font: 'IBM Plex', density: 'compact' })
    // As document.cookie holds it (encoded) and as the server reads it (decoded).
    expect(lookFromCookie(encodeURIComponent(lookToCookie({ size: 'S', font: 'Nunito', density: 'comfortable' })))).toMatchObject({ size: 'S', font: 'Nunito' })
    expect(lookFromCookie('{"size":"XXL","font":"Comic","density":"compact"}')).toEqual({ ...DEFAULT_LOOK, density: 'compact' })
    expect(lookFromCookie('not json')).toEqual(DEFAULT_LOOK)
    expect([lookWords(DEFAULT_LOOK), lookWords({ size: 'XL', font: 'IBM Plex', density: 'compact' })]).toEqual(['Inter, medium', 'IBM Plex Sans, extra large'])
  })

  // 2026-12-26 — Marketing View v2: the menu's own order; a page the design does not draw has no row (the user's answer 3).
  const PERF = ['mkt.perf_overview.view', 'mkt.perf_ads.view', 'mkt.perf_products.view', 'mkt.perf_social.view']
  const STAFF = ['mkt.overview.view', 'mkt.calendar.view', 'mkt.projects.view', ...PERF, 'mkt.my_claims.view', 'mkt.meeting_rooms.view']
  const MANAGER = [...STAFF, 'mkt.tracking.view', 'mkt.pool.view']
  const keys = (tabs: string[] | undefined) => mktNavRows(tabs).flatMap(r => (r.subs ? [r.key, ...r.subs.map(x => `${r.key} › ${x.key}`)] : [r.key]))

  it('lists the rows the viewer’s tabs open: Performance is everybody’s, the managers’ pages are not', () => {
    const everybody = ['myspace', 'work', 'calendar', 'claims', 'performance', 'performance › over', 'performance › ads', 'performance › goods', 'performance › social', 'library', 'product']
    expect(keys(MANAGER)).toEqual([...everybody, 'tracking', 'builder', 'showroom', 'billing', 'pool'])
    expect(keys(STAFF)).toEqual(everybody)
    expect(keys(['mkt.overview.view'])).toEqual(['myspace'])
    // Marketing's own pool is a box of its own (2026-10-28): the managers' pages do not bring it.
    expect(keys(MANAGER.filter(t => t !== 'mkt.pool.view'))).not.toContain('pool')
    expect(mktNavRows(MANAGER).filter(r => r.gap).map(r => r.key)).toEqual(['tracking'])
  })

  // 27 Dec 2026, the user: "我在 permission 那边也可以关掉一些人，控制谁可以看、谁不可以看".
  it('a page of Performance goes with its box, taken off a title or one person; with the last of them the row above goes too', () => {
    const perf = (tabs: string[]) => keys(tabs).filter(k => k.startsWith('performance'))
    expect(perf(STAFF.filter(t => t !== 'mkt.perf_ads.view'))).toEqual(['performance', 'performance › over', 'performance › goods', 'performance › social'])
    expect(perf(STAFF.filter(t => !PERF.includes(t)))).toEqual([])
    // As the portal is drawn for a person viewed as: their title's ticks, their own over them.
    const as = (...off: string[]) => userTabs({ ticks: STAFF, boxes: off.map(tab => ({ tab, action: 'view' as const, granted: false })), cells: false }, undefined, [])
    expect(perf(as('mkt.perf_overview', 'mkt.perf_products'))).toEqual(['performance', 'performance › ads', 'performance › social'])
    expect(['/marketing/performance', '/marketing/performance/ads', '/marketing/performance/products', '/marketing/performance/social', '/marketing/analysis'].map(p => opensPage(as('mkt.perf_products'), p as PageRoute)))
      .toEqual([true, true, false, true, false])
    // Taking Projects or the managers' tools off takes none of it, and giving it gives none of them.
    expect(perf(STAFF.filter(t => t !== 'mkt.projects.view'))).toHaveLength(5)
    expect(opensPage(PERF, '/marketing/billing') || opensPage(PERF, '/marketing/tracking') || opensPage(PERF, '/marketing/workflows')).toBe(false)
  })

  it('Claim carries what waits for the viewer’s yes, for whoever approves claims', () => {
    const claim = (tabs: string[]) => mktNavRows(tabs).find(r => r.key === 'claims')!
    expect([claim(STAFF).label, claim(STAFF).count]).toEqual(['Claim', undefined])
    expect([claim([...STAFF, 'mkt.claims_approve.view']).label, claim([...STAFF, 'mkt.claims_approve.view']).count?.key]).toEqual(['Claim', 'claims'])
  })

  // 2026-12-27 — the user: "Principal 看 Marketing view 时 menu 没有 Claim". The Principal's tick for it is its own view's (pri.claims), which the
  // lens leaves out of the rows: Claim is one page for every view, so its row asks every tab of the account.
  it('Claim stands for whoever’s tabs open it, in whichever view they are ticked', () => {
    const lens = MANAGER.filter(t => t !== 'mkt.my_claims.view')
    const has = (all: string[]) => mktNavRows(lens, all).some(r => r.key === 'claims')
    expect([has(lens), has([...lens, 'pri.claims.view']), has([...lens, 'pri.approvals.view'])]).toEqual([false, true, false])
    // Nothing else comes with it from another view.
    expect(mktNavRows(lens, [...lens, 'pri.claims.view', 'fin.payments.view']).filter(r => r.key !== 'claims')).toEqual(mktNavRows(lens))
  })

  it('draws the Pool on Finance’s sheet, as Dept Pool draws it — Marketing’s pages on its own card', () => {
    expect(['/marketing', '/marketing/billing', '/marketing/projects/TSK-1', '/marketing/performance/products'].map(mktOwnPage)).toEqual([true, true, true, true])
    expect(['/marketing/pool', '/marketing/pool?view=pnl', '/claims', '/admin/rooms', '/marketing-x'].map(mktOwnPage)).toEqual([false, false, false, false, false])
    expect(['/marketing/pool', '/marketing/pool/export', '/marketing/billing', '/claims'].map(mktFinancePage)).toEqual([true, true, false, false])
  })

  it('gives the pages of the new look the whole place, My Space by its own address alone', () => {
    expect(['/marketing', '/marketing?home=1', '/marketing/projects', '/marketing/projects/TSK-1'].map(mktFramedPage)).toEqual([true, true, true, true])
    expect(['/marketing/chat-review', '/marketing/pool', '/admin/rooms', '/marketing-x'].map(mktFramedPage)).toEqual([false, false, false, false])
  })

  it('My Space counts what is given to one and not accepted; the chat review leads back to its Home', () => {
    expect(mktNavRows(STAFF).find(r => r.key === 'myspace')?.count).toEqual({ key: 'myspace', word: 'to accept' })
    expect(mktTitle('/marketing/chat-review', null).back).toEqual({ href: '/marketing?home=1', label: 'My Space' })
  })

  it('lights the row a page is under, a page with no row the one it is reached from', () => {
    const lit = (path: string, q = '') => mktNavActive(path, new URLSearchParams(q))
    expect([lit('/marketing'), lit('/marketing/chat-review')]).toEqual(['myspace', 'myspace'])
    expect(['/marketing/projects', '/marketing/projects/TSK-CAR-2610-001', '/marketing/new', '/marketing/subsidiaries/car', '/marketing/tasks', '/marketing/meeting-minutes'].map(p => lit(p))).toEqual(Array(6).fill('work'))
    expect([lit('/marketing/performance'), lit('/marketing/performance/ads', 'view=list'), lit('/marketing/performance/products', 'brand=2990'), lit('/marketing/performance/social'), lit('/marketing/performance', 'show=ads&m=2026-12')]).toEqual(['over', 'ads', 'goods', 'social', 'ads'])
    expect(['/marketing/workflows', '/marketing/products', '/marketing/minutes'].map(p => lit(p))).toEqual(Array(3).fill('builder'))
    expect([lit('/marketing/calendar'), lit('/marketing/library', 'co=CAR'), lit('/marketing/tracking'), lit('/marketing/replace'), lit('/marketing/billing'), lit('/marketing/pool', 'view=pnl'), lit('/claims')])
      .toEqual(['calendar', 'library', 'tracking', 'tracking', 'billing', 'pool', 'claims'])
    // Product (2026-12-27, note 15) is no part of the Builder's products: an address apart.
    expect([lit('/marketing/product', 'brand=2990&model=2392'), lit('/marketing/products', 'p=x'), mktFramedPage('/marketing/product'), mktFramedPage('/marketing/products'), mktFramedPage('/marketing/producty')]).toEqual(['product', 'builder', true, true, false])
    expect([lit('/marketing/showroom'), lit('/marketing/ideas'), lit('/it-support'), lit('/admin/rooms')]).toEqual(['showroom', null, null, null])
  })

  it('names every page in its bar, the way back for one opened from another', () => {
    const says = (path: string, q = '') => mktTitle(path, new URLSearchParams(q))
    expect(says('/marketing').title).toBe('My Space')
    expect(says('/marketing/projects')).toEqual({ title: 'Work List' })
    // A task's own page is called by the list it was opened from, and leads back there (MktShell, frame/Loading).
    expect(['/marketing/projects/TSK-CAR-2612-001', '/marketing/projects', '/marketing/projects-x'].map(mktTaskPage)).toEqual([true, false, false])
    // A campaign's page is as a task's (2026-12-27, note 10); New Campaign's address is a window over the Work List, and so is New Task's.
    const camps = ['/marketing/campaigns/CMP-CAR-2612-001', '/marketing/campaigns/new', '/marketing/campaigns/new?company=CAR']
    expect([camps.map(mktTaskPage), camps.map(mktNewPage), camps.map(mktFramedPage), camps.map(p => says(p).title), camps.map(p => mktNavActive(p, null))])
      .toEqual([[true, false, false], [false, true, true], [true, true, true], Array(3).fill('Work List'), Array(3).fill('work')])
    expect([says('/marketing/new', 'sub=CAR'), mktNewPage('/marketing/new'), mktFramedPage('/marketing/new')]).toEqual([{ title: 'Work List' }, true, true])
    expect(['', '/ads', '/products', '/social'].map(x => says(`/marketing/performance${x}`).title)).toEqual(['Performance Overview', 'Ads Performance', 'Products Performance', 'Social Media Performance'])
    expect(says('/marketing/product', 'brand=carres')).toEqual({ title: 'Product' })
    expect(says('/marketing/products', 'p=x').tabs?.map(t => t.name)).toEqual(['Workflow', 'Product', 'Minutes'])
    expect(['/marketing/tasks', '/marketing/meeting-minutes', '/marketing/tracking', '/marketing/billing', '/marketing/pool', '/claims', '/admin/documents', '/it-support', '/admin/rooms'].map(p => says(p).title))
      .toEqual(['Work List', 'Work List', 'Tracking Dashboard', 'Billing', 'Pool', 'Claim', 'My documents', 'IT support', 'Meeting Rooms'])
  })

  // The bell in the design's words: who, what they did, what it is about — no emoji, no Track ID.
  it('says a notice as who did what, or by its sign when nobody is named', () => {
    const say = (title: string, body = '', type: string | null = null, refKind: MktNotice['refKind'] = 'mkt_project') => noticeWords({ title, body, type, refKind })
    expect(say('JOSIAH submitted First draft v1 for your approval', 'TSK-CAR-2612-001 · Testing 1', 'review')).toMatchObject({ who: 'Josiah', did: 'submitted First draft v1 for your approval', what: 'Testing 1', icon: 'stamp' })
    expect(say('Kelvin Tan (PIC) approved Design', 'MKT-CAR-2612-003-D02 · Image post 2/4', 'pic_approved')).toMatchObject({ who: 'Kelvin Tan', did: '(PIC) approved Design', what: 'Image post 2/4' })
    expect(say('KHO WEI JIE nudged you: Design', '', 'nudge').who).toBe('Kho Wei Jie')
    expect(say('Mei finished the minutes', 'CNY kickoff · you can sign them', 'minutes_sign')).toEqual({ who: 'Mei', did: 'finished the minutes', what: 'CNY kickoff · you can sign them', icon: 'sign', tone: 'plain' })
    expect(say('ALI added you to the minutes', '', 'minutes_sign')).toMatchObject({ who: 'Ali', did: 'added you to the minutes' })
    expect(say('Carres accepted QT-2611-001', 'RM 4,500', 'accepted', 'mkt_quote')).toMatchObject({ who: 'Carres', did: 'accepted QT-2611-001', what: 'RM 4,500' })
    // The user, 27 December 2026: "这个 publish 谁都可以，但是要放一个通知给 manager 和 assistant manager，让他们知道."
    expect(say('MEI published 2392', 'Series Signature → Beyond · RM 2,990 → 3,990', 'published', 'mkt_product')).toEqual({ who: 'Mei', did: 'published 2392', what: 'Series Signature → Beyond · RM 2,990 → 3,990', icon: 'sofa', tone: 'done' })
    expect(mktNoticesFromRow([{ id: 'n', title: 'MEI published 2392', body: 'Beyond · RM 3,990', ref: '2990:x', refKind: 'mkt_product', at: '', read: false, data: { type: 'published' } }])[0].refKind).toBe('mkt_product')
    expect(say('⏰ First draft is 11d overdue', 'TSK-2990-2612-001 · The Conts Sales Kit Design', 'overdue')).toEqual({ who: null, did: 'First draft is 11d overdue', what: 'The Conts Sales Kit Design', icon: 'late', tone: 'late' })
    // Loo, 28 Dec 2026 (B9): "通知里名字写两次." Those already sent carry it in both lines; a new one says it once.
    for (const title of ['🏁 Done: Raya visual', '🏁 Done']) expect(say(title, 'TSK-CAR-2612-004 · Raya visual', 'done')).toEqual({ who: null, did: 'Done', what: 'Raya visual', icon: 'check', tone: 'done' })
    expect(say('MEI gave you a sub-task: Thumbnail', 'TSK-CAR-2612-001-S1 · Raya visual', 'subtask')).toMatchObject({ who: 'Mei', did: 'gave you a sub-task: Thumbnail', what: 'Raya visual' })
    expect(say('Changes requested on Design', '"Logo too small"', 'changes')).toMatchObject({ who: null, did: 'Changes requested on Design', what: '"Logo too small"', icon: 'back' })
    expect(say('Your turn: Edit, due 28 Dec', 'TSK-CAR-2612-014 · CNY reels', 'open')).toMatchObject({ who: null, icon: 'task' })
    expect(say('MEI’s claim needs you', 'RM 186.40', null, 'payment_request').icon).toBe('claim')
    // What a manager did for them: one line a task, the last step.
    expect(['accepted Design', 'started Design', 'handed in Design', 'filled in Design', 'gave out Thumbnail', 'marked Post day posted', 'asked for changes on Design'].map(did => say(`RACHEL ${did} for you`, 'TSK-CAR-2612-001 · Raya visual', 'helped')))
      .toEqual(['accepted Design', 'started Design', 'handed in Design', 'filled in Design', 'gave out Thumbnail', 'marked Post day posted', 'asked for changes on Design'].map(did => ({ who: 'Rachel', did: `${did} for you`, what: 'Raya visual', icon: 'user', tone: 'plain' })))
    expect(calledName('RACHEL TAN for AINA BINTI ALI')).toBe('Rachel Tan for Aina Binti Ali')
    expect([calledName('SIA JOSIAH'), calledName('Mei Ling'), titleWords('MARKETING MANAGER'), titleWords('Social Lead')]).toEqual(['Sia Josiah', 'Mei Ling', 'Marketing manager', 'Social Lead'])
  })

  // 2026-12-27 — note 07: comments, each a line that leads to its conversation.
  it('a comment: who and on what, its words as they were written; those not read first, a conversation once', () => {
    const row = (id: string, title: string, body: string, thread: string, read = false) => ({ id, title, body, ref: 'CMP-CAR-2612-001', refKind: 'mkt_project', at: '', read, data: { type: 'comment', thread, say: `said-${id}`, name: 'CNY sofa', on: 'campaign', by: 's-jason' } })
    const list = mktNoticesFromRow([{ id: 'o', title: 'Your turn: Edit', ref: 'p1', at: '', read: false, data: { type: 'open' } }, row('b', 'JASON replied on Offer', 'TSK-1-2 · is it?', 't1'), row('a', 'JASON commented on Offer', 'First month only?', 't1', true), row('z', 'MEI commented on Theme', 'Fine', 't2', true)])
    expect(list[1].talk).toEqual({ thread: 't1', say: 'said-b', code: 'CMP-CAR-2612-001', page: 'CNY sofa', by: 's-jason' })
    expect(foldNotices(list).map(n => [n.id, n.ids, n.read])).toEqual([['b', ['b', 'a'], false], ['o', ['o'], false], ['z', ['z'], true]])
    expect(noticeWords(list[1])).toEqual({ who: 'Jason', did: 'replied on Offer', what: 'TSK-1-2 · is it?', icon: 'talk', tone: 'plain' })
    expect(noticeWords(list[2])).toMatchObject({ who: 'Jason', did: 'commented on Offer', what: 'First month only?' })
  })

  it('a stage overdue is told every day: the latest stands for all, read together', () => {
    const n = (id: string, title: string, read = false, ref = 'p1', type = 'overdue') => ({ id, title, body: '', ref, at: '', read, type, refKind: 'mkt_project' as const })
    const rows = foldNotices([n('c', '⏰ Edit is 3d overdue', true), n('x', 'Your turn: Edit', false, 'p1', 'open'), n('b', '⏰ Edit is 2d overdue'), n('a', '⏰ Edit is 1d overdue', true), n('d', '⏰ Edit is 1d overdue', false, 'p2')])
    expect(rows.map(r => [r.id, r.ids, r.read])).toEqual([['c', ['c', 'b', 'a'], false], ['x', ['x'], false], ['d', ['d'], false]])
  })

  it('is worn by the Principal’s lens and by a template that opens it — never by HR, Finance or a plain staff', () => {
    expect(isMarketingView({ role: 'marketing' })).toBe(true)
    expect(isMarketingView({ role: 'staff', tabs: ['mkt.overview.view'] })).toBe(true)
    expect(isMarketingView({ role: 'staff', tabs: ['dept.overview.view'] })).toBe(false)
    expect(isMarketingView({ role: 'hr', tabs: ['mkt.overview.view'] })).toBe(false)
    expect(isMarketingView({ role: 'principal' })).toBe(false)
    expect(isMarketingView(null)).toBe(false)
  })
})
