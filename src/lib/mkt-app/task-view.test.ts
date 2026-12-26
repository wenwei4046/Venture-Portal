import { describe, expect, it } from 'vitest'
import { taskFromRow, type MktTaskPage } from '@/lib/marketing/task'
import type { AppMay } from './model'
import { labelOf, missingWords, NOTE, partScreenView, taskScreenView, workValue } from './task-view'

// The Marketing app's task page (2026-11-28, `Marketing App iOS + Android.dc.html` › the task page): one banner for
// whoever looks, the stage's fields — the doer's to fill in, everybody else's to read — and the bar's steps, on the
// desktop task page's own rules (lib/marketing/task-doc.ts, tasks.ts › missingWork).

const MAY: AppMay = { create: true, edit: true, decide: true, manage: false, space: true }
// Mon 26 Oct 2026, 12:00 in the office.
const NOW = new Date('2026-10-26T04:00:00Z')

const page = (me: string, stage: Record<string, unknown> = {}, stages: Record<string, unknown>[] = [], subtasks: Record<string, unknown>[] = [], events: Record<string, unknown>[] = []) => taskFromRow({
  today: '2026-10-26', me,
  team: [
    { id: 's-rachel', user: 'u1', full: 'RACHEL TAN', first: 'Rachel', title: 'MARKETING MANAGER' },
    { id: 's-siti', user: 'u2', full: 'SITI AMINAH', first: 'Siti', title: 'GRAPHIC' },
  ],
  sub: { id: 'sub', code: 'CAR', name: 'Carres', dot: 'x', emoji: '🛋️', client: false, pic: 'Kelvin' },
  project: { id: 'p1', trackId: 'TSK-CAR-2610-001', kind: 'quick', sub: 'sub', title: 'Price update', status: 'active', qType: 'social', owner: 's-rachel', cur: 0,
    startsOn: '2026-10-23', dueOn: '2026-10-30', free: [] },
  stages: [
    { project: 'p1', idx: 0, name: 'Design', dept: 'design', owner: 's-siti', sla: 2, appr: [{ kind: 'person', staff: 's-rachel' }],
      spec: { form: [{ label: 'Caption', type: 'Text' }, { label: 'Size', type: 'Text', req: false }] },
      work: { vals: { Size: 'A4' } }, dueOn: '2026-10-28', status: 'accepted', apprIdx: 0, ver: 1, enteredAt: '2026-10-23T01:00:00Z', startedAt: '2026-10-23T02:00:00Z', ...stage },
    ...stages,
  ],
  subtasks, events, holidays: [],
}) as MktTaskPage

describe('a stage before it is begun', () => {
  it('Assigned: Accept and Start, nothing to fill in yet; accepted, Start alone; nobody else has either', () => {
    const at = (stage: Record<string, unknown>, me = 's-siti') => taskScreenView(page(me, stage), MAY, NOW)
    const fresh = at({ status: 'todo', startedAt: null, enteredAt: '2026-10-26T03:00:00Z' })
    expect([fresh.take, fresh.status, fresh.banner.title, fresh.submit, fresh.fields.some(f => f.edit)]).toEqual([['accept', 'start'], { label: 'Assigned', tone: 'wait' }, 'Assigned to you', null, false])
    const accepted = at({ startedAt: null })
    expect([accepted.take, accepted.status.label, accepted.submit]).toEqual([['start'], 'Pending', null])
    expect(at({ status: 'todo', startedAt: null }, 's-rachel').take).toEqual([])
    // Four working hours and nobody accepted it.
    expect(at({ status: 'todo', startedAt: null }).status).toEqual({ label: 'Not accepted', tone: 'red' })
  })
})

describe('the doer, working their stage', () => {
  it('their banner, the fields to fill, Submit for approval naming who approves', () => {
    const v = taskScreenView(page('s-siti'), MAY, NOW)
    expect([v.kind, v.banner.tone, v.mine, v.submit, v.decide]).toEqual(['doer', 'me', true, 'Submit for approval', false])
    expect(v.fields.map(f => [f.label, f.edit, f.req, f.display])).toEqual([['Caption', true, true, expect.any(String)], ['Size', true, false, 'A4']])
    expect(v.fill).toEqual({ text: '0 of 1 filled', done: false })
    expect(v.nextLine).toBe('Next up: Rachel approves · told when you submit')
    expect(v.facts.map(f => `${f.k}: ${f.v}`)).toEqual(['Now with: Siti (you)', 'Subsidiary: Carres', expect.stringMatching(/^Stage due: /), 'Stage: 1 of 1'])
    expect([v.doer, v.approvers]).toEqual(['Siti', ['Rachel']])
    // The strip names the viewer's own stage *You*; the approver sees the doer's name.
    expect(v.strip.map(c => c.who)).toEqual(['You'])
    expect(taskScreenView(page('s-rachel', { status: 'review' }), MAY, NOW).strip.map(c => c.who)).toEqual(['Siti'])
  })

  it('what they typed counts before it is saved — and the toast names what is still empty', () => {
    expect(taskScreenView(page('s-siti'), MAY, NOW, { '0:Caption': 'New price' }).fill).toEqual({ text: 'All filled', done: true })
    expect(missingWords(taskScreenView(page('s-siti'), MAY, NOW))).toEqual({ ids: ['0:Caption'], text: 'Fill in Caption' })
    expect(missingWords(taskScreenView(page('s-siti'), MAY, NOW, { '0:Caption': 'New price' }))).toBeNull()
  })

  it('No is an answer to a Yes / No; a stage that asks for nothing by name takes a note', () => {
    const tick = { spec: { form: [{ label: 'Logo checked', type: 'Checkbox' }] }, work: {} }
    expect(taskScreenView(page('s-siti', tick), MAY, NOW)).toMatchObject({ fill: { text: '0 of 1 filled' }, fields: [{ value: '', filled: false }] })
    expect(taskScreenView(page('s-siti', tick), MAY, NOW, { '0:Logo checked': false })).toMatchObject({ fill: { done: true }, fields: [{ value: false, display: 'No' }] })
    const bare = { spec: { form: [] }, work: {} }
    const v = taskScreenView(page('s-siti', bare), MAY, NOW)
    expect([v.fields.map(f => [f.id, f.edit]), missingWords(v)]).toEqual([[[NOTE, true]], { ids: [NOTE], text: 'Fill in Note' }])
    expect(taskScreenView(page('s-siti', bare), MAY, NOW, { [NOTE]: 'Both sizes done' }).fill).toEqual({ text: 'All filled', done: true })
  })

  // 2026-12-27: a quick task's table is asked for since that day, and the phone said only *Fill in Shot list*.
  it('a table is filled in on a computer, and says so — to its person', () => {
    const form = [{ label: 'Caption', type: 'Text' }, { label: 'Shot list', type: 'Table', cols: [{ name: 'Visual', type: 'Text' }] }]
    const at = (work: Record<string, unknown>, me = 's-siti') => taskScreenView(page(me, { spec: { form }, work }), MAY, NOW)
    const table = (v: ReturnType<typeof at>) => { const f = v.fields.find(x => x.type === 'Table')!; return [f.edit, f.filled, f.filled ? f.display : f.empty ?? null] }
    expect([table(at({})), missingWords(at({}))?.text]).toEqual([[false, false, 'Fill in on a computer'], 'Fill in Caption · Fill in Shot list on a computer'])
    const filled = { vals: { Caption: 'New price', 'Shot list': { rows: [['Logo'], ['Price']] } } }
    expect([table(at(filled)), missingWords(at(filled))]).toEqual([[false, true, '2 rows'], null])
    expect(table(at({}, 's-rachel'))).toEqual([false, false, null])
  })

  it('a field given to somebody else says with whom; back, it is there to review', () => {
    const given = (status: string) => [{ id: 't1', code: 'TSK-CAR-2610-001-S1', project: 'p1', stage: 0, title: 'Caption', field: 'Caption', assignee: 's-rachel', dueOn: '2026-10-27', status, startedAt: '2026-10-24T01:00:00Z' }]
    const out = taskScreenView(page('s-siti', {}, [], given('working')), MAY, NOW)
    expect([out.fields[0].edit, out.fields[0].display, out.delivery]).toEqual([false, 'With Rachel, due 27 Oct', null])
    const back = taskScreenView(page('s-siti', {}, [], given('ready')), MAY, NOW)
    expect([back.delivery, back.banner.title, back.submit]).toEqual([{ id: 't1', who: 'Rachel', title: 'Caption' }, 'Rachel delivered', null])
  })

  it('without Marketing · Edit they read it: no inputs, no Submit', () => {
    const v = taskScreenView(page('s-siti'), { ...MAY, edit: false }, NOW)
    expect([v.submit, v.mine, v.fields.some(f => f.edit)]).toEqual([null, false, false])
  })

  it('Complete stage when nobody approves it, the last stage finishing the task', () => {
    const v = taskScreenView(page('s-siti', { appr: [] }), MAY, NOW)
    expect([v.submit, v.nextLine]).toEqual(['Complete stage', 'Last stage — this finishes the task'])
  })

  it('after changes were asked: said so, with the approver’s own words, quoted', () => {
    expect(taskScreenView(page('s-siti', { status: 'changes', changes: { by: 'Rachel', reason: 'Logo bigger', from: null } }), MAY, NOW).status).toEqual({ label: 'Changes', tone: 'wait' })
    const v = taskScreenView(page('s-siti', { status: 'changes', changes: { by: 'Rachel', reason: 'Logo bigger', from: null } }), MAY, NOW)
    expect(v.banner).toEqual({ icon: '↩️', title: 'Rachel asked for changes', text: '“Logo bigger”', tone: 'late' })
    expect(v.submit).toBe('Submit for approval')
  })
})

describe('the approver whose turn it is', () => {
  // 2026-12-27: a file sent up on a computer read *Not filled in yet* here, and there was nothing to open before saying yes.
  it('opens what was made: the files of a field, a link written in one, what came with the stage', () => {
    const art = 'stage/30000000-0000-4000-8000-000000000001/Poster v2.png'
    const stage = {
      status: 'review', spec: { form: [{ label: 'Artwork', type: 'File' }, { label: 'Folder', type: 'File' }, { label: 'Caption', type: 'Text' }] },
      work: { vals: { Folder: 'https://www.canva.com/design/abc', Caption: 'New price' }, files: [{ path: art, name: 'Poster v2.png', field: 'Artwork' }, { path: 'stage/x/a.pdf', name: 'Quote.pdf', field: null }], links: [{ url: 'https://drive.my/raw', label: '' }] },
    }
    const v = taskScreenView(page('s-rachel', stage), MAY, NOW)
    expect(v.status).toEqual({ label: 'Approval', tone: 'wait' })
    expect(v.fields.map(f => [f.label, f.display, f.filled, f.opens])).toEqual([
      ['Artwork', '', true, [{ name: 'Poster v2.png', href: '/files/marketing/stage/30000000-0000-4000-8000-000000000001/Poster%20v2.png' }]],
      ['Folder', '', true, [{ name: 'canva.com/design/abc', href: 'https://www.canva.com/design/abc' }]],
      ['Caption', 'New price', true, []],
      ['Files', '', true, [{ name: 'Quote.pdf', href: '/files/marketing/stage/x/a.pdf' }, { name: 'drive.my/raw', href: 'https://drive.my/raw' }]],
    ])
    // Its person writes the link still: it stands in the box, not beside it.
    const mine = taskScreenView(page('s-siti', { ...stage, status: 'accepted' }), MAY, NOW)
    expect(mine.fields.slice(0, 2).map(f => [f.edit, f.value, f.opens.length])).toEqual([[true, '', 1], [true, 'https://www.canva.com/design/abc', 0]])
  })

  it('Request changes + Approve; the doer is told either way; nothing to type', () => {
    const v = taskScreenView(page('s-rachel', { status: 'review' }), MAY, NOW)
    expect([v.kind, v.decide, v.submit, v.fields.some(f => f.edit)]).toEqual(['approver', true, null, false])
    expect(v.nextLine).toBe('Siti is told either way')
  })

  it('cannot decide without Approve or Edit', () => {
    expect(taskScreenView(page('s-rachel', { status: 'review' }), { ...MAY, decide: false }, NOW).decide).toBe(false)
  })
})

describe('a sub-task, on its own', () => {
  const part = (me: string, more: Record<string, unknown> = {}, events: Record<string, unknown>[] = []) => {
    const p = page(me, {}, [], [{ id: 't1', code: 'TSK-CAR-2610-001-S1', project: 'p1', stage: 0, title: 'Thumbnail', assignee: 's-rachel', dueOn: '2026-10-27', status: 'todo', createdAt: '2026-10-26T03:00:00Z', work: {}, ...more }], events)
    return (typed = {}) => partScreenView(p, p.subtasks[0], MAY, NOW, typed)
  }
  it('Accept and Start, then what it asks for — a note when nothing by name — sent to whoever gave it', () => {
    const fresh = part('s-rachel')()
    expect([fresh.trackId, fresh.title, fresh.take, fresh.status.label, fresh.submit]).toEqual(['TSK-CAR-2610-001-S1', 'Thumbnail', ['accept', 'start'], 'Assigned', null])
    const begun = part('s-rachel', { status: 'working', startedAt: '2026-10-26T03:30:00Z' })
    expect([begun().submit, begun().fields.map(f => [f.label, f.edit]), missingWords(begun())]).toEqual(['Send to Siti', [['Note', true]], { ids: [NOTE], text: 'Fill in Note' }])
    expect(missingWords(begun({ [NOTE]: 'Two sizes' }))).toBeNull()
    const asks = part('s-rachel', { status: 'working', startedAt: '2026-10-26T03:30:00Z', field: 'Caption', ask: { label: 'Caption', type: 'Text' }, work: { vals: { Caption: 'New' } } })()
    expect([asks.fields.map(f => [f.id, f.value]), asks.fill]).toEqual([[['0:Caption', 'New']], { text: 'All filled', done: true }])
  })

  it('whoever gave it says yes or sends it back; its person then reads why', () => {
    const sent = part('s-siti', { status: 'ready', v: 1, work: { notes: 'Two sizes' } })()
    expect([sent.decide, sent.submit, sent.doer, sent.fields[0].display]).toEqual([true, null, 'Rachel', 'Two sizes'])
    const file = part('s-siti', { status: 'ready', v: 1, field: 'Artwork', ask: { label: 'Artwork', type: 'File' }, work: { files: [{ path: 'subtask/x/a.png', name: 'a.png', field: 'Artwork' }] } })()
    expect(file.fields.map(f => [f.label, f.filled, f.display, f.opens])).toEqual([['Artwork', true, '', [{ name: 'a.png', href: '/files/marketing/subtask/x/a.png' }]]])
    const why = [{ id: 9, at: '2026-10-26T03:50:00Z', actor: 'Siti', action: 'delivery returned', stage: 0, reason: 'Logo too small', data: { subtask: 't1' } }]
    const back = part('s-rachel', { status: 'revising', startedAt: '2026-10-26T03:30:00Z' }, why)()
    expect([back.banner.title, back.banner.text, back.submit]).toEqual(['Siti asked for changes', '“Logo too small”', 'Send to Siti'])
  })
})

describe('a field’s value as the save takes it', () => {
  it('only what was typed; an emptied one as null', () => {
    expect([workValue('  '), workValue('x'), workValue([]), workValue(['a']), workValue(false), workValue(true)]).toEqual([null, 'x', null, ['a'], false, true])
    expect([labelOf('0:Caption'), labelOf('2:Size: W')]).toEqual(['Caption', 'Size: W'])
  })
})
