import { describe, expect, it } from 'vitest'
import { SAMPLE_NOW, sampleBoard, sampleStaff } from '@/test/mkt-sample'
import { sampleCampaigns } from '@/test/mkt-sample-campaigns'
import { claimId, sampleApproval, sampleMine } from '@/test/mkt-sample-claims'
import { parseRequests, type PaymentRequest } from '../payment-requests/model'
import { boardFromRow } from './board'
import { campaignsFromRow } from './campaigns'
import {
  attachedWords, attachOptions, backBy, causeOf, daySpan, firstMonth, groupsOf, isOtherAccount, kinOf, last4, monthCosts, monthYear, paidBefore, paidTo, senderOf, sentIn, shownNo, spacedNo, standOf,
  stepMonth, sumOf, toSender, trailOf, twinOf, type Names,
} from './claims'
import { calledBy } from './work-list'

// 2026-12-27 — the Claim page of Marketing View v2 (note 12): the portal's payment requests by month and by how each stands,
// what the month went to, what is warned of. On the handoff's sample, as the database answers it.

const board = boardFromRow(sampleBoard())
const names: Names = Object.fromEntries(board.team.map(p => [p.id, calledBy(p)]))
const all = parseRequests(sampleApproval().requests)
const by = (no: string, rows = all) => rows.find(r => r.requestNo === no) as PaymentRequest
const but = (no: string, patch: Partial<PaymentRequest>) => all.map(r => (r.requestNo === no ? { ...r, ...patch } : r))
const list = (rows: readonly PaymentRequest[], more: Partial<Parameters<typeof groupsOf>[1]> = {}) =>
  groupsOf(rows, { month: '2026-12', now: '2026-12', q: '', names, ...more }).map(g => [g.name, g.sum, g.rows.map(r => r.requestNo!.slice(-4)).join(' ')])

describe('by month, by how each stands', () => {
  it('to approve, with Finance, paid — the sums of each, the latest first', () => {
    expect(list(all)).toEqual([['To approve', 1880.3, '0019 0018 0016'], ['With Finance', 3134.6, '0017 0015 0013'], ['Paid', 5603.6, '0011 0009 0008 0006 0004']])
  })
  it('what is still open stays in sight until it is paid, also from the month before; what was paid then does not', () => {
    const rows = [...but('PRQ-2611-0012', { status: 'in_pv', pvNo: 'PV-2611-0001' }), { ...by('PRQ-2611-0021'), id: 'x', requestNo: 'PRQ-2611-0099', status: 'rejected' as const }]
    expect(list(rows).map(g => g[2])).toEqual(['0019 0018 0016', '0099', '0017 0015 0013 0012', '0011 0009 0008 0006 0004'])
    // In its own month it is there too, and no month but this one shows another's.
    expect(list(rows, { month: '2026-11' }).map(g => g[2])).toEqual(['0099', '0012', '0021 0017 0010 0008'])
  })
  it('a draft and one that was cancelled stand nowhere; on its voucher it is still with Finance', () => {
    expect((['draft', 'cancelled', 'in_pv', 'pending_approval', 'rejected', 'paid'] as const).map(status => standOf({ status }))).toEqual([null, null, 'fin', 'ask', 'back', 'paid'])
    expect(list([{ ...by('PRQ-2612-0019'), status: 'draft' }])).toEqual([])
  })
  it('a search looks in every month: by its words, who, the payee, the task, its campaign, the number, how it stands', () => {
    expect(list(all, { q: 'mid valley fair' }).map(g => [g[0], g[2]])).toEqual([['December', '0018 0011'], ['November', '0008']])
    for (const [q, no] of [['paint', '0019'], ['grand hall', '0011 0008'], ['PRQ-2611-0021', '0021'], ['1,425.00', '0018'], ['TSK-CAR-2612-012', '0015'], ['aina approve payment', '0018']] as const) {
      expect([q, list(all, { q }).map(g => g[2]).join(' ')]).toEqual([q, no])
    }
    expect(list(all, { q: 'nothing like it' })).toEqual([])
    // The year is said once it is another one; what was sent back is found but not counted.
    const old = [{ ...by('PRQ-2610-0009'), submittedAt: '2025-10-21T15:00:00+08:00', status: 'rejected' as const }]
    expect(list(old, { q: 'website' })).toEqual([['October 2025', 0, '0009']])
  })
  it('the month is the office’s: sent at one in the morning of the 1st it is that month’s', () => {
    expect([sentIn({ ...all[0], submittedAt: '2026-11-30T17:10:00+00:00' }), sentIn({ ...all[0], submittedAt: '2026-11-30T15:50:00+00:00' })]).toEqual(['2026-12', '2026-11'])
    expect([stepMonth('2026-12', 1), stepMonth('2026-01', -1), monthYear('2026-09')]).toEqual(['2027-01', '2025-12', 'Sep 2026'])
  })
  it('turns back to the first month there is; where more was sent than was read, to the first whole one', () => {
    expect([firstMonth(all, '2026-12', false), firstMonth(all, '2026-12', true), firstMonth([], '2026-12', false), firstMonth([], '2026-12', true)]).toEqual(['2026-10', '2026-11', '2026-12', '2026-12'])
  })
})

describe('what the month went to', () => {
  it('the campaign, also where it is attached to a task of it; no attachment last; the claims and the payments of it', () => {
    const m = monthCosts(all, '2026-12')
    expect([m.sum, m.claims, m.payments]).toEqual([10618.5, 703.5, 9915])
    expect(m.costs.map(c => [c.name, c.sum, c.co?.code ?? null, Math.round(c.part * 100)])).toEqual([
      ['Mid Valley fair', 5225, 'HC', 100], ['January price book', 2360, 'CAR', 45], ['CNY sofa subscription', 918.9, 'CAR', 18], ['12.12 Sale', 900, '2990', 17],
      ['Christmas window sticker', 825.6, 'HC', 16], ['Penang fair', 311, 'HC', 6], ['No attachment', 78, null, 1],
    ])
  })
  it('what was sent back is not spent', () => {
    expect(monthCosts(but('PRQ-2612-0018', { status: 'rejected' }), '2026-12').costs[0]).toMatchObject({ name: 'Mid Valley fair', sum: 3800 })
    expect(monthCosts(all, '2025-01').costs).toEqual([])
  })
  it('all that was sent for the same thing, whatever month', () => {
    const one = by('PRQ-2612-0018')
    expect([causeOf(one).name, sumOf(kinOf(one, all)), kinOf(one, all).length]).toEqual(['Mid Valley fair', 9025, 3])
    expect(kinOf(by('PRQ-2612-0006'), all)).toEqual([])
    // Adding ringgit goes by the sen.
    expect(sumOf(Array.from({ length: 10 }, () => ({ ...one, total: 0.1 })))).toBe(1)
  })
})

describe('who, and to whom', () => {
  it('called as Marketing calls them; somebody it does not know as the request does', () => {
    expect([senderOf(by('PRQ-2612-0019'), names), senderOf({ ...all[0], requesterStaffId: 'gone', requesterName: 'KHO WEI JIE' }, names)]).toEqual(['Aina', 'Kho Wei Jie'])
    expect([paidTo(by('PRQ-2612-0018'), names), paidTo(by('PRQ-2612-0019'), names)]).toEqual(['Bright Print', 'Aina'])
    const other = { ...by('PRQ-2612-0019'), payeeName: 'LOKE KAI YEE', payeeStaffId: 'kaiyee' }
    expect([paidTo(other, names), toSender(other), toSender(by('PRQ-2612-0019'))]).toEqual(['Loke Kai Yee', false, true])
  })
  it('an account in fours, or its last four', () => {
    expect([shownNo('8001234567'), shownNo('•••• 4567'), shownNo(''), shownNo(null)]).toEqual(['8001 2345 67', '•••• 4567', '', ''])
    expect([spacedNo('8001234567'), spacedNo('8001 2345 67'), last4('8001 2345 67'), last4('•••• 4821'), last4(''), last4(null)]).toEqual(['8001 2345 67', '8001 2345 67', '•••• 4567', '•••• 4821', '', ''])
  })
})

describe('warned of, and let through', () => {
  const pay = { id: 'new', kind: 'direct_pay' as const, total: 1425, payee: ' bright print ' }
  it('the same amount to the same payee, on its way or paid; not what was sent back, nor itself, nor another amount', () => {
    expect(twinOf(all, pay)?.requestNo).toBe('PRQ-2612-0018')
    expect([twinOf(but('PRQ-2612-0018', { status: 'rejected' }), pay), twinOf(all, { ...pay, id: by('PRQ-2612-0018').id }), twinOf(all, { ...pay, total: 1425.01 }), twinOf(all, { ...pay, total: 0 }), twinOf(all, { ...pay, payee: 'Kapas Props' })])
      .toEqual([null, null, null, null, null])
  })
  it('a claim: one’s own; somebody else’s of the same amount is none — but for who approves it, theirs is', () => {
    const own = { id: 'new', kind: 'claim' as const, total: 186.4, payee: null }
    expect(twinOf(all, own)).toBeNull()
    expect(twinOf(all, { ...own, total: 124.6 })?.requestNo).toBe('PRQ-2612-0017')
    expect(twinOf(all, { ...own, by: sampleStaff('Aina') })?.requestNo).toBe('PRQ-2612-0019')
  })
  it('another account than this payee had: whole where one typed it, by its last four where that is all one sees', () => {
    const [mine, theirs] = [parseRequests(sampleMine()), all.filter(r => !r.mine).map(r => ({ ...r, payeeAccount: last4(r.payeeAccount) }))]
    expect([isOtherAccount(mine, 'new', 'Grand Hall Events', '2126 4500 1188'), isOtherAccount(mine, 'new', 'grand hall events', '2126 4500 1180'), isOtherAccount(mine, 'new', 'Nobody yet', '2126 4500 1180')]).toEqual([false, true, false])
    expect([isOtherAccount(theirs, 'new', 'Bright Print', '9999 9999 4567'), isOtherAccount(theirs, 'new', 'Bright Print', '9999 9999 4560'), isOtherAccount(theirs, 'new', 'Bright Print', '99')]).toEqual([false, true, false])
  })
  it('those paid before: one’s own alone, once each, the latest account', () => {
    expect(paidBefore(all)).toEqual([{ name: 'Grand Hall Events', bank: 'RHB Bank', no: '2126 4500 1188' }])
    const moved = all.map(r => (r.requestNo === 'PRQ-2612-0011' ? { ...r, payeeAccount: '111122223333' } : r))
    expect(paidBefore(moved)[0].no).toBe('1111 2222 3333')
    expect(paidBefore(all.map(r => ({ ...r, mine: false })))).toEqual([])
  })
})

describe('its way', () => {
  const steps = (r: PaymentRequest) => trailOf(r, names).map(t => `${t.state} ${t.name} · ${t.by}`)
  it('sent, approved, paid — who and when, what it waits for, what is to come', () => {
    expect(steps(by('PRQ-2612-0018'))).toEqual(['did Submitted · Aina, 24 Dec', 'now To approve · Rachel', 'next To pay · Finance'])
    expect(steps({ ...by('PRQ-2612-0018'), reviewers: ['RACHEL', 'KHO WEI JIE'] })[1]).toBe('now To approve · Rachel or Kho Wei Jie')
    expect(steps(by('PRQ-2612-0015'))).toEqual(['did Submitted · Siti, 22 Dec', 'did Approved · Rachel, 22 Dec', 'now To pay · Finance'])
    expect(steps({ ...by('PRQ-2612-0015'), status: 'in_pv', pvNo: 'PV-2612-0007' })[2]).toBe('now To pay · Finance, PV-2612-0007')
    expect(steps(by('PRQ-2612-0009'))[2]).toBe('did Paid · Finance, 11 Dec')
  })
  it('a manager’s own has no yes to wait for', () => {
    expect(steps(by('PRQ-2612-0017'))).toEqual(['did Submitted · Rachel, 23 Dec', 'now To pay · Finance'])
  })
  it('sent back: by whom, and nothing after it', () => {
    const back = { ...by('PRQ-2612-0018'), status: 'rejected' as const, rejectedStage: 'approval' as const, rejectedByName: 'RACHEL', rejectedAt: '2026-12-24T10:00:00+08:00' }
    expect(steps(back)).toEqual(['did Submitted · Aina, 24 Dec', 'now Sent back · Rachel, 24 Dec'])
    expect(backBy({ ...back, rejectedStage: 'finance', rejectedByName: 'CARRIE' })).toBe('Finance')
  })
})

describe('what it can be attached to', () => {
  const o = attachOptions(board, campaignsFromRow(sampleCampaigns()).rows, SAMPLE_NOW)
  it('the open tasks by their day, then the ones that are done; the campaigns to come or running, then the ones that are over', () => {
    expect(o.task.slice(0, 4).map(x => [x.name, x.note])).toEqual([
      ['Before / after reno video', '22 Dec'], ['Weekly occupancy post', '23 Dec'], ['Outlet year-end clearance banner', '23 Dec'], ['CNY sofa subscription reels', '24 Dec'],
    ])
    const done = o.task.map(t => t.note === 'Done')
    expect(done.indexOf(true)).toBeGreaterThan(10)
    expect(done.slice(done.indexOf(true)).every(Boolean)).toBe(true)
    expect(o.campaign.map(c => c.name)).toEqual(['Year-end clearance', 'CNY sofa subscription', 'New year, new home', 'Host sign-up', 'Mid Valley fair', 'Penang fair', '12.12 Sale'])
  })
  it('found by its number, its company, whose it is', () => {
    const hit = (list: typeof o.task, w: string) => list.filter(x => `${x.name} ${x.find}`.toLowerCase().includes(w)).map(x => x.name)
    expect(hit(o.task, 'tsk-hc-2612-021')).toEqual(['Mid Valley fair booth backdrop'])
    expect(hit(o.campaign, 'conts')).toEqual(['Host sign-up'])
  })
  it('says under its name what it is and by when', () => {
    expect(o.task.find(t => t.name === 'Mid Valley fair booth backdrop')?.sub).toBe('Task · Brief · 28 Dec')
    expect(o.campaign.find(c => c.name === 'Mid Valley fair')?.sub).toBe('Campaign · 7–11 Jan')
    expect([daySpan('2026-12-29', '2027-02-05'), daySpan('2027-01-07', '2027-01-07'), daySpan('', '')]).toEqual(['29 Dec – 5 Feb', '7 Jan', ''])
    expect([attachedWords(by('PRQ-2612-0018').attached!), attachedWords(by('PRQ-2612-0009').attached!), attachedWords(by('PRQ-2612-0017').attached!)]).toEqual(['Task · Brief · 28 Dec', 'Task · Done', 'Campaign · 15–18 Jan'])
  })
})

it('the sample’s ids are the address’ kind', () => {
  expect(claimId('PRQ-2612-0018')).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)
})
