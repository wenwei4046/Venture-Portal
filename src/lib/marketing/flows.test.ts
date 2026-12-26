import { describe, expect, it } from 'vitest'
import { sampleBoard, sampleStaff } from '@/test/mkt-sample'
import { sampleNewTask, sampleWorkflows } from '@/test/mkt-sample-newtask'
import { boardFromRow } from './board'
import { flowCalled, flowPeople, flowsFromRow, flowSign, flowStands, flowWords, peopleFromRow, unnamed } from './flows'

// 2026-12-27 — the workflows as Builder › Workflow shows them (Marketing View v2, note 08): one name each, a draft until Save.

const row = (more: object) => ({ workflows: [{ id: 'w', action: 'Reels video', tname: 'Standard', rev: 3, version: 2, changed: false, inUse: false, draft: [], canvas: {}, ...more }] })
const one = (more: object = {}) => flowsFromRow(row(more))[0]

describe('a workflow is one name', () => {
  it('its category’s, with its template’s after it where that says something', () => {
    expect([flowCalled('Reels video', 'Standard'), flowCalled('Reels video', 'Full production')]).toEqual(['Reels video', 'Reels video · Full production'])
    expect(flowsFromRow(sampleWorkflows()).map(w => w.name)).toEqual(['Banner', 'Design photo', 'Fair booth', 'Landing page', 'Media buying', 'Product photos', 'Reels video', 'Social media poster', 'Weekly post'])
  })
  it('one nobody named yet', () => {
    expect(['', ' ', 'New workflow', 'new workflow 2', 'New workflow for fairs', 'Reels'].map(unnamed)).toEqual([true, true, true, true, false, false])
  })
  it('a draft until it is saved, edited since — by what the database says of it', () => {
    expect([one(), one({ changed: true }), one({ version: 0 })].map(w => [w.edited, flowStands(w)])).toEqual([[false, ''], [true, 'Edited · '], [true, 'Draft · ']])
    expect(one({ changed: undefined }).edited).toBe(true)
  })
  it('its sign: the one picked, else what its name says', () => {
    expect([flowSign(one({ icon: 'store' })), flowSign(one()), one().icon]).toEqual(['store', 'video', null])
  })
  it('a search looks through its name, its stages and whoever does them', () => {
    const reels = flowsFromRow(sampleWorkflows()).find(w => w.name === 'Reels video')!
    const nameOf = (id: string) => (id === sampleStaff('Mei') ? 'Mei' : '')
    expect(['reels', 'caption', 'mei'].every(q => flowWords(reels, nameOf).includes(q))).toBe(true)
  })
  it('nothing where nothing is', () => {
    expect([flowsFromRow(null), flowsFromRow({ workflows: [{ action: 'x' }, 'junk'] })]).toEqual([[], []])
  })
})

describe('Marketing’s people', () => {
  it('the same from the board and from New Task’s own read: managers and directors lead', () => {
    const board = flowPeople(boardFromRow(sampleBoard()))
    const sheet = peopleFromRow(sampleNewTask().team)
    expect(sheet.map(p => [p.id, p.name, p.hue, p.load, p.leads])).toEqual(board.map(p => [p.id, p.name, p.hue, p.load, p.leads]))
    expect(sheet.filter(p => p.leads).map(p => p.name)).toEqual(['Rachel'])
    expect(peopleFromRow([{ id: 'a', first: 'JAY', title: 'CREATIVE DIRECTOR' }, { id: 'b', full: 'SITI NURUL', title: 'VIDEOGRAPHER' }, { first: 'No id' }]).map(p => [p.name, p.leads])).toEqual([['Jay', true], ['Siti Nurul', false]])
  })
})
