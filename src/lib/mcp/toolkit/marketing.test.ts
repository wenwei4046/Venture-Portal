import { readFileSync } from 'node:fs'
import type { SupabaseClient } from '@supabase/supabase-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sampleProduct, sampleShop, type Row } from '@/test/mkt-sample-products'
import type { User } from '@/types'
import { hidePrivate } from '../hide'
import { asAgent } from '../session'
import { opensFor, readInput } from '../tool'
import { MARKETING } from './marketing'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/marketing/performance-server', () => ({
  POSTS_TAGS: { now: 'now', past: 'past' }, waitsUntil: () => 0,
  readPosts: async () => ({
    posts: [
      { id: '1_2', channel: 'facebook', page: 'Carres', day: '2026-12-20', text: 'Raya is coming', kind: 'photo', photo: null, url: 'https://www.facebook.com/1/posts/2', views: 900, reach: null, likes: 40, comments: 3, shares: 2, saves: null },
      { id: '9', channel: 'instagram', page: '@carres', day: '2026-12-21', text: 'Reel', kind: 'reel', photo: null, url: 'https://www.instagram.com/reel/DAbc/', views: null, reach: null, likes: null, comments: null, shares: null, saves: null },
    ],
    refused: ['@carres · views, reach: (#10) Application does not have permission'],
    gaps: [{ net: 'instagram', of: '@carres', from: '2026-12-01', to: '2026-12-25', what: ['views', 'reach'] }], asked: [{ net: 'facebook', of: 'Carres', at: Date.parse('2026-12-25T08:50:00Z'), late: true }], readAt: null,
  }),
}))
vi.mock('@/lib/marketing/ads-server', () => ({
  readAdsFeed: async (from: string, _today: string, to: string) => {
    const ad = (id: string, name: string, camp: string, as: string, days: number[][]) => ({ id, name, set: 's', camp, outlet: 'KJ', account: '7', as, goal: 'chat', kind: 'video', slides: 0, photo: null, on: true, since: null, url: null, days })
    return {
      from, to, outlets: { KJ: { name: 'Kelana Jaya' } }, accounts: { 7: 'Carres ads' }, sets: {}, sst: 0.08, refused: [],
      gaps: [{ of: '7', outlet: 'KJ', from: '2026-12-25', to: '2026-12-25', what: [] }], late: [{ outlet: 'KJ', at: Date.parse('2026-12-24T08:50:00Z') }],
      camps: { r: { name: 'Raya', budget: null, on: true }, h: { name: 'Hiring', budget: null, on: true } },
      ads: [
        ad('a1', 'Raya video', 'r', 'lead', [[3, 100, 10, 8000, 50, 0], [4, 20.5, 2, 1000, 10, 0]]), ad('a2', 'Raya image', 'r', 'lead', [[3, 30, 0, 1000, 0, 0]]), ad('a3', 'Join us', 'h', 'out', [[5, 40, 4, 500, 5, 0]]),
      ],
    }
  },
}))

const outlets = vi.hoisted(() => ({ noOrders: null as string | null, unsaid: [] as { from: string; to: string }[], unspent: [] as { from: string; to: string }[], late: null as number | null }))
vi.mock('@/lib/marketing/outlets-server', () => ({
  readOutlets: async (from: string, to: string, oneByOne: boolean) => {
    if (from !== '2026-11-01' || to !== '2026-12-25' || !oneByOne) throw new Error('the month before too, for what it is held against; one heavy read after the other')
    // [day, spend, of it for inquiries, inquiries, of them from ads, visits, orders, sales, orders of no amount, inquiries from Facebook and Instagram, visits from them, organic visits]
    const outlet = (id: string, name: string, brand: string, days: unknown[][], unsaid: unknown[] = []) => ({ id, name, brand: { code: id, name: brand }, also: [], days, unsaid, unspent: unsaid.length ? outlets.unspent : [], late: unsaid.length ? outlets.late : null })
    return {
      ok: true, goods: { own: null, carres: null }, noOrders: outlets.noOrders, readAt: null,
      outlets: [outlet('kj', 'Kelana Jaya', 'Carres', [['2026-11-03', 200, 200, 20, 20, 4, 2, 4000, 0, 20, 3, 1], ['2026-12-02', 300, 270, 15, 15, 6, 3, 9000, 0, 15, 5, 1]]), outlet('pj', 'Petaling Jaya', '2990 Home', [['2026-12-05', 700, 700, 20, 20, 0, 2, 0, 2, 20, 0, 0]], outlets.unsaid)],
      sellers: [{ outlet: 'kj', name: 'Ana Lim', days: [['2026-12-02', 4, 2, 7000]] }],
    }
  },
}))

/** One month of Marketing as the database answers it: production has no minutes, products, files or Ads reports to try yet. */
const CODE = 'c0dec0dec0dec0dec0dec0dec0dec0de'
const [TASK, PRODUCT, RUN, SERIES] = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333', '44444444-4444-4444-8444-444444444444']
const team = [
  { id: 'mei', user: 'u1', full: 'TAN MEI LING', first: 'Mei', title: 'MARKETING MANAGER', capacity: 5 },
  { id: 'ali', user: 'u2', full: 'ALI BIN ABU', first: 'Ali', title: 'GRAPHIC DESIGNER', capacity: 1 },
]
const carres = { id: 'car', code: 'CAR', name: 'Carres', client: false, pic: 'Jason' }
const acme = { id: 'acm', code: 'ACME', name: 'Acme', client: true, pic: 'Kelvin Tan', whatsapp: '0123456789' }
const stage = (project: string, idx: number, over: object) => ({ project, idx, name: `Stage ${idx + 1}`, dept: 'GRAPHIC DESIGNER', owner: 'ali', appr: [], sla: 2, status: 'planned', ...over })
const draft = stage(TASK, 0, { name: 'Draft', status: 'done', startsOn: '2026-12-08', dueOn: '2026-12-10', doneAt: '2026-12-09T03:00:00Z' })
const art = stage(TASK, 1, { name: 'Final art', status: 'review', startsOn: '2026-12-11', dueOn: '2026-12-22', submittedAt: '2026-12-21T02:00:00Z', enteredAt: '2026-12-10T02:00:00Z', ver: 2, appr: [{ ids: ['mei'], rule: 'any' }] })
const task = { id: TASK, trackId: 'TSK-CAR-2612-009', kind: 'quick', sub: 'car', title: 'Raya visual', status: 'active', owner: 'mei', cur: 1, qType: 'ads', startsOn: '2026-12-08', dueOn: '2026-12-22', createdAt: '2026-12-08T01:00:00Z', updatedAt: '2026-12-21T02:00:00Z' }
const launch = { id: PRODUCT, trackId: 'MKT-ACME-2612-001', kind: 'product', sub: 'acm', title: 'Acme · Launch pack', status: 'active', owner: 'mei', pic: 'Kelvin Tan', createdAt: '2026-12-01T01:00:00Z', updatedAt: '2026-12-20T01:00:00Z', campaign: { from: '2026-12-24', until: '2026-12-30' } }
const post = { id: 'd1', trackId: 'MKT-ACME-2612-001-D01', kind: 'deliverable', sub: 'acm', title: 'Image post 1/2', status: 'active', parent: PRODUCT, cur: 0, dueOn: '2027-01-08', createdAt: '2026-12-20T01:00:00Z', updatedAt: '2026-12-20T01:00:00Z' }
const kickoff = {
  id: 'min-1', title: 'Kickoff', intake: true, status: 'completed', locked: true, rev: 3, notes: 'Before Raya', completedAt: '2026-12-03T04:00:00Z', completedBy: 'Kelvin Tan (PIC)', signed: { mei: { at: '2026-12-02T04:00:00Z' } },
  vals: { 'Meeting date': '2026-12-02', Attendees: ['mei', 'ali'], Decisions: 'Go with blue', 'Action items': { rows: [['Book the venue', 'ali'], ['', '']] }, 'Campaign period': { from: '2026-12-24', to: '2026-12-30' } },
  template: { id: 'mt', version: 1, name: 'Kickoff', rules: { sign: true, pic: true }, fields: [
    { id: 't', name: 'Kickoff', type: 'Title' }, { id: 'a', name: 'Attendees', type: 'People', lock: true, req: true }, { id: 'd', name: 'Meeting date', type: 'Date', req: true }, { id: 'e', name: 'Decisions', type: 'Long text' },
    { id: 'i', name: 'Action items', type: 'Table', cols: [{ name: 'What', type: 'Text' }, { name: 'Who', type: 'Person' }] }, { id: 'c', name: 'Campaign period', type: 'Campaign period' }, { id: 's', name: 'Signatures', type: 'Signature' },
  ] },
}
/** …and minutes that stand on their own (2026-12-27): done, signed by one who was there, changed since. */
const weekly = {
  id: 'min-2', code: 'MIN-2612-002', title: 'Weekly catch-up', on: '2026-12-22', writer: 'mei', people: ['mei', 'ali', 'siti', 'kai'], status: 'completed', rev: 4, today: '2026-12-25', names: { mei: 'Mei', ali: 'Ali', siti: 'Siti', kai: 'Kai' }, me: 'mei', noLogin: ['kai'], edited: { by: 'Ali', staff: 'ali', at: '2026-12-23T02:10:00Z' },
  vals: { Discussion: { rows: [['Raya visual', 'Blue it is'], ['', '']], ids: ['a', 'b'] }, Decisions: { rows: [['Post on 28 Dec']], ids: ['c'] }, 'Action items': { rows: [['Book the van', 'ali', '2026-12-28']], ids: ['d'] }, Photos: [{ path: 'minutes/11111111-1111-4111-8111-111111111111/van.jpg', name: 'van.jpg', size: 9, mime: 'image/jpeg' }] },
  template: { id: 'mw', version: 2, name: 'Weekly', rules: { pic: true }, fields: [
    { id: 't', name: 'Weekly', type: 'Title' }, { id: 'a', name: 'Attendees', type: 'People', lock: true, req: true }, { id: 'd', name: 'Discussion', type: 'Table', ask: 'points', cols: [{ name: 'Topic', type: 'Text' }, { name: 'Notes', type: 'Text' }], req: true, pic: true },
    { id: 'e', name: 'Decisions', type: 'Table', ask: 'decide', cols: [{ name: 'Decision', type: 'Text' }] }, { id: 'i', name: 'Action items', type: 'Table', ask: 'action', cols: [{ name: 'What', type: 'Text' }, { name: 'Who', type: 'Person' }, { name: 'Due', type: 'Date' }] },
    { id: 'p', name: 'Photos', type: 'File', ask: 'photo' },
  ] },
  signed: { by: { name: 'Mei', staff: 'mei', at: '2026-12-22T08:00:00Z' }, also: [{ name: 'Ali', staff: 'ali', at: '2026-12-23T03:00:00Z' }] },
  links: [{ id: TASK, trackId: 'TSK-CAR-2612-009', title: 'Raya visual', sub: 'car' }], campaigns: [{ id: 'cny', code: 'CMP-CAR-2612-001', name: 'CNY sofa subscription', sub: 'car' }],
}
const reminder = { at: '2026-12-23T01:00:00Z', actor: 'Overdue reminder', action: 'overdue' }
/** Two campaigns: Carres' for CNY, still to come; Acme's, over. */
const cny = {
  id: 'k1', code: 'CMP-CAR-2612-001', sub: 'car', co: { code: 'CAR', name: 'Carres' }, kind: 'festive', name: 'CNY sofa subscription', theme: 'Reunion dinner on a new sofa',
  products: [{ id: 'model:m1', name: 'Booqit', cat: 'Sofa' }, { name: 'Velvet cushion' }], offers: [{ id: 'o1', kind: 'discount', text: 'First month free' }, { id: 'o2', kind: 'voucher', text: 'Next visit', value: 100, stock: 200, min: 1 }, { id: 'o3', kind: 'gift', text: '' }],
  from: '2026-12-29', until: '2027-02-05', by: 'Mei', madeAt: '2026-12-20T01:00:00Z', mine: true,
}
const sale = { ...cny, id: 'k2', code: 'CMP-ACME-2612-001', sub: 'acm', co: { code: 'ACME', name: 'Acme' }, kind: 'promotion', name: '12.12 Sale', theme: '', products: [], offers: [], from: '2026-12-10', until: '2026-12-13' }

const ANSWERS: Record<string, unknown> = {
  mkt_board: {
    today: '2026-12-25', me: 'mei', team, subs: [carres, acme], projects: [task, launch, post], stages: [draft, art, stage('d1', 0, { name: 'Design', status: 'accepted', dueOn: '2026-12-31', enteredAt: '2026-12-24T02:00:00Z', startedAt: '2026-12-24T03:00:00Z' })],
    subtasks: [{ id: 'st1', code: 'MKT-ACME-2612-001-D01-S1', project: 'd1', stage: 0, title: 'Thumbnail', assignee: 'mei', dueOn: '2026-12-28', status: 'ready' }], holidays: [{ day: '2026-12-25', name: 'Christmas Day' }],
    dates: [{ project: TASK, stage: 1, field: 'Post day', kind: 'post', day: '2026-12-26', pic: true }], ads: [{ project: TASK, every: '2w', startsOn: '2026-11-23', lastNo: null, published: [1] }],
  },
  mkt_space_work: { staff: 'mei', parts: [TASK], hands: [], nudges: [] },
  mkt_project: ({ p_key }: { p_key: string }) => (p_key === RUN || p_key === 'RCR-CAR-2612-001-R02' ? {
    today: '2026-12-25', me: 'mei', team, sub: carres, project: { ...task, id: RUN, trackId: 'RCR-CAR-2612-001-R02', kind: 'recurring', series: SERIES, run: 2, title: 'Weekly report' }, stages: [draft], events: [],
    series: { id: SERIES, trackId: 'RCR-CAR-2612-001', title: 'Weekly report', status: 'active', recur: { rule: { freq: 'weekly', every: 1, days: [1], start: '2026-12-07', endMode: 'never' } }, runs: [
      { id: 'r1', run: 1, trackId: 'RCR-CAR-2612-001-R01', status: 'done', startsOn: '2026-12-07' }, { id: RUN, run: 2, trackId: 'RCR-CAR-2612-001-R02', status: 'active', startsOn: '2026-12-14', stage: 'accepted' }] },
  } : p_key === TASK || p_key === 'TSK-CAR-2612-009' ? {
    today: '2026-12-25', me: 'mei', team, sub: carres,
    project: { ...task, brief: 'A3 and A4', picLink: { pic: 'Jason', whatsapp: '0123456789', link: CODE }, posted: {}, free: [{ id: 'f1', type: 'check', text: 'Ask for the logo', done: true, by: 'Mei' }] },
    stages: [
      { ...draft, spec: { form: [{ label: 'Key visual', type: 'File' }, { label: 'Sizes', type: 'Table', cols: [{ name: 'Size', type: 'Text' }, { name: 'By', type: 'Person' }] }, { label: 'Checked', type: 'Checkbox' }, { label: 'Paid post', type: 'Checkbox' }, { label: 'Where', type: 'Multi-select', opts: ['LRT'] }] },
        work: { vals: { 'Key visual': 'https://drive.google.com/file/d/OPENTOALL/view', Sizes: { rows: [['A3', 'ali'], ['', '']] }, Checked: true, 'Paid post': false, Where: ['Showroom', 'LRT'] }, notes: 'Blue version', links: [{ url: 'https://www.dropbox.com/s/OPENTOALL', label: 'Mood board' }],
          files: [{ path: `stage/${TASK}/kv.png`, name: 'kv.png', size: 5, mime: 'image/png', field: 'Key visual', by: 'Ali', at: '2026-12-09T02:00:00Z' }] } },
      art,
    ],
    subtasks: [{ id: 's1', code: 'TSK-CAR-2612-009-S1', field: null, project: TASK, stage: 1, title: 'Thumbnail', assignee: 'mei', dueOn: '2026-12-20', status: 'ready', delivery: { v: 1, files: [{ path: 'subtask/x/thumb.png', name: 'thumb.png' }], links: [], note: 'Two sizes' } }],
    events: [
      { id: 1, at: '2026-12-08T01:00:00Z', actor: 'Mei', action: 'created', data: { kind: 'quick', stages: 2 } }, { id: 2, at: '2026-12-21T02:00:00Z', actor: 'Ali', action: 'submitted', stage: 1, stageName: 'Final art', version: 'v2', fromTo: 'Mei' },
      { id: 3, ...reminder }, { id: 4, ...reminder },
    ],
  } : null),
  mkt_product_project: ({ p_key }: { p_key: string }) => (p_key === PRODUCT || p_key === launch.trackId ? {
    today: '2026-12-25', me: 'mei', team, sub: acme, minutes: [kickoff], trail: [{ ...reminder }, { at: '2026-12-01T01:00:00Z', actor: 'Mei', action: 'created', reason: '' }],
    project: { id: PRODUCT, track: launch.trackId, title: launch.title, status: 'active', owner: 'mei', ownerName: 'Mei', pic: 'Kelvin Tan', whatsapp: '0123456789', link: CODE, linkSentAt: '2026-12-02T05:00:00Z', createdAt: launch.createdAt, campaign: launch.campaign,
      picReply: { decision: 'approved', name: 'Kelvin Tan', at: '2026-12-03T04:00:00Z', pic: 1 }, product: { id: 'p', version: 2, name: 'Launch pack', kind: 'one', note: '2 image post' } },
    deliverables: [{ id: 'd1', trackId: post.trackId, title: post.title, status: 'active', stages: 1, done: 0, startsOn: '2026-12-21', stage: { idx: 0, name: 'Design', status: 'accepted', owner: 'ali', dueOn: '2026-12-31' } }, { id: 'd2', trackId: 'MKT-ACME-2612-001-D02', title: 'Image post 2/2', status: 'done', stages: 1, done: 1 }],
    bill: { amount: '5000.00', confirmed: 0 },
  } : null),
  mkt_campaign_list: ({ p_from, p_to }: { p_from: string | null; p_to: string | null }) => ({ today: '2026-12-25', rows: [{ ...sale, ended: true, tasks: [], minutes: [], pics: [] }, { ...cny, ended: false, tasks: [TASK], minutes: [], pics: [] }].filter(c => (!p_from || c.until >= p_from) && (!p_to || c.from <= p_to)) }),
  mkt_talk: ({ p_key }: { p_key: string }) => (p_key.toUpperCase() !== 'TSK-CAR-2612-009' ? null : {
    doc: { kind: 'task', id: TASK, code: 'TSK-CAR-2612-009', name: 'Raya visual' }, user: 'u1', me: 'mei', people: [],
    threads: [
      { id: 't1', part: 'f:0:0:Key visual', name: 'Key visual', x: 0.4, y: 0.5, quote: null, doneAt: null, fresh: false, says: [{ id: 'a', by: 'mei', who: 'MEI LING', body: 'Move the sofa left?', at: '2026-12-22T03:00:00Z' }, { id: 'b', by: 'ali', who: 'ALI', body: 'Done, see v2', at: '2026-12-22T03:20:00Z' }] },
      { id: 't2', part: 'top', name: '', quote: 'A3 and A4', doneAt: '2026-12-21T04:00:00Z', doneBy: 'MEI LING', fresh: false, says: [{ id: 'c', by: 'ali', who: 'ALI', body: 'Two sizes only?', at: '2026-12-21T02:00:00Z' }] },
    ],
  }),
  mkt_campaign: ({ p_key }: { p_key: string }) => (p_key.toUpperCase() === cny.code ? { ...cny, rev: 2, updatedAt: cny.madeAt, today: '2026-12-25', files: [], minutes: [], tasks: [{ ...task, stages: [{ ...draft, who: 'Ali' }, { ...art, who: 'Ali' }] }] } : null),
  mkt_task_library: [{ id: 'l1', name: 'Logo', path: 'library/11111111-1111-4111-8111-111111111111/logo.png', size: 10, folder: 'Brandbook', by: 'Mei', at: '2026-12-01T01:00:00Z' }],
  mkt_task_contents: [{ id: 'c1', kind: 'social', no: 3, title: 'Raya reel', stage: 'Planning', status: 'Not Scheduled' }],
  mkt_search: { projects: [{ trackId: 'TSK-CAR-2612-009', title: 'Raya visual', kind: 'quick', status: 'active' }], people: [] },
  mkt_project_log: { track: 'TSK-CAR-2612-009', title: 'Raya visual', kind: 'quick', rows: [{ id: 1, at: '2026-12-08T01:00:00Z', actor: 'Mei', action: 'created', data: { kind: 'quick' } }, { id: 3, ...reminder }] },
  mkt_done_tasks: [
    { id: 'x1', trackId: 'TSK-CAR-2611-001', title: 'Bunting', sub: 'Carres', closed: true, day: '2026-11-20', who: 'TAN MEI LING', mine: true },
    { id: 'x2', trackId: 'TSK-CAR-2611-002', title: 'Standee', sub: 'Carres', closed: true, day: '2026-11-21', who: 'ALI BIN ABU', mine: false },
  ],
  mkt_calendar: {
    minutes: [{ id: 'min-1', dates: [{ name: 'Next meeting', day: '2026-12-29' }], people: ['mei'] }],
    holidays: [{ day: '2026-12-25', name: 'Christmas Day' }], keyDates: [{ id: 'k1', sub: 'acm', day: '2025-12-30', name: 'Acme’s birthday', yearly: true }],
  },
  mkt_minutes_list: { rows: [{ id: 'min-1', code: 'MIN-2612-001', title: 'Kickoff', status: 'completed', project: PRODUCT, trackId: launch.trackId, projectTitle: launch.title, projectStatus: 'active', sub: 'acm', day: '2026-12-02', attendees: ['mei', 'ali'], who: ['mei', 'ali'], text: 'Go with blue' },
    { id: 'min-2', code: 'MIN-2612-002', title: 'Weekly catch-up', by: 'Mei', status: 'completed', intake: false, project: null, day: '2026-12-22', attendees: ['mei', 'ali'], who: ['mei'], text: 'Raya visual Book the van', links: [{ id: TASK, trackId: 'TSK-CAR-2612-009', title: 'Raya visual', sub: 'car' }] }], people: { mei: 'Mei', ali: 'Ali' }, subs: [{ id: 'acm', name: 'Acme' }, { id: 'car', name: 'Carres' }] },
  mkt_minutes_whole: ({ p_key }: { p_key: string }) => (p_key === 'min-2' ? weekly : null),
  mkt_minutes_changed: ({ p_id }: { p_id: string }) => (p_id === 'min-2' ? {
    rows: [{ id: 1, sitting: 's', part: 'v:Decisions', was: { rows: [['Post on 27 Dec']], ids: ['c'] }, now: { rows: [['Post on 28 Dec']], ids: ['c'] }, by: 'Ali', staff: 'ali', at: '2026-12-23T02:05:00Z' }, { id: 2, sitting: 's', part: 'people', was: ['mei', 'ali'], now: ['mei', 'ali', 'siti'], by: 'Ali', staff: 'ali', at: '2026-12-23T02:10:00Z' },
      { id: 3, sitting: 't', part: 'on', was: '2025-12-22', now: '2026-12-22', by: 'Mei', staff: 'mei', at: '2026-12-22T09:00:00Z' }],
    names: { mei: 'Mei', ali: 'Ali', siti: 'Siti' }, full: { mei: 'MEI LING TAN', ali: 'ALI HASSAN', siti: 'SITI AMINAH' },
  } : null),
  mkt_minutes_picker: [{ id: 'mw', version: 2, name: 'Weekly', people: ['mei'], fields: weekly.template.fields, rules: weekly.template.rules }],
  mkt_ideas_list: { ideas: [{ id: 'i1', title: 'Sofa in the rain', note: 'For Carres', link: 'https://www.tiktok.com/@x/video/1', sub: 'car', by: 'Ali', day: '2026-12-11' }], subs: [{ id: 'car', name: 'Carres' }] },
  mkt_contents_list: { contents: [{ id: 'c1', kind: 'video', no: 7, title: 'Raya film', sub: 'car', campaign: 'Raya', owner: 'ali', ownerName: 'Ali', brief: 'Family comes home', script: 'SCENE 1', stage: 'Ready to Launch', status: 'Winning', day: '2026-12-18', made: '2026-12-01', tasks: [{ id: TASK, track: 'TSK-CAR-2612-009', title: 'Raya visual', status: 'active', cur: 1, stages: 2, stage: 'Final art' }] }], subs: [{ id: 'car', name: 'Carres' }] },
  mkt_lib_tree: {
    today: '2026-12-25', subs: [{ ...carres, dot: 'rgb(206 38 84)', vision: 'Rest first', mission: '' }, { ...acme, dot: 'rgb(20 142 152)', closed: true }],
    folders: [{ id: 'f1', sub: 'car', name: 'Brand', n: 1, last: '2026-12-01T01:00:00Z' }, { id: 'f2', sub: 'car', parent: 'f1', name: 'Footage', n: 1, last: '2026-12-10T01:00:00Z' }],
    shares: [{ kind: 'file', id: 'l1', code: CODE, expiry: 'never', expires: null }],
  },
  /** What mkt_lib_list answers, by what it is asked. */
  mkt_lib_list: ({ p_ask: ask }: { p_ask: { in: string; q?: string; folder?: string; full?: boolean } }) => {
    if (!ask.full) throw new Error('without what is in them')
    const logo = { id: 'l1', folder: 'f1', name: 'Logo', kind: 'photo', path: 'library/11111111-1111-4111-8111-111111111111/logo.png', size: 2048, by: 'Mei', at: '2026-12-01T01:00:00Z', known: true, reads: { shows: 'The word Carres in red', words: 'CARRES' }, uses: [{ id: TASK, track: 'TSK-CAR-2612-009', title: 'Raya visual', open: true }] }
    const film = { id: 'l2', folder: 'f2', name: 'Raya footage', kind: 'link', url: 'https://drive.google.com/drive/folders/OPENTOALL', by: 'Ali', at: '2026-12-10T01:00:00Z', known: false, reads: {} }
    const old = { ...logo, id: 'b1', name: 'Old logo', reads: {}, uses: [], gone: '2026-12-20T01:00:00Z' }
    const files = ask.in === 'bin' ? [old] : ask.in === 'missing' ? [film] : ask.in === 'find' ? [logo] : ask.folder === 'f2' ? [film] : [film, logo]
    return { total: files.length, others: 0, files, folders: ask.in === 'bin' ? [{ id: 'd9', sub: 'car', name: 'Old campaign', by: 'Ali', at: '2026-12-20T01:00:00Z' }] : [] }
  },
  mkt_ads_page: { today: '2026-12-25', link: true, project: { track: 'TSK-CAR-2612-009', title: 'Raya visual', sub: 'Carres' }, setup: { every: '2w', startsOn: '2026-11-23', figures: ['spend', 'cpl'], targets: { cpl: 20 }, ads: ['12345678'] },
    reports: [{ no: 1, from: '2026-11-23', until: '2026-12-06', values: { spend: 1000, cpl: 25 }, targets: { cpl: 20 }, note: 'Slow week', by: 'Mei', at: '2026-12-07T02:00:00Z' }] },
  mkt_bill_book: { read: 1, today: '2026-12-25', now: '2026-12-01', from: '2026-07-01', to: '2027-12-01', cos: [{ id: 'car', code: 'CAR', name: 'Carres', group: true }, { id: 'acm', code: 'ACME', name: 'Acme', group: false }], goods: [], own: [{ id: 't', co: 'car', month: '2026-12-01', no: 'HV-INV-202612-0044', total: '14166.05', is: 'sent' }], lines: [
    { id: 'l1', project: launch.trackId, co: 'acm', product: 'p', name: 'Launch pack', note: '', kind: 'one', first: '2026-12-01', last: '2026-12-01', over: 1, rev: 1, items: [], prices: [], tasks: [],
      months: [{ month: '2026-12-01', part: null, amount: 5000, is: 'sent', bill: { id: 'b', on: '2026-12-21', by: 'Mei', no: 'HV-INV-202612-0050', billed: '2026-12-22', paid: null } }] },
    { id: 'l2', project: null, co: 'acm', product: 'p2', name: 'Social', note: 'Raya', kind: 'recurring', first: '2026-11-01', last: null, over: 1, rev: 1, items: [], prices: [{ month: '2026-11-01', amount: 1200.5 }], tasks: [{ id: TASK, code: 'TSK-CAR-2612-009', name: 'Raya visual', done: false }],
      months: [{ month: '2026-11-01', part: null, amount: 1200.5, is: 'open', bill: null }, { month: '2026-12-01', part: null, amount: 1200.5, is: 'open', bill: null }] },
    { id: 'l3', project: null, co: 'car', product: 'p2', name: 'Social', note: 'Dealers', kind: 'recurring', first: '2026-09-01', last: '2026-10-01', over: 1, rev: 2, items: [], prices: [{ month: '2026-09-01', amount: 900 }], tasks: [],
      months: ['09', '10'].map(m => ({ month: `2026-${m}-01`, part: 1, amount: 900, is: 'paid', bill: { id: `b${m}`, on: `2026-${m}-20`, by: 'Mei', no: `HV-INV-2026${m}-0009`, billed: `2026-${m}-28`, paid: `2026-${m}-30` } })) },
  ] },
  mkt_products: { products: [{ id: 'p', code: 'PRD-26001', name: 'Launch pack', kind: 'one', price: '5000', cost: '2000', status: 'active', version: 2, changed: false, live: 1, intake: 'mt', account: '5019', groups: [{ name: '', items: [{ name: '', qty: 2, workflow: 'w1' }] }] }], workflows: [{ id: 'w1', action: 'Image post', tname: 'Standard' }], minutes: [{ id: 'mt', name: 'Kickoff' }], accounts: [{ code: '5019', name: 'Design Income' }] },
  mkt_quote_book: { today: '2026-12-25', items: [{ id: 'q1', cat: 'Video', name: 'Reel', price: 800, cost: 200, days: 5, extra: { col: 'Instagram' } }, { id: 'q2', cat: 'Video', name: '' }], columns: [{ id: 'col', name: 'Platform', kind: 'text' }], clients: [{ id: 'car', code: 'CAR', name: 'Carres' }], people: [{ id: 'ali', name: 'Ali', full: 'ALI BIN ABU' }],
    quotes: [{ id: 'qt', no: 'QT-2612-001', sub: 'car', date: '2026-12-10', valid: 30, discount: 10, status: 'sent', lines: [{ key: 'k', kind: 'item', item: 'q1', name: 'Reel', cat: 'Video', list: 800, cost: 200, qty: 2 }], history: [{ seq: 1, kind: 'sent', rev: 3, at: '2026-12-10', total: 1440, snap: {} }] }] },
  mkt_workflows: { categories: [], groups: [{ key: 'design', name: 'Design' }], workflows: [{ id: 'w1', action: 'Image post', tname: 'Standard', version: 1, changed: true, live: 1, promise: 3, draft: [{ sid: 'a', name: 'Design' }, { sid: 'b', name: 'Check' }], pubStages: [{ sid: 'a', name: 'Design', dept: 'design', sla: 4, who: { mode: 'assign' }, appr: [{ ids: ['mei', 'pic'], rule: 'all' }] }], pubPromise: 3, publishedAt: '2026-12-01T01:00:00Z', publishedBy: 'Mei' }] },
  mkt_minutes_templates: { folders: [], templates: [{ id: 'mt', name: 'Kickoff', version: 1, changed: false, fields: kickoff.template.fields, rules: kickoff.template.rules, published: { name: 'Kickoff', fields: kickoff.template.fields, rules: kickoff.template.rules }, inUse: true }, { id: 'mw', name: 'Weekly', version: 2, rev: 5, changed: true, fields: [...weekly.template.fields, { id: 'z', name: 'Not saved yet', type: 'Long text' }], rules: weekly.template.rules, people: ['mei'] }] },
  mkt_option_lists: { Locations: ['Showroom', 'LRT'] },
  mkt_notices: [{ id: 'n1', title: 'Ali submitted Final art v2 for your approval', body: 'Raya visual', at: '2026-12-21T02:00:00Z', read: false }, { id: 'n2', title: 'Old', at: '2026-12-01T02:00:00Z', read: true }],
  mkt_homes: { me: { staff: 'mei', first: 'Mei', room: null, cups: { ontime: 4, first: 1 }, likes: 2 }, models: [], people: [] },
  mkt_pet: { trophies: [{ track: 'TSK-CAR-2611-001', title: 'Bunting', at: '2026-11-20' }], trophyCount: 1 },
  mkt_new_drafts: [{ id: 'dr', title: 'New standee', sub: 'car', updatedAt: '2026-12-24T09:00:00Z' }],
  mkt_replace_people: [{ id: 'ali', full: 'ALI BIN ABU', first: 'Ali', places: 1 }, { id: 'gone', full: 'SITI', first: 'Siti', places: 1 }],
  mkt_replace_places: { person: { id: 'gone', full: 'SITI', first: 'Siti' }, places: [{ key: 'k', grp: 'hand', role: 'owner', ref: TASK, track: 'TSK-CAR-2612-009', title: 'Raya visual', stage: 'Final art', idx: 1, status: 'accepted', due: '2026-12-22', late: true }] },
  mkt_sub_feed: [{ id: 9, ...reminder, project: { id: TASK, track: 'TSK-CAR-2612-009', title: 'Raya visual', kind: 'quick' } }, { id: 8, at: '2026-12-21T02:00:00Z', actor: 'Ali', action: 'submitted', stage: 1, stageName: 'Final art', version: 'v2', fromTo: 'Mei', project: { id: TASK, track: 'TSK-CAR-2612-009', title: 'Raya visual', kind: 'quick' } }],
  mkt_key_dates: [{ id: 'k1', day: '2026-01-15', name: 'Anniversary', yearly: true }],
  mkt_client_bill: { name: 'Acme Sdn Bhd', phone: '03-1234567' },
  // Marketing's first task was on the 8th: thirteen working days since. Ali finished nine planned days in twelve of them.
  mkt_tracking: ({ p_co, p_spans }: { p_co: string | null; p_spans: object[] }) => ({
    today: '2026-12-25', first: '2026-12-08', me: 'mei', people: team.map(p => ({ ...p, role: null, login: true })), others: {}, subs: [{ ...carres, active: true }, { ...acme, active: true }],
    spans: [0, ...p_spans].map(() => ({ ali: [p_co ? 3 : 9, 12, 1, 5, 3, 4, 3, 4, 1], mei: [0, 13, 0, 0, 0, 0, 0, 1, 0] })), done: [], answers: [{ who: 'mei', name: 'Mei', n: 2, hours: 7 }],
    jobs: [
      { project: TASK, code: task.trackId, name: task.title, sub: 'car', stage: 'Final art', who: 'ali', plan: 2, due: '2026-12-22', lane: 'ok', came: '2026-12-10T02:00:00Z', waits: ['mei'], since: '2026-12-21T02:00:00Z', left: 0 },
      { project: 'd1', code: 'MKT-ACME-2612-001-D01', name: 'Image post 1/2', sub: 'acm', stage: 'Design', who: 'ali', plan: 2, due: '2026-12-31', lane: 'way', came: '2026-12-24T02:00:00Z', waits: [], left: 4 }],
    load: [{ who: 'ali', code: 'MKT-ACME-2612-001-D01', name: 'Image post 1/2', sub: 'acm', stage: 'Design', days: [['2026-12-28', 0.5], ['2026-12-29', 0.5]] }], away: [], holidays: [['2026-12-25', 'Christmas Day']],
  }),
}

// ── Its products: the handoff's own, one of them with everything on it ──
const secret = { path: 'product/c0dec0dec0dec0dec0dec0dec0dec0de/a.jpg', mime: 'image/jpeg' }
const [FULL, PLAIN] = [
  sampleProduct('2990', '2392', {
    off: ['fabrics'], rows: [{ id: 'cover', name: 'Cover', v: 'Comes off, washable at 30°' }, { id: 'care', name: 'Care', v: '' }], photos: [{ id: 'p1', ...secret }],
    homes: [{ id: 'h1', ...secret, area: 'Kajang', lay: 'L-shape', say: 'We love it', ok: true }, { id: 'h2', ...secret, area: 'Klang', lay: '', say: 'Not for anybody', ok: false }],
  }), sampleProduct('2990', 'Annsa')]
const TYPED = sampleProduct('carres', 'Cody')
const GOODS: Record<string, Row[]> = { 2990: [FULL, PLAIN, sampleProduct('2990', 'CODY')], CAR: [TYPED] }
const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '')
ANSWERS.mkt_product_list = ({ p_brand, p_whole }: { p_brand: string; p_whole?: boolean }) => ({ ...sampleShop(p_brand === 'CAR' ? 'carres' : '2990'), rows: GOODS[p_brand].map(r => (p_whole ? r : { ...r, face: null })) })
ANSWERS.mkt_product = ({ p_brand, p_key }: { p_brand: string; p_key: string }) => GOODS[p_brand].find(r => r.key === p_key || flat(String(r.name)) === flat(p_key)) ?? null

/** Marketing's own ledger: the small one PostgreSQL is checked over (tests/member-sql). */
const POOL = JSON.parse(readFileSync('tests/member-sql/marketing-pool.fixture.json', 'utf8')) as { tables: { accounts: object[] }; ledger: object }
ANSWERS.marketing_pool_ledger = POOL.ledger

let missing: string[] = [], refused: string | null = null
const db = {
  rpc: async (fn: string, args: Record<string, unknown> = {}) => {
    if (refused) return { data: null, error: { message: refused } }
    if (!(fn in ANSWERS)) missing.push(fn)
    const answer = ANSWERS[fn]
    return { data: typeof answer === 'function' ? answer(args) : answer ?? null, error: null }
  },
  // The chart of accounts is anybody's to read; no tool here needs another table.
  from: (table: string) => {
    if (table !== 'chart_of_accounts') throw new Error(`no ${table} here`)
    return { select: () => ({ order: async () => ({ data: POOL.tables.accounts, error: null }) }) }
  },
} as unknown as SupabaseClient

const PERF = ['mkt.perf_overview.view', 'mkt.perf_ads.view', 'mkt.perf_products.view', 'mkt.perf_social.view']
const TABS = ['mkt.overview.view', 'mkt.calendar.view', 'mkt.projects.view', ...PERF, 'mkt.tracking.view', 'mkt.pool.view']
const MANAGER = { id: 'u1', name: 'Mei', email: '', role: 'staff', is_active: true, created_at: '', updated_at: '', permissions: ['marketing', 'marketing_pool'], tabs: TABS,
  actions: Object.fromEntries(['marketing.view', 'marketing.create', 'marketing.edit', 'marketing.approve', 'marketing.manage', 'marketing_pool.view', 'marketing_pool.export'].map(a => [a, 'all'])) } as User
const STAFF = { ...MANAGER, id: 'u2', name: 'Ali', permissions: ['marketing'], actions: { 'marketing.view': 'all', 'marketing.edit': 'all' }, tabs: TABS.slice(0, 7) } as User

async function ask(name: string, given: Record<string, unknown> = {}, user: User = MANAGER): Promise<Record<string, unknown>> {
  const tool = MARKETING.find(t => t.name === name)!
  const ctx = { db, user, today: '2026-12-25', month: '2026-12', link: (path: string) => `https://portal.test${path}` }
  return hidePrivate(await asAgent({ db, user }, () => tool.run(readInput(tool, given) as never, ctx))) as Record<string, unknown>
}
const names = (user: User) => MARKETING.filter(t => opensFor(t, { pages: null, user })).map(t => t.name)

beforeEach(() => {
  missing = []
  refused = null
  vi.setSystemTime(new Date('2026-12-25T03:00:00Z'))
})
afterEach(() => {
  vi.useRealTimers()
  expect(missing).toEqual([])
})

describe('whose Marketing tools they are', () => {
  it('gives the manager’s to managers, the pool to its holders, none to anybody outside', () => {
    const managers = ['marketing_tracking', 'marketing_handover', 'marketing_billing', 'marketing_sold', 'marketing_products', 'marketing_quotations', 'marketing_builders', 'marketing_pool']
    expect(names(MANAGER)).toHaveLength(MARKETING.length)
    expect(names(STAFF)).toEqual(names(MANAGER).filter(n => !managers.includes(n)))
    expect(names({ ...STAFF, permissions: ['treasury'], actions: { 'treasury.view': 'all' } })).toEqual([])
  })

  // 27 Dec 2026, the user: "只要是 marketing 的人都可以看到完，除非我关掉".
  it('answers Performance for everybody in Marketing, each page as its box stands', async () => {
    const perf = (...off: string[]) => ({ ...STAFF, tabs: STAFF.tabs!.filter(t => !off.includes(t)) }) as User
    expect(await ask('marketing_performance', { show: 'ads' }, STAFF)).toMatchObject({ totals: { spend: 150.5 } })
    expect(await ask('marketing_performance', { show: 'outlets' }, STAFF)).toMatchObject({ all_outlets: { sales: 9000 }, salespeople: [{ name: 'Ana Lim' }] })
    await expect(ask('marketing_performance', { show: 'ads' }, perf('mkt.perf_ads.view'))).rejects.toThrow('The ads are not open to this account. Of Performance it may ask for: posts, outlets.')
    await expect(ask('marketing_performance', { show: 'outlets' }, perf('mkt.perf_overview.view'))).rejects.toThrow('The outlets are not open to this account')
    await expect(ask('marketing_performance', {}, perf('mkt.perf_social.view'))).rejects.toThrow('The posts are not open to this account')
    // As the AI Connector's own page hands them: a person's tabs less what was taken off.
    const pages = (user: User) => user.tabs!.map(t => t.replace(/\.view$/, ''))
    const offered = (user: User) => MARKETING.filter(t => opensFor(t, { pages: pages(user), user })).map(t => t.name)
    expect(offered(STAFF)).toContain('marketing_performance')
    expect(offered(perf(...PERF))).not.toContain('marketing_performance')
  })

  it('keeps a client’s billing and WhatsApp to managers', async () => {
    expect(await ask('marketing_subsidiary', { subsidiary: 'Acme' })).toMatchObject({ pic: [{ name: 'Kelvin Tan', whatsapp: '0123456789' }], billing_details: ['Acme Sdn Bhd', '03-1234567'] })
    const staff = await ask('marketing_subsidiary', { subsidiary: 'Acme' }, STAFF)
    expect(staff.pic).toEqual([{ name: 'Kelvin Tan' }])
    expect(staff).not.toHaveProperty('billing_details')
  })

  // The user, 27 Dec: "同公司同月已有 invoice 就显示" — as his page has it, for every manager; "leave it first": in no total.
  it('says what Finance invoiced by hand beside the bill, and counts it nowhere', async () => {
    expect(await ask('marketing_billing')).toMatchObject({ total: 6200.5, billed: 5000, invoices_by_finance: { total: 14166.05, invoices: [{ invoice: 'HV-INV-202612-0044', company: 'Carres', amount: 14166.05, state: 'Billed' }] } })
    expect(await ask('marketing_billing', { subsidiary: 'Carres' })).toMatchObject({ total: 0, invoices_by_finance: { total: 14166.05 } })
    for (const other of [{ subsidiary: 'Acme' }, { month: '2026-11' }]) expect(await ask('marketing_billing', other)).not.toHaveProperty('invoices_by_finance')
    expect((await ask('marketing_billing', { month: '2023-01' })).note).toContain('Billing goes back to 2026-07')
  })
})

describe('tasks and dates', () => {
  it('lists what runs by its own page’s reckoning, and one person’s as anybody reads it', async () => {
    expect(await ask('marketing_tasks')).toMatchObject({ counts: { running: 3, late: 1, waiting_for_approval: 2 }, rows: [
      { track_id: 'TSK-CAR-2612-009', status: 'Needs your approval', doing_it: 'Ali Bin Abu', due: '2026-12-22', days_late: 3 }, { track_id: 'MKT-ACME-2612-001-D01-S1', subtask_of: 'Image post 1/2' }, { track_id: 'MKT-ACME-2612-001-D01', stage: 'Stage 1/1 · Design' }] })
    // Ali has the design in hand; the art he handed in waits for Mei, by name and not "you".
    expect((await ask('marketing_tasks', { person: 'ali' })).rows).toMatchObject([{ track_id: 'MKT-ACME-2612-001-D01', status: 'In progress' }])
    expect((await ask('marketing_tasks', { person: 'Ali', show: 'waiting_on_others' })).rows).toMatchObject([{ track_id: 'TSK-CAR-2612-009', status: 'Waiting for Mei' }])
    expect((await ask('marketing_tasks', { person: 'me', status: 'waiting_for_approval' })).rows).toMatchObject([{ track_id: 'TSK-CAR-2612-009', status: 'Needs your approval' }])
    expect((await ask('marketing_tasks', { from: '2026-12-29', to: '2026-12-31' })).rows).toHaveLength(1)
  })

  it('tells finished tasks by who opened them', async () => {
    expect((await ask('marketing_tasks', { show: 'done' })).rows).toHaveLength(2)
    expect((await ask('marketing_tasks', { show: 'done', person: 'me' })).rows).toMatchObject([{ track_id: 'TSK-CAR-2611-001', finished: '2026-11-20' }])
    expect((await ask('marketing_tasks', { show: 'done', person: 'Ali' })).rows).toMatchObject([{ track_id: 'TSK-CAR-2611-002', opened_by: 'Ali Bin Abu' }])
  })

  it('names who or what it could not tell apart, and never guesses', async () => {
    await expect(ask('marketing_tasks', { person: 'Siti' })).rejects.toThrow('There is no person on Marketing\'s team Siti. It is one of: Tan Mei Ling, Ali Bin Abu.')
    await expect(ask('marketing_projects', { subsidiary: 'c' })).rejects.toThrow('Which subsidiary or client is c: Carres, Acme?')
    expect(await ask('marketing_projects', { subsidiary: 'Carres Sdn Bhd' })).toMatchObject({ subsidiary: 'Carres', counts: { open: 1, late: 1 } })
  })

  it('lays the calendar out by day, and the month by who is overloaded', async () => {
    const all = await ask('marketing_calendar')
    expect(all.rows).toMatchObject([
      { day: '2026-12-07', kind: 'Report day', status: 'Published' }, { day: '2026-12-10', what: 'Stage 1 · Draft', status: 'Completed' }, { day: '2026-12-21', what: 'Report #2 · 7 – 20 Dec', status: 'Overdue' },
      { day: '2026-12-22', what: 'Stage 2 · Final art', status: 'Overdue', who: 'Ali Bin Abu' }, { day: '2026-12-26', kind: 'Post day', status: 'In production' },
      { day: '2026-12-28', task: 'Thumbnail', what: 'Sub-task of Image post 1/2', kind: 'Sub-task', who: 'Tan Mei Ling', status: 'Waiting for approval', track_id: 'MKT-ACME-2612-001-D01-S1', subsidiary: 'Acme' },
      { day: '2026-12-29', task: 'Kickoff', what: 'Next meeting', kind: 'Meeting minutes', who: 'Tan Mei Ling', track_id: 'MIN-2612-001', subsidiary: 'Acme' }, { day: '2026-12-31', status: 'Due' }])
    expect(all).toMatchObject({
      counts: { dates: 8, done: 2, overdue: 2 }, public_holidays: [{ day: '2026-12-25', name: 'Christmas Day' }], key_dates: [{ day: '2026-12-30', name: 'Acme’s birthday', subsidiary: 'Acme' }],
      campaigns: [{ id: 'CMP-ACME-2612-001', campaign: '12.12 Sale', from: '2026-12-10', until: '2026-12-13' }, { id: 'CMP-CAR-2612-001', subsidiary: 'Carres' }], open_in_portal: expect.stringContaining('view=days'),
    })
    // Another company's key date and campaign are not this one's.
    expect(await ask('marketing_calendar', { subsidiary: 'Carres' })).toMatchObject({ campaigns: [{ id: 'CMP-CAR-2612-001' }], public_holidays: [{ name: 'Christmas Day' }] })
    expect(await ask('marketing_calendar', { subsidiary: 'Carres' })).not.toHaveProperty('key_dates')
    // A recurring task from New Task: its next run, on the day it is due.
    const usual = ANSWERS.mkt_board as { projects: object[]; stages: object[] }
    ANSWERS.mkt_board = {
      ...usual, stages: [...usual.stages, stage(SERIES, 0, { name: 'Count' })],
      projects: [...usual.projects, { ...task, id: SERIES, trackId: 'RCR-CAR-2612-003', kind: 'recurring', title: 'Stock photos', recur: { status: 'active', runs: ['2026-12-29', '2027-01-05'], rule: { freq: 'weekly', days: [4], every: 1, start: '2026-12-25', endMode: 'never', first: '2026-12-31', lead: 2 } } }],
    }
    const runs = await ask('marketing_calendar', { search: 'stock photos' })
    ANSWERS.mkt_board = usual
    expect(runs.rows).toMatchObject([{ day: '2026-12-31', task: 'Stock photos', what: 'Run 1 · Count · opens 29 Dec', kind: 'Recurring task · next run', status: 'Scheduled' }])
    const posts = await ask('marketing_calendar', { kind: 'posts', open_only: true })
    expect(posts.rows).toMatchObject([{ task: 'Raya visual', what: 'Post day · In production' }])
    expect(posts).not.toHaveProperty('campaigns')
    expect((await ask('marketing_calendar', { person: 'me', open_only: true })).rows).toMatchObject([{ task: 'Raya visual', kind: 'Report day' }, { task: 'Thumbnail' }, { task: 'Kickoff' }])
    expect(await ask('marketing_month')).toMatchObject({ needs_attention: [{ track_id: 'TSK-CAR-2612-009', late: true }], workload: { people_with_work: 1, by_person: [{ person: 'Ali Bin Abu', days: 6 }] } })
  })

  // 2026-12-31 — Loo: "PIC … 它更多的形式是 like person in charge"; "写 working day 跟 normal day".
  it('says who is in charge of a task, with a stage of it or without, and that its days are every day', async () => {
    const [board, one] = [ANSWERS.mkt_board as { projects: { id: string }[] }, ANSWERS.mkt_project as (a: { p_key: string }) => { project: object } | null]
    const more = { inCharge: ['ali', 'mei'], everyDay: true }
    ANSWERS.mkt_board = { ...board, projects: board.projects.map(p => (p.id === TASK ? { ...p, ...more } : p)) }
    ANSWERS.mkt_project = (a: { p_key: string }) => { const page = one(a); return page && { ...page, project: { ...page.project, ...more } } }
    try {
      expect((await ask('marketing_tasks', { search: 'raya visual' })).rows).toMatchObject([{ track_id: 'TSK-CAR-2612-009', in_charge: 'Ali Bin Abu, Tan Mei Ling' }])
      expect(await ask('marketing_project', { project: 'TSK-CAR-2612-009' })).toMatchObject({ in_charge: 'Ali Bin Abu, Tan Mei Ling', days_counted: 'Every day, weekends too', stages: [{ days: 2 }, { days: 2 }] })
      const space = await ask('my_marketing_space')
      expect(space).toMatchObject({ counts: { Approval: 1, 'In charge': 1 }, lanes: { 'In charge': [{ track_id: 'TSK-CAR-2612-009', with: 'Mei', all_due: '2026-12-22' }] } })
    } finally { Object.assign(ANSWERS, { mkt_board: board, mkt_project: one }) }
    const page = await ask('marketing_project', { project: 'TSK-CAR-2612-009' })
    expect(['in_charge', 'days_counted'].filter(k => k in page)).toEqual([])
  })

  it('says how full each person is, and what is late, for the team and the manager', async () => {
    // What waits for somebody's yes is in nobody's hands: Ali has the design, Mei nothing — anybody in Marketing may ask.
    expect((await ask('marketing_team', {}, STAFF)).people).toMatchObject([{ person: 'Ali Bin Abu', in_hand: 1, tasks: [{ track_id: 'MKT-ACME-2612-001-D01', state: 'Ongoing', due: '2026-12-31' }] }, { person: 'Tan Mei Ling', in_hand: 0 }])
    const all = await ask('marketing_tracking', { state: 'overdue' })
    expect(all).toMatchObject({
      figures_over: { from: '2026-12-08', to: '2026-12-25' }, compared_with: null, counts: { overdue: 1, at_risk: 0, on_track: 1, waiting_for_approval: 1 },
      team: { productivity_percent: 36, days_of_work_finished: 9, working_days: 25, answers_take_hours: 3.5 },
      by_person: [{ person: 'Ali Bin Abu', productivity_percent: 75, leave_days_taken_off: 1, stages_finished: 5, on_time_percent: 75, handed_in_by_the_due_date: '3 of 4', first_time_ok_percent: 75, jobs_in_hand: 2, next_free: '30 Dec' },
        { person: 'Tan Mei Ling', role: 'Marketing manager', productivity_percent: 0, stages_finished: 0, on_time_percent: 0, handed_in_by_the_due_date: '0 of 1' }],
      rows: [{ track_id: 'TSK-CAR-2612-009', doing_it: 'Ali Bin Abu', waits_for: 'Tan Mei Ling', state: 'Overdue', why: 'Waiting for Mei’s yes, due 22 Dec', due: '2026-12-22', days_late: 3 }],
    })
    expect(all.rows).toHaveLength(1)
    // One company's is a share of the time; a week has no percentage; one person's jobs are theirs.
    expect((await ask('marketing_tracking', { subsidiary: 'Carres' })).by_person).toMatchObject([{ person: 'Ali Bin Abu', share_of_time_percent: 25 }, { person: 'Tan Mei Ling', share_of_time_percent: 0 }])
    const week = await ask('marketing_tracking', { period: 'last_7_days', person: 'Ali' })
    expect(week).toMatchObject({ person: 'Ali Bin Abu', figures_over: { from: '2026-12-19', to: '2026-12-25' }, by_person: [{ days_of_work_finished: 9 }], open_in_portal: 'https://portal.test/marketing/tracking?days=2026-12-19%7E2026-12-25&who=ali' })
    expect((week.by_person as object[])[0]).not.toHaveProperty('productivity_percent')
    expect(week.rows).toHaveLength(2)
    const usual = ANSWERS.mkt_tracking as (a: object) => { jobs: object[] }
    // Passed on after its day: he has his own to do it, and the plan is behind (2026-12-27).
    ANSWERS.mkt_tracking = (a: object) => { const r = usual(a); return { ...r, jobs: r.jobs.map((j, i) => (i ? j : { ...j, lane: 'todo', waits: [], since: null, due: '2026-12-29', planned: '2026-12-22', left: 2, came: '2026-12-24T02:00:00Z' })) } }
    expect(await ask('marketing_tracking', { state: 'overdue' })).toMatchObject({ counts: { overdue: 0, at_risk: 1 }, rows: [] })
    const [behind] = (await ask('marketing_tracking', { state: 'at_risk' })).rows as object[]
    expect(behind).toMatchObject({ track_id: 'TSK-CAR-2612-009', doing_it: 'Ali Bin Abu', state: 'At risk', why: '3 days behind the plan', due: '2026-12-29', planned_for: '2026-12-22', days_behind_the_plan: 3 })
    expect(behind).not.toHaveProperty('days_late')
    // Waited for: a client's PIC is said to be one, somebody who left the team is not.
    ANSWERS.mkt_tracking = (a: object) => { const r = usual(a); return { ...r, others: { zul: 'ZUL' }, jobs: r.jobs.map((j, i) => ({ ...j, lane: 'ok', waits: [i ? 'pic' : 'zul'], pic: 'KELVIN TAN', since: '2026-12-24T02:00:00Z' })) } }
    const waiting = (await ask('marketing_tracking')).rows as { waits_for: string }[]
    ANSWERS.mkt_tracking = usual
    expect(waiting.map(j => j.waits_for)).toEqual(['Zul', 'Kelvin Tan (PIC)'])
    expect(await ask('marketing_handover', { person: 'Siti' })).toMatchObject({ places: 1, stands_in: [{ where: 'In Siti’s hands now', places: [{ what: 'Raya visual — Stage 2 Final art', late: true }] }] })
  })

  it('a due date is one’s own: what came late has its own, the plan’s beside it and how far that is behind', async () => {
    const usual = ANSWERS.mkt_board as { stages: { project: string }[]; subtasks: object[] }
    const page = ANSWERS.mkt_project as (a: object) => { stages: object[] }
    // Ali's Design was planned for the 22nd and came to him on the 24th, with four working days of its own; Mei's Thumbnail came back late.
    ANSWERS.mkt_board = { ...usual, stages: usual.stages.map(s => (s.project === 'd1' ? { ...s, dueOn: '2026-12-22', dayOn: '2026-12-31' } : s)), subtasks: usual.subtasks.map(t => ({ ...t, status: 'revising', dueOn: '2026-12-23', dayOn: '2026-12-28' })) }
    ANSWERS.mkt_project = (a: object) => { const p = page(a); return { ...p, stages: p.stages.map((s, i) => (i === 1 ? { ...s, status: 'accepted', submittedAt: null, dayOn: '2026-12-29' } : s)) } }
    const mine = { track_id: 'MKT-ACME-2612-001-D01', due: '2026-12-31', planned_for: '2026-12-22', days_behind_the_plan: 3 }
    const [tasks, team, my, on, one] = [
      await ask('marketing_tasks', { search: 'image post' }), await ask('marketing_team', { person: 'Ali' }), await ask('my_marketing_space'),
      await ask('marketing_calendar', { person: 'me', open_only: true }), await ask('marketing_project', { project: 'raya visual' }),
    ]
    ANSWERS.mkt_board = usual
    ANSWERS.mkt_project = page
    for (const rows of [tasks.rows, (team.people as { tasks: object[] }[])[0].tasks]) {
      const [row] = (rows as { track_id: string }[]).filter(r => r.track_id === mine.track_id)
      expect(row).toMatchObject(mine)
      expect(row).not.toHaveProperty('days_late')
    }
    expect(JSON.stringify(my)).toContain('"due":"2026-12-28","planned_for":"2026-12-23","days_behind_the_plan":2')
    expect((on.rows as { task: string; day: string }[]).filter(r => r.task === 'Thumbnail')).toMatchObject([{ day: '2026-12-28' }])
    expect(one).toMatchObject({ days_behind_the_plan: 3, stages: [{ stage: 1 }, { stage: 2, due: '2026-12-29', planned_for: '2026-12-22', days_behind_the_plan: 3 }] })
    expect([one, (one.stages as object[])[1]].map(x => 'days_late' in x)).toEqual([false, false])
  })

  it('somebody who has left: what is still theirs says so, and nobody is told to give them more (2026-12-27)', async () => {
    const [usual, page, track] = [ANSWERS.mkt_board as { team: { id: string }[] }, ANSWERS.mkt_project as (a: object) => { team: { id: string }[] }, ANSWERS.mkt_tracking as (a: object) => { people: { id: string }[] }]
    const goes = <T extends { id: string }>(all: T[]) => ({ team: all.filter(x => x.id !== 'ali'), gone: all.filter(x => x.id === 'ali').map(x => ({ ...x, left: '2026-12-18' })) })
    ANSWERS.mkt_board = { ...usual, ...goes(usual.team) }
    ANSWERS.mkt_project = (a: object) => { const p = page(a); return { ...p, ...goes(p.team) } }
    ANSWERS.mkt_tracking = (a: object) => { const r = track(a); return { ...r, people: r.people.map(x => (x.id === 'ali' ? { ...x, login: false, left: '2026-12-18' } : x)), left: { ali: '2026-12-18' }, began: { ali: '2026-10-01' } } }
    // By name, too (the review of #1384, 10).
    const his = [await ask('marketing_tasks', { person: 'Ali' }), await ask('marketing_team', { person: 'Ali' }), await ask('marketing_calendar', { person: 'Ali' }), await ask('marketing_projects', { person: 'Ali' })]
    const [team, dash, one, task] = [await ask('marketing_team'), await ask('marketing_tracking'), await ask('marketing_tracking', { person: 'Mei' }), await ask('marketing_project', { project: 'raya visual' })]
    ANSWERS.mkt_board = usual
    ANSWERS.mkt_project = page
    ANSWERS.mkt_tracking = track
    expect(his.map(x => x.person ?? (x.people as { person: string }[])[0].person)).toEqual(Array(4).fill('Ali Bin Abu'))
    expect(his[1].people).toMatchObject([{ has_left: '2026-12-18', in_hand: 1 }])
    expect(team.people).toMatchObject([{ person: 'Ali Bin Abu', has_left: '2026-12-18', in_hand: 1 }, { person: 'Tan Mei Ling', in_hand: 0 }])
    expect(dash.by_person).toMatchObject([{ person: 'Ali Bin Abu', has_left: '2026-12-18', productivity_percent: 75, jobs_in_hand: 2 }, { person: 'Tan Mei Ling' }])
    expect((dash.by_person as object[])[0]).not.toHaveProperty('next_free')
    expect(dash.rows).toMatchObject([{ doing_it: 'Ali Bin Abu (left 2026-12-18)', waits_for: 'Tan Mei Ling' }, { doing_it: 'Ali Bin Abu (left 2026-12-18)', state: 'At risk', why: 'Ali left 18 Dec' }])
    // Whoever has finished nothing yet has no percentages, and is in nobody's average: the team's is Ali's.
    expect(dash).toMatchObject({ team: { productivity_percent: 75, working_days: 12 }, by_person: [{}, { person: 'Tan Mei Ling', nothing_finished_yet: true, jobs_in_hand: 0 }] })
    expect((one.by_person as object[])[0]).not.toHaveProperty('productivity_percent')
    expect(task.stages).toMatchObject([{ doing_it: 'Ali Bin Abu', state: 'Done' }, { doing_it: 'Ali Bin Abu (left 2026-12-18)' }])
  })
})

describe('one project', () => {
  it('tells a task stage by stage: who, when, what was filled in, and what happened without the daily reminders', async () => {
    const one = await ask('marketing_project', { project: 'raya visual', whole_log: true })
    expect(one).toMatchObject({
      track_id: 'TSK-CAR-2612-009', kind: 'Quick task · Ads', subsidiary: 'Carres', status: 'Waiting for approval', days_late: 3, now_with: 'Mei', owner: 'Tan Mei Ling', what_to_do: 'A3 and A4', free_space: '[done] Ask for the logo',
      stages: [
        { stage: 1, name: 'Draft', state: 'Done', finished: '2026-12-09 11:00', notes: 'Blue version', links: ['Mood board (Dropbox)'],
          answers: [{ field: 'Key visual', answer: 'kv.png, Google Drive' }, { field: 'Sizes', answer: [{ Size: 'A3', By: 'Ali Bin Abu' }] }, { field: 'Checked', answer: 'Yes' }, { field: 'Paid post', answer: 'No' }, { field: 'Where', answer: 'Showroom, LRT' }] },
        { stage: 2, state: 'Waiting for approval', approval: 'Mei', days_late: 3, version: 2 },
      ],
      subtasks: [{ track_id: 'TSK-CAR-2612-009-S1', subtask: 'Thumbnail', stage: 'Final art', due: '2026-12-20', status: 'Delivered, waiting for its review', delivered: ['thumb.png'] }],
      library_files: ['Logo (Brandbook)'], contents: [{ id: 'SOC-0003' }], late_reminders_sent: 2, formal_log: { records: 1 },
      trail: ['2026-12-21 10:00 Ali submitted Final art v2 → Mei', '2026-12-08 09:00 Mei created quick task "Raya visual" · 2 stages'],
    })
    // A sub-task's own ID opens its task.
    expect(await ask('marketing_project', { project: 'tsk-car-2612-009-s1' })).toMatchObject({ track_id: 'TSK-CAR-2612-009' })
    expect(await ask('marketing_project', { project: 'RCR-CAR-2612-001-R02' })).toMatchObject({ kind: 'Run 2 of a recurring task · Ads', repeats: { rule: 'Opens every week on Monday', runs_in_all: 2, runs: [{ run: 1, status: 'Done' }, { run: 2, opens: '2026-12-14' }] } })
  })

  it('tells a product project: its product, the PIC’s answer, its deliverables, its amount, its minutes in full', async () => {
    const minutes = { title: 'Kickoff', attended: ['Tan Mei Ling', 'Ali Bin Abu'], signed_by: ['Tan Mei Ling'], meeting_notes: 'Before Raya', written: [
      { field: 'Meeting date', answer: '2026-12-02' }, { field: 'Decisions', answer: 'Go with blue' }, { field: 'Action items', answer: [{ What: 'Book the venue', Who: 'Ali Bin Abu' }] }, { field: 'Campaign period', answer: '2026-12-24 to 2026-12-30' }] }
    expect(await ask('marketing_project', { project: 'mkt-acme-2612-001' })).toMatchObject({
      status: 'In progress', pic: 'Kelvin Tan', product: { name: 'Launch pack', sold: 'Once' }, pic_answer: { answer: 'Approved', by: 'Kelvin Tan' }, deliverables_done: '1 of 2', billing: { amount: 5000 }, minutes: [minutes],
      deliverables: [{ status: 'Stage 1 of 1 · Design · Ali', due: '2026-12-31' }, { status: 'Done' }],
    })
    expect(await ask('marketing_minutes', { search: 'blue' })).toMatchObject({ in_full: { ...minutes, status: 'Completed' }, rows: [{ day: '2026-12-02', attended: ['Mei', 'Ali'] }] })
  })

  // Loo, 28 Dec 2026 (A1): the task's page said 4 Jan, asked here it was 1 Jan; its line in the minutes went by the day typed.
  it('says one due date: a task’s is its last stage’s, as its page says it, and so is that of the action item it was made of', async () => {
    const { mkt_minutes_whole: minutes, mkt_project: whole } = ANSWERS as Record<string, (a: { p_key: string }) => Record<string, unknown> & { stages: object[] }>
    Object.assign(ANSWERS, {
      mkt_minutes_whole: (a: { p_key: string }) => ({ ...minutes(a), links: [{ id: TASK, trackId: 'TSK-CAR-2612-009', title: 'Raya visual', sub: 'car', item: 'd', due: '2026-12-30' }] }),
      mkt_project: (a: { p_key: string }) => { const p = whole(a); return { ...p, stages: p.stages.map((x, i) => (i === p.stages.length - 1 ? { ...x, dueOn: '2027-01-04' } : x)) } },
    })
    try {
      expect(JSON.stringify(await ask('marketing_minutes', { search: 'min-2612-002' }))).toContain('{"What":"Book the van","Who":"Ali","Due":"2026-12-30"}')
      expect(await ask('marketing_project', { project: 'raya visual' })).toMatchObject({ track_id: 'TSK-CAR-2612-009', due: '2027-01-04' })
    } finally {
      Object.assign(ANSWERS, { mkt_minutes_whole: minutes, mkt_project: whole })
    }
  })

  it('lists the minutes of every meeting; those that stand on their own in full, by their ID', async () => {
    expect(await ask('marketing_minutes')).toMatchObject({ rows: [{ id: 'MIN-2612-002', status: 'Completed', linked_to: ['TSK-CAR-2612-009 Raya visual'], written_by: 'Mei' }, { title: 'Kickoff', subsidiary: 'Acme' }] })
    const read = await ask('marketing_minutes', { search: 'min-2612-002' })
    expect(read).toMatchObject({
      open_in_portal: 'https://portal.test/marketing/meeting-minutes/MIN-2612-002',
      in_full: {
        id: 'MIN-2612-002', title: 'Weekly catch-up', written_by: 'Mei', attended: ['Mei', 'Ali', 'Siti', 'Kai'], linked_to: ['TSK-CAR-2612-009 Raya visual'], campaigns: ['CMP-CAR-2612-001 CNY sofa subscription'],
        signed_by: ['Mei, 2026-12-22 16:00 (before the last change)', 'Ali, 2026-12-23 11:00'], was_there_and_did_not_sign: ['Siti'], was_there_and_has_no_login: ['Kai'],
        // Each at the time it was changed itself; a day whose year alone was put right is said with it.
        changed_after_done: [{ by: 'Ali', when: '2026-12-23 10:10', changes: [{ section: 'Decisions', when: '2026-12-23 10:05', before: 'Post on 27 Dec', after: 'Post on 28 Dec' }, { section: 'People', after: 'Siti' }] },
          { by: 'Mei', when: '2026-12-22 17:00', changes: [{ section: 'Date', before: '22 Dec 2025', after: '22 Dec 2026' }] }],
        written: [{ field: 'Discussion', answer: [{ Topic: 'Raya visual', Notes: 'Blue it is' }] }, { field: 'Decisions', answer: ['Post on 28 Dec'] }, { field: 'Action items', answer: [{ What: 'Book the van', Who: 'Ali', Due: '2026-12-28' }] }, { field: 'Photos', answer: ['van.jpg'] }],
      },
    })
    expect(JSON.stringify(read)).toContain('{"section":"People","after":"Siti"}')
  })
})

describe('campaigns', () => {
  it('answers what a company’s offer is and until when, from the list alone', async () => {
    const open = await ask('marketing_campaigns', { subsidiary: 'carres' })
    expect(open).toMatchObject({ subsidiary: 'Carres', open_in_portal: 'https://portal.test/marketing/projects', rows: [{
      id: 'CMP-CAR-2612-001', campaign: 'CNY sofa subscription', type: 'Festive', status: 'Planned', from: '2026-12-29', until: '2027-02-05', days: 39, theme: 'Reunion dinner on a new sofa', products: ['Booqit', 'Velvet cushion'],
      what_the_customer_gets: ['Discount: First month free', 'Voucher: Next visit, RM 100, 200 in stock, min. 1 item'], tasks: 1 }] })
    expect((await ask('marketing_campaigns')).rows).toHaveLength(1)
    expect((await ask('marketing_campaigns', { search: 'booqit festive' })).rows).toHaveLength(1)
  })

  it('…by its state, or by days — the ended ones too, once a day is given', async () => {
    expect((await ask('marketing_campaigns', { show: 'ended' })).rows).toMatchObject([{ campaign: '12.12 Sale', status: 'Ended' }])
    expect((await ask('marketing_campaigns', { show: 'all' })).rows).toMatchObject([{ status: 'Planned' }, { status: 'Ended' }])
    expect((await ask('marketing_campaigns', { from: '2026-12-12', to: '2026-12-12' })).rows).toMatchObject([{ campaign: '12.12 Sale' }])
    await expect(ask('marketing_campaigns', { from: '2026-12-12', to: '2026-12-01' })).rejects.toThrow('from is after to')
  })

  it('tells one whole, by its ID or its name, and says what nobody has written', async () => {
    const one = await ask('marketing_campaign', { campaign: 'cny sofa' })
    expect(one).toMatchObject({
      id: 'CMP-CAR-2612-001', campaign: 'CNY sofa subscription', company: 'Carres', products: ['Booqit (Sofa)', 'Velvet cushion'], period: '29 Dec 2026 to 5 Feb 2027, 39 days', status: 'Starts on 29 Dec 2026', until: '2027-02-05', nothing_written_for: ['Photos'],
      tasks: [{ track_id: 'TSK-CAR-2612-009', task: 'Raya visual', status: 'Waiting for approval', stage: 'Final art', doing_it: 'Ali', due: '2026-12-22', days_late: 3 }], open_in_portal: 'https://portal.test/marketing/campaigns/CMP-CAR-2612-001',
    })
    expect(await ask('marketing_campaign', { campaign: 'cmp-car-2612-001' })).toMatchObject({ campaign: 'CNY sofa subscription' })
    await expect(ask('marketing_campaign', { campaign: 'CMP-CAR-2612-009' })).rejects.toThrow('There is no campaign CMP-CAR-2612-009')
    await expect(ask('marketing_campaign', { campaign: 'Deepavali' })).rejects.toThrow('It is one of: 12.12 Sale (Acme, CMP-ACME-2612-001), CNY sofa subscription')
  })
})

// 2026-12-27 — Marketing View v2, note 07.
describe('comments', () => {
  it('tells what was said on a page: on which part, by whom, open or resolved', async () => {
    const all = await ask('marketing_comments', { page: 'tsk-car-2612-009' })
    expect(all).toMatchObject({ id: 'TSK-CAR-2612-009', page: 'Raya visual', open: 1, resolved: 1, open_in_portal: 'https://portal.test/marketing/projects/TSK-CAR-2612-009#talk' })
    expect(all.conversations).toEqual([
      { about: 'Key visual', on_a_spot_of_the_photo: true, status: 'Open', said: ['2026-12-22 11:00 Mei Ling: Move the sofa left?', '2026-12-22 11:20 Ali: Done, see v2'] },
      { about: 'The whole page', quotes: 'A3 and A4', status: 'Resolved', resolved_by: 'Mei Ling', resolved: '2026-12-21', said: ['2026-12-21 10:00 Ali: Two sizes only?'] },
    ])
    expect((await ask('marketing_comments', { page: 'TSK-CAR-2612-009', show: 'open' })).conversations).toHaveLength(1)
    // By a task's title too; a page that is not there is said.
    expect(await ask('marketing_comments', { page: 'raya visual' })).toMatchObject({ id: 'TSK-CAR-2612-009' })
    await expect(ask('marketing_comments', { page: 'CMP-CAR-2612-077' })).rejects.toThrow('There is no page CMP-CAR-2612-077')
  })
})

describe('what is kept', () => {
  it('names files and says a guest link is out, never the link', async () => {
    expect((await ask('marketing_library')).rows).toMatchObject([
      { file: 'Raya footage', kind: 'Link', kept_on: 'Google Drive', folder: 'Brand / Footage', contents_known: false }, { file: 'Logo', kind: 'Photo', size: '2 KB', folder: 'Brand', subsidiary: 'Carres', added_by: 'Mei', guest_link: 'Never expires' },
    ])
    expect((await ask('marketing_library', { show: 'folders' })).rows).toMatchObject([{ folder: 'Brand', files: 2, newest_file: '2026-12-10' }, { folder: 'Brand / Footage', files: 1 }])
    expect((await ask('marketing_library', { show: 'recently_deleted' })).rows).toMatchObject([{ folder: 'Old campaign', deleted_by: 'Ali' }, { file: 'Old logo', gone_for_good_in_days: 55 }])
  })

  it('says what is in a file — what it shows, the words on it — and which of them nobody knows yet', async () => {
    const found = await ask('marketing_library', { search: 'carres in red', subsidiary: 'CAR' })
    expect(found.rows).toMatchObject([{ file: 'Logo', shows: 'The word Carres in red', words_on_it: 'CARRES', used_in: ['TSK-CAR-2612-009 Raya visual'] }])
    expect(found.open_in_portal).toContain('/marketing/library?co=CAR&q=carres')
    expect((await ask('marketing_library', { show: 'not_read_yet' })).rows).toMatchObject([{ file: 'Raya footage' }])
    expect((await ask('marketing_library', { folder: 'Footage' })).rows).toMatchObject([{ file: 'Raya footage' }])
    expect((await ask('marketing_library', { show: 'companies', subsidiary: 'Carres' })).rows).toMatchObject([{ company: 'Carres', vision: 'Rest first', folders: ['Brand'], files: 2 }])
    // One nothing new is for says so; of the others nothing is said.
    expect((await ask('marketing_library', { show: 'companies' })).rows.map((r: Record<string, unknown>) => r.not_offered_for_new_work ?? null)).toEqual([null, true])
    await expect(ask('marketing_library', { folder: 'Nowhere' })).rejects.toThrow()
  })

  it('lists ideas and contents, a content’s script once it is the only one', async () => {
    expect((await ask('marketing_ideas', { subsidiary: 'CAR' })).rows).toMatchObject([{ idea: 'Sofa in the rain', subsidiary: 'Carres', by: 'Ali' }])
    expect(await ask('marketing_contents', { stage: 'winning' })).toMatchObject({ counts: { 'Video Ads': { total: 1, by_stage: { Winning: 1 } } }, in_full: { script: 'SCENE 1' }, rows: [{ id: 'VID-0007', stage: 'Winning', launch_date: '2026-12-18', tasks: ['TSK-CAR-2612-009 · Raya visual · 2 of 2 · Final art'] }] })
  })

  it('puts an Ads report’s figures against their targets, and says which report is due', async () => {
    expect((await ask('marketing_ads')).reports).toMatchObject([{ track_id: 'TSK-CAR-2612-009', reports: 'Every 2 weeks', sent: 1, overdue: ['#2 (7 – 20 Dec), due 2026-12-21'] }])
    expect(await ask('marketing_ads', { project: 'TSK-CAR-2612-009' })).toMatchObject({ targets: { cost_per_lead_at_most: 20 }, report: [
      { no: 3, state: 'Running' }, { no: 2, state: 'Due, not sent yet' }, { no: 1, state: 'Sent', figures: [{ figure: 'Spend', value: 1000, unit: 'RM' }, { figure: 'Cost per lead', value: 25, against: 'Target RM 20 · above' }] }] })
    await expect(ask('marketing_ads', { project: 'MKT-ACME-2612-001-D01' })).rejects.toThrow('There is no project')
  })

  it('leaves what Meta would not say out, with Meta’s own words for it', async () => {
    const posts = await ask('marketing_performance')
    expect(posts).toMatchObject({ not_read_from_meta: ['@carres · views, reach: (#10) Application does not have permission'], totals: { posts: 2, views: 900, likes: 40, engagement: 45, without: ['Instagram of Carres, views, reach: 1 – 25 Dec'], as_meta_last_gave_them: ['Facebook of Carres: 2026-12-25 16:50'] }, by_page: [{ page: 'Carres' }, { page: '@carres' }] })
    expect((posts.rows as object[])[0]).not.toHaveProperty('views')
    // As the page: a campaign that is not the outlet's money is listed, and in no total.
    expect(await ask('marketing_performance', { show: 'ads' })).toMatchObject({
      totals: { ads: 2, spend: 150.5, inquiries: 12, cost_per_inquiry: 12.54, without: ['The ads of Kelana Jaya: 25 Dec'], as_meta_last_gave_them: ['The ads of Kelana Jaya: 2026-12-24 16:50'] },
      by_campaign: [{ campaign: 'Raya', counts_as: 'Lead Gen', spend: 150.5, inquiries: 12 }, { campaign: 'Hiring', counts_as: 'Excluded', spend: 40 }],
      rows: [{ ad: 'Raya video', spend: 120.5, cost_per_inquiry: 10.04, type: 'Video' }, { ad: 'Join us' }, { ad: 'Raya image' }],
    })
    await expect(ask('marketing_performance', { month: '2027-01' })).rejects.toThrow('still to come')
  })

  it('answers from money to sales as the Overview works it out, outlet by outlet', async () => {
    const got = await ask('marketing_performance', { show: 'outlets' })
    expect(got).toMatchObject({
      from: '2026-12-01', to: '2026-12-25',
      all_outlets: { sales: 9000, orders: 5, orders_without_an_amount: 2, average_order: 1800, ad_spend: 1000, roas: 9, inquiries: 35, cost_per_inquiry: 27.71, visits: 6, visits_from_ads: 5, visits_organic: 1, inquiries_from_ads: 35, visit_rate_pct: 14.29, orders_of_visits_pct: 83.33, ad_spend_of_sales_pct: 11.11 },
      days_before: { from: '2026-11-01', to: '2026-11-25', sales: 4000, ad_spend: 200 }, salespeople: [{ name: 'Ana Lim', outlet: 'Kelana Jaya', visits: 4, orders: 2, sales: 7000 }],
      rows: [{ outlet: 'Kelana Jaya', brand: 'Carres', sales: 9000, days_before: { sales: 4000 } }, { outlet: 'Petaling Jaya', orders: 2, orders_without_an_amount: 2 }],
    })
    // Two orders, and neither has its amount: what was sold is not known, never nought.
    expect((got.rows as object[])[1]).not.toHaveProperty('sales')
    expect(await ask('marketing_performance', { show: 'outlets', search: 'carres' })).toMatchObject({ all_outlets: { ad_spend: 300 }, rows: [{ outlet: 'Kelana Jaya' }] })
    await expect(ask('marketing_performance', { show: 'outlets', month: '2025-06' })).rejects.toThrow('The outlets are read from 2025-12-01 on.')
    expect(got).not.toHaveProperty('inquiries_nobody_counted')
  })
  it('says which days nobody counted the inquiries of and that 2990’s orders were not read, and works no rate out of them', async () => {
    Object.assign(outlets, { noOrders: '2990’s orders could not be read. Try again in a moment.', unsaid: [{ from: '2026-12-01', to: '2026-12-06' }] })
    try {
      const got = await ask('marketing_performance', { show: 'outlets' })
      expect(got).toMatchObject({
        inquiries_nobody_counted: ['Petaling Jaya: 1 – 6 Dec'], orders_not_read: '2990’s orders could not be read. Try again in a moment. Its sales here are the visit log\'s.',
        all_outlets: { ad_spend: 1000, inquiries: 15, cost_per_inquiry: 18 },
      })
      expect((got.rows as object[])[1]).not.toHaveProperty('inquiries')
      // The month before is whole: held against it, a rate of Kelana Jaya's alone would read as a rise or a fall.
      expect(got.days_before).toMatchObject({ ad_spend: 200, visits: 4 })
      for (const key of ['inquiries', 'cost_per_inquiry', 'inquiries_from_ads', 'visit_rate_pct']) expect(got.days_before).not.toHaveProperty(key)
    } finally { Object.assign(outlets, { noOrders: null, unsaid: [] }) }
  })
  // 27 Dec 2026, Meta busy: a rise or a fall against days that had it would be its silence.
  it('names the days nobody has the ad spend of, says from when the rest is, and leaves out of the days before what cannot be held against them', async () => {
    const day = { from: '2026-12-25', to: '2026-12-25' }
    Object.assign(outlets, { unsaid: [day], unspent: [day], late: Date.parse('2026-12-24T08:50:00Z') })
    try {
      const got = await ask('marketing_performance', { show: 'outlets' })
      expect(got).toMatchObject({ ad_spend_not_known: ['Petaling Jaya: 25 Dec'], inquiries_nobody_counted: ['Petaling Jaya: 25 Dec'], ad_figures_as_meta_last_gave_them: ['Petaling Jaya: 2026-12-24 16:50'], all_outlets: { ad_spend: 1000 }, days_before: { sales: 4000 } })
      for (const key of ['ad_spend', 'roas', 'inquiries', 'cost_per_inquiry', 'cost_per_order']) expect(got.days_before).not.toHaveProperty(key)
      // Kelana Jaya's are whole: they are held against each other.
      expect((got.rows as { days_before: object }[])[0].days_before).toMatchObject({ ad_spend: 200, inquiries: 20 })
    } finally { Object.assign(outlets, { unsaid: [], unspent: [], late: null }) }
  })

  it('answers the person’s own space', async () => {
    const space = await ask('my_marketing_space')
    // The page's own lanes, one task in one of them.
    expect(space).toMatchObject({
      month: '2026-12', counts: { Assigned: 0, Pending: 0, Ongoing: 0, Approval: 1, 'Coming soon': 0, Waiting: 1, 'In charge': 0, Done: 0 },
      lanes: { Approval: [{ track_id: 'TSK-CAR-2612-009', stage: 'Final art', due: '2026-12-22', days_late: 3, from: 'Ali', next_step: 'Review' }], Waiting: [{ track_id: 'MKT-ACME-2612-001-D01-S1', subtask_of: 'Image post 1/2', with: 'Ali' }] },
      this_week: { from: '2026-12-21', to: '2026-12-27', to_do: [{ track_id: 'TSK-CAR-2612-009', state: 'Needs your approval', late: true }], done: [] },
      unread_notices: [{ notice: 'Ali submitted Final art v2 for your approval' }], finished_this_quarter: 1, my_drafts: [{ title: 'New standee', for: 'Carres' }],
    })
    expect(Object.keys(space.lanes as object)).toEqual(['Approval', 'Waiting'])
    // The shelf of its Home: each trophy, how it is won, how far this quarter.
    expect(space.my_trophies).toHaveLength(6)
    expect((space.my_trophies as object[]).slice(0, 2)).toEqual([
      { trophy: 'On time', for: 'Stages finished by the due day', count: 4, won: true }, { trophy: 'First try', for: 'Approved with no changes', count: 1, won: false },
    ])
    // Another month: what is due in it, no week.
    const next = await ask('my_marketing_space', { month: '2027-01' })
    expect(next).toMatchObject({ month: '2027-01', counts: { Approval: 0, Waiting: 0 }, open_in_portal: 'https://portal.test/marketing?month=2027-01' })
    expect(next).not.toHaveProperty('this_week')
  })
})

describe('its products, as a customer may be told of them', () => {
  it('lists them with how far each is and how much is known, by kind, series, words', async () => {
    const all = await ask('marketing_product_stories')
    expect(all).toMatchObject({ counts: { products: 4, no_info: 3, draft: 0, published: 1 }, open_in_portal: 'https://portal.test/marketing/product' })
    expect((all.rows as Row[])[0]).toEqual({ product: '2392', brand: '2990 Home', kind: 'Sofa', on_sale: true, series: 'Beyond', price: 'RM 3,990', story: 'Published', facts_known: 14, of: 17 })
    const rows = async (given: Row) => ((await ask('marketing_product_stories', given)).rows as Row[]).map(r => `${r.product} ${r.brand}`)
    expect(await rows({ kind: 'sofas' })).toEqual(['2392 2990 Home', 'Annsa 2990 Home'])
    expect(await rows({ brand: 'carres' })).toEqual(['Cody Carres'])
    expect(await rows({ series: 'beyond' })).toEqual(['2392 2990 Home'])
    expect(await rows({ series: 'none', brand: '2990' })).toEqual(['Annsa 2990 Home', 'CODY 2990 Home'])
    expect(await rows({ story: 'published' })).toEqual(['2392 2990 Home'])
    expect(await rows({ search: 'washable' })).toEqual(['2392 2990 Home'])
    await expect(ask('marketing_product_stories', { kind: 'lamp' })).rejects.toThrow('It is one of: Sofa, Bedframe.')
  })

  // 31 Dec 2026 — the user, of the warranty written once for a kind: "make sure ai still can read".
  it('says what each kind is covered for, and every product of it that says nothing else', async () => {
    const [list, one] = [ANSWERS.mkt_product_list, ANSWERS.mkt_product]
    const TEN = 'Frame 10 years\nFoam 5 years'
    const of = (r: Row): Row => ({ ...r, warranty: r.kind === 'SOFA' && r.typed !== true ? TEN : '' })
    expect(await ask('marketing_product_stories')).not.toHaveProperty('default_warranty')
    ANSWERS.mkt_product_list = (q: never) => { const l = (list as (q: never) => Row)(q); const ours = (q as { p_brand: string }).p_brand === '2990'; return { ...l, rows: (l.rows as Row[]).map(of), warranty: { rev: 1, of: ours ? { SOFA: TEN, DINING: ' ' } : {}, by: 'Rachel', at: null } } }
    ANSWERS.mkt_product = (q: never) => { const d = (one as (q: never) => Row | null)(q); return d && of(d) }
    try {
      expect((await ask('marketing_product_stories')).default_warranty).toEqual([{ brand: '2990 Home', kind: 'Sofa', warranty: TEN }])
      expect(await ask('marketing_product_stories', { kind: 'bedframe' })).not.toHaveProperty('default_warranty')
      // The 2392's spec was begun without such a row: nothing is put back into it.
      expect(((await ask('marketing_product_stories', { search: 'foam 5 years' })).rows as Row[]).map(r => r.product)).toEqual(['Annsa'])
      const card = await ask('marketing_product_story', { product: 'Annsa' })
      expect([(card.spec as Row).Warranty, (card.missing as string[]).includes('Spec: Warranty'), card.story_stands]).toEqual([TEN, false, 'No info'])
    } finally { Object.assign(ANSWERS, { mkt_product_list: list, mkt_product: one }) }
  })

  it('answers whether the 2392’s cover is washable with its spec’s own words, and says what nobody wrote', async () => {
    const card = await ask('marketing_product_story', { product: '2392' })
    expect(card).toMatchObject({ product: '2392', for_customers: true, story_stands: 'Published', price: 'RM 3,990', spec: { Cover: 'Comes off, washable at 30°', Care: null }, options: { 'Seat size': '24″, 30″', Modules: '20' }, homes: [{ town: 'Kajang' }] })
    expect(card.missing).toContain('Spec: Care')
    expect(card.rules).toContain('Say only what is on this card.')
    // Kept from customers, or a home nobody put in use: not on it. Nor what it costs, nor where a photo is.
    expect(JSON.stringify(card)).not.toMatch(/Fabric|Not for anybody|cost|margin|product\//i)
    expect(card.open_in_portal).toBe('https://portal.test/marketing/product?brand=2990&model=2392')
  })

  it('finds one said with its kind; asks whose, when both brands have it; never guesses', async () => {
    expect((await ask('marketing_product_story', { product: 'the Annsa sofa' })).product).toBe('Annsa')
    await expect(ask('marketing_product_story', { product: 'Cody' })).rejects.toThrow('Whose Cody: 2990 Home or Carres? Give brand.')
    expect(await ask('marketing_product_story', { product: 'Cody', brand: 'carres' })).toMatchObject({ brand: 'Carres', price: 'not shown, ask the showroom', story_stands: 'No info' })
    await expect(ask('marketing_product_story', { product: 'sofa' })).rejects.toThrow('Which product is sofa: 2392 (2990 Home), Annsa (2990 Home)?')
    await expect(ask('marketing_product_story', { product: 'Nobody' })).rejects.toThrow('There is no product Nobody.')
  })

  it('tells what a series stands for, and which products are in it', async () => {
    const all = await ask('marketing_product_series')
    expect((all.series as Row[]).map(s => [s.series, s.price, s.products])).toEqual([['Signature', 'RM 2,990', 0], ['Beyond', 'RM 3,990', 1], ['Atelier', 'From RM 4,990', 0]])
    const one = await ask('marketing_product_series', { series: 'Beyond' })
    expect(one).toMatchObject({ series: 'Beyond', brand: '2990 Home', nothing_written_for: ['tone', 'features'], products: [{ product: '2392', kind: 'Sofa', on_sale: true, story: 'Published' }] })
    expect(String(one.description)).toContain('take one idea further')
  })
})

describe('the manager’s money and templates', () => {
  it('says what a month bills, company by company, and how each line stands', async () => {
    expect(await ask('marketing_billing', { month: '2026-12' })).toMatchObject({ total: 6200.5, recurring: 1200.5, one_time: 5000, to_submit: 1200.5, submitted: 0, billed: 5000, paid: 0, earlier_months_to_submit: ['2026-11'], companies: [{ company: 'Acme', total: 6200.5, lines: [
      { product: 'Launch pack', sold: 'Once', amount: 5000, state: 'Billed', invoice: 'HV-INV-202612-0050', submitted: '2026-12-21', project: launch.trackId },
      { product: 'Social', what_for: 'Raya', sold: 'Every month', amount: 1200.5, state: 'To submit', tasks: ['TSK-CAR-2612-009'] }] }] })
    expect(await ask('marketing_billing', { subsidiary: 'Carres' })).toMatchObject({ subsidiary: 'Carres', total: 0, companies: [] })
    await expect(ask('marketing_billing', { month: '2028-01' })).rejects.toThrow('a year ahead at most')
  })

  it('says what runs now, for whom and since when, what was sold once, and what stopped; another month, what fell in it', async () => {
    const social = { product: 'Social', sold: 'Every month' }
    const raya = { ...social, company: 'Acme', what_for: 'Raya', since: 'Nov 2026', amount: 1200.5, state: 'To submit' }
    expect(await ask('marketing_sold')).toMatchObject({ month: '2026-12', running_now: 1, running_a_month: 1200.5, one_time: 5000, rows: [
      raya, { company: 'Acme', product: 'Launch pack', sold: 'Once', amount: 5000, state: 'Billed', project: launch.trackId },
      { ...social, company: 'Carres', what_for: 'Dealers', state: 'Stopped', since: 'Sep 2026', until: 'Oct 2026', amount: 900 }], open_in_portal: 'https://portal.test/marketing/products?tab=sold' })
    const october = await ask('marketing_sold', { month: '2026-10', subsidiary: 'CAR', search: 'dealers' })
    expect(october).toMatchObject({ recurring: 900, one_time: 0, rows: [{ ...social, company: 'Carres', state: 'Paid', invoice: 'HV-INV-202610-0009' }], open_in_portal: 'https://portal.test/marketing/products?tab=sold&m=2026-10&co=CAR' })
    expect(october).not.toHaveProperty('running_now')
    expect((await ask('marketing_sold', { search: 'launch' })).rows).toHaveLength(1)
    await expect(ask('marketing_sold', { subsidiary: 'Nobody' })).rejects.toThrow('There is no company Nobody. It is one of: Carres, Acme.')
    await expect(ask('marketing_sold', { month: '2028-01' })).rejects.toThrow('a year ahead at most')
  })

  it('prices what Marketing sells and what it quoted', async () => {
    expect(await ask('marketing_products')).toMatchObject({ counts: { products: 1, items: 1 }, rows: [
      // A workflow in a draft carries no name of its own: it is called what the workflow is called.
      { product: 'Launch pack', price: 5000, margin_percent: 60, includes: [{ item: 'Image post', quantity: 2 }], meeting_minutes_template: 'Kickoff', revenue_account: '5019 · Design Income' },
      { item: 'Reel', margin_percent: 75, more: ['Platform: Instagram'] }] })
    expect(await ask('marketing_quotations')).toMatchObject({ counts: { total: 1440 }, in_full: { lines: [{ line: 'Reel', quoted: 1600 }] }, rows: [{ number: 'QT-2612-001', client: 'Carres', valid_until: '2027-01-09', total: 1440, margin_percent: 72 }] })
    expect((await ask('marketing_quotations')).in_full).toMatchObject({ pdf: 'https://portal.test/marketing/products/pdf?q=qt&v=3' })
  })

  it('reads the templates at the version running, not the draft', async () => {
    expect(await ask('marketing_builders')).toMatchObject({ option_lists: { Locations: ['Showroom', 'LRT'] }, rows: [
      // One name since 2026-12-27: its category's, where the template's own says nothing.
      { workflow: 'Image post', working_days: 4, draft_not_published: '2 stages', warnings: ['Longer than product promise (4 > 3 days)'], stages: [{ name: 'Design', group: 'Design', approval: 'Tan Mei Ling & PIC' }] },
      { minutes_template: 'Kickoff', in_use: true, sections: [{ section: 'Decisions', kind: 'Text' }, { section: 'Action items', kind: 'Table', columns: ['What', 'Who'] }, { section: 'Campaign period' }] },
      { minutes_template: 'Weekly', version: 2, always_there: ['Tan Mei Ling'], draft_not_saved: true, sections: [{ section: 'Discussion', has_to_be_filled_in: true }, { section: 'Decisions' }, { section: 'Action items' }, { section: 'Photos', kind: 'Photo' }] }] })
  })

  it('gives the pool’s own Profit & Loss, account by account and month by month, with the page and its files', async () => {
    const pool = await ask('marketing_pool', { statement: 'profit_and_loss', from: '2026-09', to: '2026-11' })
    expect(pool).toMatchObject({
      department: 'Marketing', statement: 'Profit & Loss by month', from: '2026-09', to: '2026-11',
      revenue: { total: 1500, by_month: { '2026-10': 1000, '2026-09': 500 } }, net_profit: { total: -1900, by_month: { '2026-11': -3400, '2026-10': 1000, '2026-09': 500 } },
      open_in_portal: 'https://portal.test/marketing/pool?view=pnl&period=2026-11&from=2026-09', download: { excel: 'https://portal.test/marketing/pool/export?view=pnl&format=xlsx&period=2026-11&from=2026-09' },
    })
    expect(JSON.stringify(pool.lines)).toContain('"code":"9030","account":"Salary Expense","total":-3000')
    expect(await ask('marketing_pool', {}, { ...MANAGER, actions: { ...MANAGER.actions, 'marketing_pool.export': undefined } } as unknown as User)).not.toHaveProperty('download')
  })

  it('…and its Cash Flow, from the cash it opened with to what it closed on', async () => {
    expect(await ask('marketing_pool', { from: '2026-11', to: '2026-11' })).toMatchObject({
      statement: 'Cash Flow by month', opening_cash: 1500, money_in: 120, money_out: -3460, net_change: -3340, closing_cash: -1840,
    })
    // Back across the financial year, eleven months at most.
    expect(await ask('marketing_pool', { from: '2026-01', to: '2026-11' })).toMatchObject({ from: '2026-01', opening_cash: 0, closing_cash: -1840 })
    await expect(ask('marketing_pool', { from: '2025-11', to: '2026-11' })).rejects.toThrow('from is a month between 2025-12 and 2026-11.')
    refused = 'Marketing\'s pool is not open to your account.'
    await expect(ask('marketing_pool')).rejects.toThrow(refused)
  })
})

it('never lets a link that opens something to its holder out: a PIC’s, a guest’s, a shared drive’s', async () => {
  const asked: Array<[string, Record<string, unknown>?]> = [
    ...MARKETING.filter(t => !['marketing_project', 'marketing_campaign', 'marketing_comments', 'marketing_product_story'].includes(t.name)).map((t): [string] => [t.name]), ['marketing_campaign', { campaign: 'CMP-CAR-2612-001' }], ['marketing_comments', { page: 'TSK-CAR-2612-009' }], ['marketing_product_story', { product: '2392' }], ['marketing_project', { project: 'TSK-CAR-2612-009', whole_log: true }], ['marketing_project', { project: 'MKT-ACME-2612-001' }],
    ...['folders', 'companies', 'not_read_yet', 'recently_deleted'].map((show): [string, Record<string, unknown>] => ['marketing_library', { show }]), ['marketing_subsidiary', { subsidiary: 'Acme' }], ['marketing_ads', { project: 'TSK-CAR-2612-009' }],
  ]
  for (const [name, given] of asked) expect(JSON.stringify(await ask(name, given)), name).not.toMatch(/[0-9a-f]{32}|OPENTOALL/)
})
