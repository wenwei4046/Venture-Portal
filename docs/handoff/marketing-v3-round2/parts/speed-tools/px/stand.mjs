// node stand.mjs [port] — a stand-in for the portal's database: it signs in, says who may do what, and answers Marketing's own reads
// with the handoff's sample. It has no way on: nothing asked here goes anywhere else, and nothing it is told is kept but in memory.
//   GET /__take      what was asked since the last time: [{ t, by: 'server'|'browser', what }]
//   GET /__unknown   what it had no answer for
//   POST /__who {role, lens}   who the login is from now on   · POST /__late {ms}  how long an answer takes
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const here = path.dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.argv[2] ?? 8165)
let mine = 'one'
process.chdir('C:/Users/wenwe/Venture Portal/.claude/worktrees/mv3-speed') // the sample reads the handoff's files from there
const S = await import('./samples.mjs')
const { rowsOf, PERMISSIONS, KEY_ACTIONS } = S
const ME = 'Rachel'

// ── The keys the session is signed with (ES256, as production's are, so the app checks them itself). ──
const keyFile = path.join(here, 'keys.json')
if (!fs.existsSync(keyFile)) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' })
  fs.writeFileSync(keyFile, JSON.stringify({ priv: privateKey.export({ format: 'jwk' }), pub: publicKey.export({ format: 'jwk' }) }))
}
const { priv, pub } = JSON.parse(fs.readFileSync(keyFile, 'utf8'))
const KID = 'stand-in'
const b64 = v => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url')
const board = () => S.sampleSpaceBoard(ME)
const team = rowsOf(S.sampleBoard(ME).team)
const subs = rowsOf(S.sampleBoard(ME).subs)
const nameOf = id => team.find(p => p.id === id)?.first
const UID = team.find(p => p.first === ME)?.user ?? '00000000-0000-4000-8000-000000000001'
const HOURS = 12
const session = (name = "one") => {
  const now = Math.floor(Date.now() / 1000), exp = now + HOURS * 3600
  const head = b64({ alg: 'ES256', typ: 'JWT', kid: KID })
  const claims = b64({ iss: `http://localhost:${PORT}/auth/v1`, sub: UID, aud: 'authenticated', role: 'authenticated', email: 'rachel@sample.test', exp, iat: now, session_id: name, aal: 'aal1', amr: [{ method: 'password', timestamp: now }], app_metadata: { provider: 'email' }, user_metadata: {}, is_anonymous: false, phone: '' })
  const sig = crypto.sign('sha256', Buffer.from(`${head}.${claims}`), { key: crypto.createPrivateKey({ key: priv, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }).toString('base64url')
  return { access_token: `${head}.${claims}.${sig}`, token_type: 'bearer', expires_in: HOURS * 3600, expires_at: exp, refresh_token: 'stand-in', user: userRow() }
}
const userRow = () => ({ id: UID, aud: 'authenticated', role: 'authenticated', email: 'rachel@sample.test', email_confirmed_at: '2026-01-01T00:00:00Z', phone: '', app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, identities: [], created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' })

// ── Who it is: Marketing's manager on a template (her own login), or the Principal looking through Marketing's lens. ──
const whos = new Map()
const who = () => whos.get(mine) ?? { role: 'staff' }
const MANAGER = ['dashboard', 'marketing', 'marketing_pool', 'claims', 'claims_approve']
const permissions = () => (who().role === 'staff' ? MANAGER : who().role === 'revenue_member' ? ['member_portal', 'member_quote', 'member_requests', 'member_memos', 'member_insight', 'member_crm'] : [...PERMISSIONS.filter(p => !['member_portal'].includes(p)), 'view_switch'])
const actions = () => Object.fromEntries(permissions().flatMap(k => (KEY_ACTIONS[k] ?? []).map(a => [a, 'all'])))

const overs = new Map()
const overOf = () => { if (!overs.has(mine)) overs.set(mine, new Map()); return overs.get(mine) }
const laid = row => { const over = overOf(); return !row || !over.size ? row : {
  ...row, stages: row.stages.map(x => ({ ...x, ...(over.get(x.project)?.at[x.idx] ?? {}) })),
  ...(row.projects ? { projects: row.projects.map(p => ({ ...p, ...(over.get(p.id)?.p ?? {}) })) } : {}),
  ...(row.project?.id ? { project: { ...row.project, ...(over.get(row.project.id)?.p ?? {}) } } : {}),
} }
const step = ({ task, act, idx, work }) => {
  const over = overOf()
  const now = new Date().toISOString(), o = over.get(task) ?? { at: {}, p: {} }
  const put = (i, v) => { o.at[i] = { ...(o.at[i] ?? {}), ...v } }
  if (act === 'accept') put(idx, { status: 'accepted', acceptedAt: now })
  if (act === 'start') put(idx, { status: 'accepted', acceptedAt: o.at[idx]?.acceptedAt ?? now, startedAt: now })
  if (act === 'save') put(idx, { work: { notes: '', links: [], files: [], vals: { ...(o.at[idx]?.work?.vals ?? {}), ...(work?.vals ?? {}) } } })
  if (act === 'submit') { put(idx, { status: 'done', doneAt: now }); put(idx + 1, { status: 'todo', enteredAt: now, acceptedAt: null, startedAt: null }); o.p.cur = idx + 1 }
  over.set(task, o)
}
const has = f => { try { return f() } catch { return null } }
// The sample calls a task by its code; the app sends nothing that is no uuid: each code has its own here, going out and coming in.
const CODE = /^(TSK|RCR|MKT|MIN|CMP|CAMP|MM)-[A-Z0-9-]+$/
const codeOf = new Map()
const uuidOf = code => { const h = crypto.createHash('sha1').update(code).digest('hex'); const u = `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`; codeOf.set(u, code); return u }
const IDS = new Set(['id', 'project', 'parts', 'key', 'doc', 'tasks', 'part'])
const out = (v, k = '') => typeof v === 'string' ? (IDS.has(k) && CODE.test(v) ? uuidOf(v) : v) : Array.isArray(v) ? v.map(x => out(x, k)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([n, x]) => [n, out(x, n)])) : v
const back = v => typeof v === 'string' ? codeOf.get(v) ?? v : Array.isArray(v) ? v.map(back) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([n, x]) => [n, back(x)])) : v
const PICS = `http://localhost:${PORT}/__pic/`
const NO = Symbol('null on purpose')
const ANSWER = {
  // Who may do what.
  current_permissions: () => permissions(),
  current_actions: () => actions(),
  current_sensitive_fields: () => (who().role === 'staff' ? [] : ['salary', 'nric', 'bank']),
  current_tabs: () => NO,
  my_sub_department_reach: () => ({ crm: [], comm_cal: [], sales_groups: [], rules: [] }),
  my_login_is_personal: () => who().role === 'staff',
  my_memos: () => [], probation_reviews: () => [], contract_reviews: () => [], notifications_mine: () => [], push_outbox_take: () => [],
  // Marketing's own.
  mkt_shell: () => {
    const me = team.find(p => p.first === ME)
    return { today: S.SAMPLE_TODAY, me: { id: me.id, full: me.full, first: me.first, title: me.title, team: me.team, role: null, color: null }, subs: subs.map(x => ({ ...x, count: 3 })), counts: { myspace: 3, calendar: 1, projects: 23, tracking: 3, claims: 2 }, notices: 4 }
  },
  mkt_board: () => laid(board()),
  mkt_space_work: a => S.sampleSpaceWork(nameOf(a.p_staff) ?? ME),
  mkt_project: a => laid(has(() => S.sampleTask(a.p_key, ME))),
  mkt_workflows: () => S.sampleWorkflows(),
  mkt_new_task: () => S.sampleNewTask(),
  mkt_new_drafts: () => [],
  mkt_minutes_list: () => S.sampleMinutes(),
  mkt_minutes_whole: a => has(() => S.sampleNote(a.p_key)),
  mkt_minutes_templates: () => S.sampleForms(),
  mkt_minutes_picker: () => S.samplePicks(),
  mkt_campaign_list: () => S.sampleCampaigns(ME),
  mkt_campaign: a => has(() => S.sampleCampaign(a.p_key, ME)),
  mkt_campaign_kit: () => S.sampleCampKit(),
  mkt_lib_tree: () => S.sampleLibTree({ gone: ['f057'] }),
  mkt_lib_list: a => S.sampleLibList(a.p_ask ?? {}, { gone: ['f057'] }),
  mkt_tracking: a => S.sampleTrackRow(a.p_co === 'CAR' ? 'CAR' : null),
  mkt_talk: a => has(() => S.sampleTalk(a.p_key, ME)),
  mkt_talk_counts: () => S.sampleTalkCounts(ME),
  mkt_talk_say: a => has(() => S.sampleTalk(a.p_key, ME)),
  mkt_talk_read: () => NO, mkt_chat_read: () => NO,
  mkt_calendar: () => S.sampleCalendar(),
  my_payment_requests: () => S.sampleMine(ME),
  payment_requests_for_approval: () => S.sampleApproval(ME),
  payment_request_context: () => S.sampleContext(ME),
  mkt_homes: () => S.sampleHomes(ME),
  mkt_lobby: () => [],
  mkt_chat_thread: () => S.sampleTalk(),
  mkt_chat_list: () => S.sampleChats(ME),
  mkt_buddy: () => S.sampleBuddy(),
  mkt_bill_book: () => S.sampleBookRow(),
  mkt_products: () => S.samplePackRow(),
  report_read: () => S.sampleReport(),
  report_erp_read: () => S.sampleOrders(),
  mkt_product_list: a => S.sampleShop(a.p_brand === 'CAR' ? 'carres' : '2990', PICS),
  mkt_product: a => has(() => { const b = a.p_brand === 'CAR' ? 'carres' : '2990'; const r = S.sampleShop(b).rows.find(x => x.key === a.p_key || x.name === a.p_key || x.code === a.p_key); return S.sampleProduct(b, r.name, {}, PICS) }),
  mkt_task_library: () => [], mkt_task_contents: () => [], mkt_quote_states: () => ({}), mkt_option_lists: () => [],
  mkt_notices: () => [
    { id: 'n1', title: 'Your turn: Edit', body: 'CNY sofa subscription reels', ref: 'TSK-CAR-2612-012', at: '2026-12-24T16:20:00+08:00', read: false, data: { type: 'turn' }, refKind: 'mkt_project' },
    { id: 'n2', title: 'Ali submitted Edit v2 for your approval', body: 'Before / after reno video', ref: 'TSK-DC-2612-004', at: '2026-12-24T15:05:00+08:00', read: false, data: { type: 'appr' }, refKind: 'mkt_project' },
    { id: 'n3', title: 'Mei nudged you: Final check', body: 'Outlet year-end clearance', ref: 'TSK-2990-2612-031', at: '2026-12-24T11:40:00+08:00', read: false, data: { type: 'nudge' }, refKind: 'mkt_project' },
    { id: 'n4', title: 'Changes requested on Design', body: 'January price book', ref: 'TSK-HC-2612-021', at: '2026-12-23T18:12:00+08:00', read: true, data: { type: 'changes' }, refKind: 'mkt_project' },
  ],
  // Steps: what a press does to the sample, in memory.
  mkt_stage_step: a => { step({ task: a.p_project, act: a.p_step, idx: a.p_stage }); return NO },
  mkt_stage_accept: a => { step({ task: a.p_project, act: 'accept', idx: 0 }); return NO },
  mkt_stage_save: a => { step({ task: a.p_project, act: 'save', idx: a.p_work?.stage ?? 0, work: a.p_work }); return { missing: [] } },
  mkt_nudge: () => ({ who: 'Ali', already: false }),
  mkt_flow_save: a => ({ id: a.p_id, rev: (a.p_rev ?? 0) + 1, version: 1, name: a.p_patch?.name ?? 'Workflow' }), mkt_sold_save: () => NO, mkt_sold_cut: () => ({ did: 'stopped', was: null }),
  approve_payment_requests: () => ({ done: [], left: [] }),
  log_data_access: () => NO, att_me_today: () => ({ me: true, name: 'Rachel', workDay: '2026-12-27', now: '10:09:00', mode: 'clock', day: { day: 'Sun', start: '09:00', end: '18:00' }, dayType: 'work', holiday: null, grace: 5, onLeave: null, onLeaveName: null, punches: [{ dir: 'in', time: '08:57', inside: true, source: 'app' }], noticeRead: true }),
  mkt_perf_goods: () => ({ stores: [], sold: [], stories: [] }), mkt_contents_list: () => ({ rows: [], subs: [], team: [] }), mkt_ideas_list: () => ({ rows: [], subs: [] }), mkt_done_tasks: () => [],
}
const DEPTS = ['Marketing', 'HR', 'Finance', 'Director', 'Corporate', 'IT', 'Revenue Department'].map((name, i) => ({ id: `00000000-0000-4000-9000-00000000000${i}`, name, segment_key: name.toLowerCase().replace(/ /g, '_'), pool_gl_code: `30${i}0`, billing_mode_key: name.toLowerCase().replace(/ /g, '_'), is_internal: false, created_at: `2026-01-0${i + 1}` }))
const TABLES = {
  users: () => [{ id: UID, email: 'rachel@sample.test', name: 'Rachel Sample', role: who().role, department_id: DEPTS[0].id, is_active: true, created_at: '2026-01-01T00:00:00Z' }],
  departments: () => DEPTS,
  file_buckets: () => ['marketing', 'claims', 'documents'].map(id => ({ id, public: false, file_size_limit: null, allowed_mime_types: null, backend: 'r2', public_url: null })),
  file_objects: () => [],
}

// ── What was asked ──
const log = [], unknown = new Map()
let late = 35
// What a session's server waits for longer: { fn: ms }.
const holds = new Map()
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*', 'access-control-max-age': '86400' }
const body = req => new Promise(done => { const b = []; req.on('data', x => b.push(x)); req.on('end', () => done(Buffer.concat(b))) })
const say = (res, code, v) => { res.writeHead(code, { ...cors, 'content-type': 'application/json' }); res.end(v === undefined ? '' : JSON.stringify(v)) }
const wait = ms => new Promise(go => setTimeout(go, ms))
const answer = async (req, res) => {
  const url = new URL(req.url, 'http://x'), p = url.pathname
  const data = await body(req)
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end() }
  const of = url.searchParams.get('of') ?? 'one'
  if (p === '/__take') { const got = log.filter(x => x.of === of); for (let i = log.length - 1; i >= 0; i--) if (log[i].of === of) log.splice(i, 1); return say(res, 200, got) }
  if (p === '/__unknown') return say(res, 200, Object.fromEntries(unknown))
  if (p === '/__who') { whos.set(of, JSON.parse(data)); return say(res, 200, whos.get(of)) }
  if (p === '/__late') { late = JSON.parse(data).ms; return say(res, 200, { late }) }
  if (p === '/__hold') { holds.set(of, JSON.parse(data)); return say(res, 200, {}) }
  if (p === '/__clear') { overs.delete(of); return say(res, 200, {}) }
  if (p === '/__session') return say(res, 200, session(of))
  const by = req.headers.origin || /Mozilla/.test(req.headers['user-agent'] ?? '') ? 'browser' : 'server'
  let from = 'none'
  try { from = JSON.parse(Buffer.from((req.headers.authorization ?? '').split('.')[1] ?? '', 'base64url').toString()).session_id ?? 'none' } catch {}
  const note = what => log.push({ t: Date.now(), by, what, of: from })
  if (p.startsWith('/__pic/')) { res.writeHead(200, { ...cors, 'content-type': 'image/svg+xml', 'cache-control': 'max-age=86400' }); return res.end('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="6"/>') }
  if (p === '/auth/v1/.well-known/jwks.json') { note('auth jwks'); return say(res, 200, { keys: [{ ...pub, kid: KID, alg: 'ES256', use: 'sig', key_ops: ['verify'] }] }) }
  if (p === '/auth/v1/token') { note('auth token'); return say(res, 200, session()) }
  if (p === '/auth/v1/user') { note('auth user'); return say(res, 200, userRow()) }
  if (p.startsWith('/auth/')) { note('auth ' + p.slice(9)); return say(res, 200, {}) }
  await wait(late)
  const rpc = /^\/rest\/v1\/rpc\/(\w+)$/.exec(p)?.[1]
  if (rpc) {
    note(rpc)
    if (by === 'server' && holds.get(from)?.[rpc]) await wait(holds.get(from)[rpc])
    const args = data.length ? JSON.parse(data) : Object.fromEntries(url.searchParams)
    mine = from
    const v = ANSWER[rpc]?.(back(args))
    if (v === undefined) { unknown.set(rpc, (unknown.get(rpc) ?? 0) + 1); return say(res, 200, null) }
    return say(res, 200, v === NO ? null : rpc.startsWith('mkt_') || rpc.includes('payment_request') ? out(v) : v)
  }
  const table = /^\/rest\/v1\/(\w+)$/.exec(p)?.[1]
  if (table) {
    mine = from
    note((req.method === 'GET' || req.method === 'HEAD' ? '' : req.method + ' ') + table)
    if (req.method !== 'GET' && req.method !== 'HEAD') return say(res, 201, [])
    const rows = TABLES[table]?.()
    if (!rows) unknown.set(table, (unknown.get(table) ?? 0) + 1)
    if (/pgrst\.object/.test(req.headers.accept ?? '')) return rows?.[0] ? say(res, 200, rows[0]) : say(res, 406, { code: 'PGRST116', message: 'no rows' })
    return say(res, 200, rows ?? [])
  }
  note('? ' + req.method + ' ' + p)
  unknown.set(p, (unknown.get(p) ?? 0) + 1)
  say(res, 404, { message: 'not here' })
}
const serve = (req, res) => answer(req, res).catch(e => { console.log('failed', req.url.slice(0, 120), e.message); try { say(res, 500, { message: e.message }) } catch {} })
for (const host of ['127.0.0.1', '::1']) http.createServer(serve).listen(PORT, host, () => console.log('on', host, PORT))
