import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SAMPLE_NOW, sampleBoard, sampleMinutes, sampleStaff } from '@/test/mkt-sample'
import { sampleCampaigns } from '@/test/mkt-sample-campaigns'
import { boardFromRow, type MktBoard } from './board'
import { campaignsFromRow } from './campaigns'
import { minutesListFromRow } from './minutes-list'
import { standOf, stageLane, subtaskLane, taskStand } from './stand'
import { findWork, goesWith, goneMates, loadWords, loginNote, mateNote, mktMates, sortWork, workRows, type WorkViewer } from './work-list'

const board = boardFromRow(sampleBoard())
const minutes = minutesListFromRow(sampleMinutes()).rows
const RACHEL: WorkViewer = { me: sampleStaff('Rachel'), manage: true, own: true }
const rowsOf = (b: MktBoard = board, v: WorkViewer = RACHEL) => workRows(b, minutes, v, SAMPLE_NOW)
const row = (code: string, b?: MktBoard, v?: WorkViewer) => {
  const r = rowsOf(b, v).find(x => x.code === code)
  if (!r) throw new Error(`no ${code}`)
  return r
}

describe('where a piece of work stands', () => {
  it('goes from Assigned to Pending to Ongoing, and only a begun one is on the way', () => {
    expect(stageLane({ status: 'todo', startedAt: null })).toBe('new')
    expect(stageLane({ status: 'accepted', startedAt: null })).toBe('todo')
    expect(stageLane({ status: 'accepted', startedAt: '2026-12-24T09:00:00+08:00' })).toBe('way')
    expect([stageLane({ status: 'review', startedAt: null }), stageLane({ status: 'changes', startedAt: null }), stageLane({ status: 'done', startedAt: null })]).toEqual(['ok', 'back', 'done'])
    expect((['todo', 'working', 'ready', 'revising', 'approved'] as const).map(status => subtaskLane({ status, startedAt: null }))).toEqual(['new', 'todo', 'ok', 'back', 'done'])
  })

  it('says days late before anything else, then a stage nobody accepted in four working hours', () => {
    const at = (h: string) => `2026-12-24T${h}:00+08:00`
    expect(standOf({ lane: 'ok', due: '2026-12-22' }, SAMPLE_NOW)).toMatchObject({ says: '2 days late', tone: 'late', rank: 0, own: { says: 'Approval', sign: 'stamp' } })
    expect(standOf({ lane: 'new', due: '2026-12-23', came: at('09:00') }, SAMPLE_NOW).says).toBe('1 day late')
    // 9–1 and 2–6: from noon, four working hours are up at five.
    expect(standOf({ lane: 'new', came: at('12:00') }, new Date(at('16:59'))).says).toBe('Assigned')
    expect(standOf({ lane: 'new', came: at('12:00') }, new Date(at('17:00')))).toMatchObject({ says: 'Not accepted', tone: 'late', sign: 'late', rank: 1, own: { sign: 'inbox' } })
    // A finished one is never late.
    expect(standOf({ lane: 'done', due: '2026-12-01' }, SAMPLE_NOW)).toMatchObject({ says: 'Done', late: 0 })
  })

  it('says what a project is before its stages run', () => {
    const p = board.projects[0]
    const says = (status: typeof p.status) => taskStand({ ...p, status }, [], SAMPLE_NOW).says
    expect([says('minutes'), says('waiting_pic'), says('changes'), says('planning'), says('paused'), says('cancelled'), says('done')]).toEqual(['Draft', 'Approval', 'Changes', 'Pending', 'Paused', 'Cancelled', 'Done'])
  })
})

describe('the Work List', () => {
  it('reads as the handoff draws it, the soonest first', () => {
    const list = sortWork(findWork(rowsOf(), 'all', ''), 'due', false).slice(0, 17)
    expect(list.map(r => [r.code, r.who, r.stand.says, r.day])).toEqual([
      ['TSK-DC-2612-004', 'Ali', '2 days late', '22 Dec'],
      ['TSK-2990-2612-009', 'Rachel', '1 day late', '23 Dec'],
      ['RCR-CONTS-2612-002-R04', 'Hafiz', '1 day late', '23 Dec'],
      ['TSK-HC-2612-019', 'Hafiz', 'Ongoing', '24 Dec'],
      ['TSK-CAR-2612-014', 'Ali', 'Approval', '24 Dec'],
      ['TSK-HC-2612-018', 'Wei Lun', 'Approval', '24 Dec'],
      ['TSK-HC-2612-021-S1', 'Aina', 'Approval', '24 Dec'],
      ['TSK-2990-2612-008', 'Rachel', 'Assigned', '28 Dec'],
      ['TSK-HC-2612-021', 'Rachel', 'Ongoing', '28 Dec'],
      ['TSK-HC-2612-021-S2', 'Ali', 'Ongoing', '28 Dec'],
      ['MKT-CAR-2612-003-D02', 'Jason', 'Approval', '28 Dec'],
      ['MKT-CAR-2612-003-D03', 'Siti', 'Not accepted', '28 Dec'],
      ['MKT-CAR-2612-003-D05', 'Mei', 'Pending', '28 Dec'],
      ['TSK-CAR-2612-012', 'Aina', 'Ongoing', '29 Dec'],
      ['TSK-HC-2612-020', 'Rachel', 'Assigned', '29 Dec'],
      ['TSK-HK-2612-006', 'Ali', 'Ongoing', '29 Dec'],
      ['TSK-LUME-2612-001', 'Siti', 'Ongoing', '29 Dec'],
    ])
  })

  it('shows a task stage by stage: who, when, where it is now, why it came back', () => {
    expect(row('TSK-CAR-2612-014').steps).toEqual([
      { name: 'Created', who: 'Rachel', when: '15 Dec, 9:00 am', at: 'done' },
      { name: 'Script', who: 'Mei', when: '16 Dec, 4:00 pm', at: 'done' },
      { name: 'Shoot', who: 'Ali', when: '17 Dec, 3:00 pm', at: 'done' },
      { name: 'Edit', who: 'Ali', when: '24 Dec', at: 'now', late: false, why: undefined },
      { name: 'Caption', who: 'Jason', when: '28 Dec', at: 'next' },
      { name: 'Post', who: 'Jason', when: '29 Dec', at: 'next' },
    ])
    const back = row('TSK-DC-2612-004').steps.find(s => s.at === 'now')
    expect(back).toMatchObject({ name: 'Edit', when: '2 days late', late: true })
    expect(back?.why).toBeTruthy()
    // A sub-task: given, delivered, then with whoever gave it.
    expect(row('TSK-HC-2612-021-S1').steps.map(s => [s.name, s.who, s.when, s.at])).toEqual([
      ['Created', 'Rachel', '24 Dec, 9:05 am', 'done'], ['Delivery', 'Aina', '24 Dec, 12:15 pm', 'done'], ['Review', 'Rachel', '24 Dec', 'now'],
    ])
  })

  it('holds the minutes as Marketing’s own, each on its own page, and marks the task they are for', () => {
    const m = row('MIN-2612-002')
    expect([m.kind, m.co, m.who, m.stand.says, m.day, m.href]).toEqual(['min', null, 'Rachel', 'Done', '14 Dec', '/marketing/meeting-minutes/MIN-2612-002'])
    expect([row('TSK-CAR-2612-014').minutes, row('TSK-HC-2612-019').minutes]).toEqual(['Minutes linked', null])
    // One minutes on two tasks: marked on both.
    expect([row('MIN-2612-004').linked, row('TSK-HC-2612-021').minutes, row('TSK-HC-2612-018').minutes]).toEqual([['TSK-HC-2612-021', 'TSK-HC-2612-018'], 'Minutes linked', 'Minutes linked'])
    // At a glance: what was decided, who does what by when.
    expect(row('MIN-2612-002').gist.map(l => [l.icon ?? l.sign?.sign, l.name, l.who, l.when].filter(Boolean).join(' | '))).toEqual([
      'tick | The reel goes live on 29 Dec', 'tick | Kelvin approves within one day', 'task | Script | Mei | 16 Dec', 'task | Shoot at the house | Ali | 17 Dec', 'task | Caption and post | Jason | 29 Dec'])
  })

  it('done once they are done with; a project’s own wait for their PIC', () => {
    const of = (more: object) => workRows(board, minutesListFromRow({ people: {}, subs: [], rows: [{ id: 'm', code: 'MIN-1', title: 'A', by: 'Mei', made: '2026-12-10', ...more }] }).rows, RACHEL, SAMPLE_NOW).find(r => r.kind === 'min')!
    const says = (more: object) => of(more).stand.says
    expect([says({ intake: false, status: 'draft' }), says({ intake: false, status: 'completed' })]).toEqual(['Ongoing', 'Done'])
    expect([says({ status: 'sent', projectStatus: 'waiting_pic', project: 'p' }), says({ status: 'draft', projectStatus: 'changes', project: 'p' }), says({ status: 'completed', project: 'p' })]).toEqual(['Approval', 'Changes', 'Done'])
    // Deleted by whoever made them, or a manager; a project's own go with it.
    expect([of({ intake: false, mine: true }).may.remove, of({ intake: false, mine: false }).may.remove, of({ mine: true, project: 'p' }).may.remove]).toEqual([true, false, false])
  })

  it('what goes with a task: its sub-tasks and the minutes it starts from; minutes that stand on their own go alone', () => {
    const task = row('TSK-HC-2612-021')
    const own = { ...row('MIN-2612-004'), intake: true, task: task.task }
    const with_ = (gone: typeof task) => [...rowsOf(), own].filter(r => r.key !== gone.key && goesWith(r, gone)).map(r => r.code)
    expect(with_(task)).toEqual(['TSK-HC-2612-021-S1', 'TSK-HC-2612-021-S2', 'MIN-2612-004'])
    expect([with_(row('MIN-2612-004')).length, goesWith(task, row('MIN-2612-002'))]).toEqual([0, false])
  })

  it('finds a name, an ID, a person, a company and a state, within the tab', () => {
    const codes = (tab: Parameters<typeof findWork>[1], q: string) => findWork(rowsOf(), tab, q).map(r => r.code)
    expect(codes('task', 'before / after')).toEqual(['TSK-DC-2612-004'])
    expect(codes('all', 'cms')).toEqual([])
    expect(codes('all', '2612-021-s').sort()).toEqual(['TSK-HC-2612-021-S1', 'TSK-HC-2612-021-S2'])
    expect(codes('task', 'hookka').length).toBeGreaterThan(0)
    expect(codes('task', 'not accepted')).toEqual(['MKT-CAR-2612-003-D03'])
    // A late one is still found by what it waits for.
    expect(codes('task', 'changes')).toEqual(['TSK-DC-2612-004'])
    expect(codes('min', '').every(c => c.startsWith('MIN-'))).toBe(true)
    expect(codes('task', '').some(c => c.startsWith('MIN-'))).toBe(false)
  })

  it('sorts by the head pressed, what is done always last by the day', () => {
    const by = (sort: Parameters<typeof sortWork>[1], down = false) => sortWork(findWork(rowsOf(), 'task', ''), sort, down)
    const dates = by('due', true)
    const firstDone = dates.findIndex(r => r.stand.lane === 'done')
    expect(dates.slice(firstDone).every(r => r.stand.lane === 'done')).toBe(true)
    expect(dates[0].due >= dates[1].due).toBe(true)
    expect(by('rank').slice(0, 7).map(r => r.stand.says)).toEqual(['2 days late', '1 day late', '1 day late', 'Not accepted', 'Approval', 'Approval', 'Approval'])
    expect(by('who')[0].who).toBe('Aina')
  })

  it('lets a manager pass on and delete, anybody only what is theirs, and nobody what waits for a yes', () => {
    const jason: WorkViewer = { me: sampleStaff('Jason'), manage: false, own: true }
    const mei: WorkViewer = { me: sampleStaff('Mei'), manage: false, own: true }
    // Who is in charge of it is said by whoever may delete it, while it is not done.
    expect(row('TSK-HC-2612-019').may).toEqual({ pass: true, remove: true, lead: true })
    expect(row('TSK-CAR-2612-014').may).toEqual({ pass: false, remove: true, lead: true })
    expect(row('TSK-HC-2612-019', board, jason).may).toEqual({ pass: false, remove: false, lead: false })
    // Mei made it; Rachel gave the sub-task out.
    expect(row('TSK-HC-2612-020', board, mei).may).toEqual({ pass: false, remove: true, lead: true })
    expect(rowsOf().filter(r => r.stand.lane === 'done' || r.kind !== 'task').some(r => r.may.lead)).toBe(false)
    expect(row('TSK-HC-2612-021-S2', board, { ...jason, me: sampleStaff('Rachel') }).may).toEqual({ pass: true, remove: true })
    expect(row('TSK-HC-2612-021-S1').may).toEqual({ pass: false, remove: true })
    expect(rowsOf(board, { me: null, manage: false, own: false }).every(r => !r.may.pass && !r.may.remove)).toBe(true)
  })

  // Loo, 31 Dec 2026: "pic can be more than one … 设置后，在 Worklist 里面可以看到".
  it('says who is in charge: found by it, sorted by it — those with nobody last, either way', () => {
    const [mei, jason] = [sampleStaff('Mei') as string, sampleStaff('Jason') as string]
    const code = 'TSK-HC-2612-021'
    const b: MktBoard = { ...board, projects: board.projects.map(p => (p.trackId === code ? { ...p, inCharge: [mei, jason] } : p.trackId === 'TSK-HC-2612-019' ? { ...p, inCharge: [jason] } : p)) }
    expect([row(code, b).charge, row(code, b).leads, row('TSK-HC-2612-020', b).charge]).toEqual(['Mei, Jason', [mei, jason], ''])
    // What it was split into says its task's.
    expect(row(`${code}-S1`, b).charge).toBe('Mei, Jason')
    const all = rowsOf(b)
    expect(findWork(all, 'task', 'mei, jason').map(r => r.code).sort()).toEqual([code, `${code}-S1`, `${code}-S2`])
    const by = (down: boolean) => sortWork(all, 'charge', down).map(r => r.charge)
    expect([by(false).slice(0, 5), by(true).slice(0, 5)]).toEqual([['Jason', 'Mei, Jason', 'Mei, Jason', 'Mei, Jason', ''], ['Mei, Jason', 'Mei, Jason', 'Mei, Jason', 'Jason', '']])
    const left = { ...b, team: b.team.filter(p => p.id !== jason), gone: b.team.filter(p => p.id === jason).map(p => ({ ...p, left: '2026-12-18' })) }
    expect(row(code, left).charge).toBe('Mei, Jason (left)')
  })

  it('somebody who has left keeps their name on what they did, and what is still theirs says that they left (2026-12-27)', () => {
    const [ali, jason] = [sampleStaff('Ali') as string, sampleStaff('Jason') as string]
    const goes = (who: string, left?: string) => { const { team = [], ...rest } = sampleBoard() as { team: { id: string }[] }; return boardFromRow({ ...rest, team: team.filter(p => p.id !== who), gone: team.filter(p => p.id === who).map(p => ({ ...p, ...(left === undefined ? {} : { left }) })) }) }
    const b = goes(ali, '2026-12-18')
    expect(row('TSK-CAR-2612-014', b)).toMatchObject({ who: 'Ali (left)' })
    expect(row('TSK-CAR-2612-014', b).steps.map(s => `${s.name} ${s.who}`)).toEqual(['Created Rachel', 'Script Mei', 'Shoot Ali', 'Edit Ali (left)', 'Caption Jason', 'Post Jason'])
    // A manager passes it on; nobody is offered them.
    const edit = row('TSK-DC-2612-004', b)
    expect([edit.who, edit.may.pass, mktMates(b).some(m => m.id === ali), goneMates(b)]).toEqual(['Ali (left)', true, false, [expect.objectContaining({ id: ali, name: 'Ali', login: false, left: true })]])
    // What was done has the name alone; so has somebody who only moved to another department.
    const done = rowsOf(b).filter(r => r.stand.lane === 'done').map(r => r.who)
    expect([done.length > 0, done.some(n => / \(left\)$/.test(n))]).toEqual([true, false])
    expect(row('TSK-DC-2612-004', goes(ali)).who).toBe('Ali')
    expect(row('TSK-HC-2612-019', goes(jason, '')).steps.filter(s => s.who.startsWith('Jason')).every(s => s.who === (s.at === 'done' ? 'Jason' : 'Jason (left)'))).toBe(true)
  })

  it('handed in, and only somebody who has left could say yes: them too', () => {
    const rachel = sampleStaff('Rachel') as string
    const { team, stages, ...rest } = sampleBoard() as { team: { id: string }[]; stages: Record<string, unknown>[] }
    const b = (ids: string[]) => boardFromRow({
      ...rest, team: team.filter(p => p.id !== rachel), gone: team.filter(p => p.id === rachel).map(p => ({ ...p, left: '2026-12-18' })),
      stages: stages.map(s => (s.status === 'review' ? { ...s, levels: [{ ids, rule: 'any' }], apprIdx: 0, apprOk: [] } : s)),
    })
    expect(row('TSK-CAR-2612-014', b([rachel])).who).toBe('Ali → Rachel (left)')
    expect(row('TSK-CAR-2612-014', b([rachel, sampleStaff('Mei') as string])).who).toBe('Ali')
  })

  it('shows a series by its runs, and by itself only while none is open', () => {
    const run = board.projects.find(p => p.series === 'series')
    if (!run) throw new Error('no run')
    const series = { ...run, id: 'series', trackId: 'RCR-CONTS-2612-002', series: null, run: null, dueOn: null, recur: { runs: ['2026-12-20', '2026-12-27'], status: 'active' as const, rule: null } }
    const withRun = { ...board, projects: [...board.projects, series] }
    expect(rowsOf(withRun).some(r => r.code === series.trackId)).toBe(false)
    const alone = { ...withRun, projects: withRun.projects.filter(p => p.id !== run.id) }
    expect(row(series.trackId, alone)).toMatchObject({ day: '27 Dec', stand: { says: 'Repeats', lane: 'off' }, may: { pass: false } })
    // The Due column holds the day its next run is due, not the one it opens on (the user, 27 Dec 2026).
    const rule = { freq: 'weekly', days: [1], every: 1, start: '2026-12-20', endMode: 'never', first: '2027-01-04', lead: 1 }
    const due = { ...alone, projects: alone.projects.map(p => (p.id === 'series' ? { ...p, recur: { runs: ['2027-01-01', '2027-01-08'], status: 'active' as const, rule } } : p)) }
    expect(row(series.trackId, due)).toMatchObject({ day: '4 Jan' })
    // Cancelled work is nobody's.
    expect(rowsOf({ ...board, projects: board.projects.map(p => ({ ...p, status: 'cancelled' as const })) }).filter(r => r.kind !== 'min')).toEqual([])
  })
})

describe('the team', () => {
  // 2026-12-27 — note 10.
  it('holds the campaigns: each by its days, what it is at a glance, and its name on what is made for it', () => {
    const camps = campaignsFromRow(sampleCampaigns()).rows.map(c => (c.id === 'CMP-HC-2612-001' ? { ...c, minutes: [minutes[0].id] } : c))
    const list = workRows(board, minutes, RACHEL, SAMPLE_NOW, camps)
    const sale = list.find(r => r.code === 'CMP-2990-2612-002')!
    expect([sale.kind, sale.href, sale.who, sale.stand.says, sale.due, sale.day, sale.may]).toEqual(['camp', '/marketing/campaigns/CMP-2990-2612-002', 'Rachel', 'Day 6 of 23', '2027-01-10', '19 Dec – 10 Jan', { pass: false, remove: true }])
    expect(sale.camp?.gist.map(l => [l.icon ?? l.sign?.says, l.name, l.who, l.when].filter(Boolean).join(' | '))).toEqual([
      'date | 19 Dec – 10 Jan | 23 days', 'tag | Showroom pieces must go', 'sofa | Lotti, 2392, Annsa | +3', 'offer | Up to 50% off display pieces', 'gift | Free delivery in the Klang Valley', 'ticket | For the next visit | RM 100',
      '1 day late | Outlet year-end clearance banner | Rachel | 23 Dec'])
    expect([list.find(r => r.code === 'TSK-2990-2612-009')?.campaigns, list.find(r => r.key === minutes[0].id)?.campaigns, list.find(r => r.code === 'TSK-HC-2612-019')?.campaigns]).toEqual(['Year-end clearance', 'Mid Valley fair', null])
    const tab = (by: 'due' | 'name', down = false) => sortWork(findWork(list, 'camp', ''), by, down, 'camp').map(r => r.name)
    expect(tab('due')).toEqual(['Year-end clearance', 'CNY sofa subscription', 'New year, new home', 'Host sign-up', 'Mid Valley fair', 'Penang fair', '12.12 Sale'])
    expect(tab('name')[0]).toBe('12.12 Sale')
    // Among everything else it goes by the day that comes next: its first, or — running — its last.
    expect(sortWork(findWork(list, 'all', ''), 'due', false).findIndex(r => r.name === 'CNY sofa subscription')).toBeGreaterThan(0)
    expect(findWork(list, 'all', 'klang valley').map(r => r.name)).toEqual(['Year-end clearance'])
    // Deleted by whoever made it, or a manager.
    const theirs = workRows(board, minutes, { me: sampleStaff('Mei'), manage: false, own: true }, SAMPLE_NOW, campaignsFromRow(sampleCampaigns('Mei')).rows)
    expect(theirs.filter(r => r.camp && r.may.remove).map(r => r.name)).toEqual(['New year, new home', 'Penang fair'])
    expect(workRows(board, minutes, { me: sampleStaff('Mei'), manage: false, own: false }, SAMPLE_NOW, campaignsFromRow(sampleCampaigns('Mei')).rows).some(r => r.camp && r.may.remove)).toBe(false)
  })

  it('counts what each has in hand: their stages and sub-tasks, none that waits for a yes', () => {
    expect(mktMates(board).map(p => [p.name, loadWords(p.load), p.hue])).toEqual([
      ['Aina', '1 task', 190], ['Ali', '3 tasks', 300], ['Hafiz', '3 tasks', 350], ['Jason', 'Free', 230], ['Mei', '1 task', 60], ['Rachel', '8 tasks', 30], ['Siti', '2 tasks', 330], ['Wei Lun', 'Free', 265],
    ])
  })

  // The user, 27 Dec 2026, of his live test: "选人名单：没有 login 的人写 No login，现在只写 Free".
  it('says of somebody without a login that they have none, beside what they have in hand', () => {
    expect([{ load: 0, login: true }, { load: 1, login: true }, { load: 0, login: false }, { load: 3, login: false }].map(mateNote)).toEqual(['Free', '1 task', 'No login', '3 tasks · No login'])
    expect([loginNote({ login: true }), loginNote({ login: false })]).toEqual([undefined, 'No login'])
    // Every list asks here: one that says only what somebody has in hand would hide it again.
    const files = readdirSync(join(process.cwd(), 'src/components/mkt'), { recursive: true, encoding: 'utf8' }).filter(f => /\.tsx?$/.test(f) && !/\.test\./.test(f))
    const lines = files.flatMap(f => readFileSync(join(process.cwd(), 'src/components/mkt', f), 'utf8').split('\n').map(l => [f, l.trim()]))
    expect(lines.filter(([, l]) => l.includes('loadWords('))).toEqual([])
    // …and one that says nothing beside anybody hides it too (the review of #1385: the minutes' *Who*).
    expect(lines.filter(([, l]) => /mates\b.*\.map\(m => \(\{ v: m\.(id|name), name: m\.name, face:/.test(l) && !/note: .*(loginNote|mateNote)\(/.test(l))).toEqual([])
  })
})
