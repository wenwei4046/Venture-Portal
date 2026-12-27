import { describe, expect, it } from 'vitest'
import { SAMPLE_TODAY, sampleStaff } from '@/test/mkt-sample'
import { SAMPLE_FLOWS, sampleFlowDoc } from '@/test/mkt-sample-newtask'
import { addStage, blankDoc, docFromRow, setWho, setYes, type FlowDoc } from './flow-doc'
import { LOOK, lookOn, previewDoc, type Look } from './flow-preview'
import { EMPTY_WORK } from './tasks'

// 2026-12-27 — what each person of a workflow will see (Marketing View v2, note 08): the task page's own document, at one of its
// stages, through one pair of eyes.

const NAMES = ['Aina', 'Ali', 'Hafiz', 'Jason', 'Mei', 'Rachel', 'Siti', 'Wei Lun']
const nameOf = (id: string) => NAMES.find(n => sampleStaff(n) === id) ?? ''
const flow = SAMPLE_FLOWS.find(w => w.id === 'reels')!
const reels = (() => { const x = sampleFlowDoc(flow); return docFromRow(x.stages, x.canvas) })()
const see = (look: Partial<Look> = {}, d: FlowDoc = reels) => previewDoc(d, { ...LOOK, ...look }, nameOf, SAMPLE_TODAY, null)

describe('the page a workflow makes', () => {
  it('whoever does the first stage fills it in; the others read what theirs will ask', () => {
    const v = see()
    expect([v.at, v.act, v.sent, v.due]).toEqual([0, 'do', false, '2027-01-05'])
    expect(v.stages.map(s => [s.at, s.shows, s.who, s.when])).toEqual([
      ['now', 'fill', 'Mei', '28 Dec'], ['next', 'asks', 'Ali', '29 Dec'], ['next', 'asks', 'Ali', '1 Jan'], ['next', 'asks', 'Jason', '4 Jan'], ['next', 'asks', 'Jason', '5 Jan'],
    ])
    expect(v.stages[0].form.map(f => f.label)).toEqual(['Hook', 'Shot list', 'Script doc'])
    expect(v.go).toEqual({ says: 'Send to Rachel', stamp: true, pick: null })
    // Nothing on it is late, and none of it can be passed on: it is a look.
    expect(v.stages.some(s => s.late || s.may.pass || s.may.move)).toBe(false)
  })
  it('through the eyes of whoever says yes: what was given, approve or ask for changes', () => {
    const v = see({ eye: 0 })
    expect([v.act, v.sent, v.stages[0].shows, v.go.says]).toEqual(['ok', true, 'gave', 'Approve'])
    expect(v.stages[0].log.map(l => [l.says, l.look])).toEqual([[expect.stringMatching(/ sent v1$/), undefined], ['Rachel to approve', 'now']])
  })
  it('its buttons lead on: sent, approved, the next stage, done after the last', () => {
    const steps: string[] = []
    for (let look = LOOK, n = 0; n < 12; n++, look = lookOn(reels, look)) {
      const v = see(look)
      steps.push(v.at < reels.stages.length ? `${v.stages[v.at].name}: ${v.go.says}` : 'Done')
      if (v.at === reels.stages.length) break
    }
    expect(steps).toEqual(['Script: Send to Rachel', 'Script: Approve', 'Shoot: Next', 'Edit: Send to Rachel', 'Edit: Approve', 'Caption: Next', 'Post: Finish', 'Done'])
    expect(see({ at: 5 }).stand.says).toBe('Done')
  })
  it('sent back, it says by whom and why, and is sent a second time', () => {
    const back = { sid: reels.stages[0].sid, who: 'Rachel', why: 'Shorter' }
    expect(see({ back }).stages[0].log[0]).toMatchObject({ says: 'Rachel asked for changes', why: 'Shorter', look: 'back' })
    expect(see({ back, eye: 0 }).stages[0].log.map(l => l.says)).toEqual(['Rachel asked for changes', expect.stringMatching(/ sent v2$/), 'Rachel to approve'])
    expect(lookOn(reels, { ...LOOK, back }).back).toBe(back)
    expect(lookOn(reels, { ...LOOK, eye: 0, back }).back).toBeNull()
  })
  it('what was typed is read by the one after, a table’s cells under its rows’ names', () => {
    const { sid } = reels.stages[0]
    const said = { [sid]: { ...EMPTY_WORK, vals: { Hook: 'New sofa', 'Shot list': JSON.stringify([['Sofa', 'Hi', '8']]) } } }
    const { vals } = see({ eye: 0, said }).stages[0].work
    expect(vals.Hook).toBe('New sofa')
    expect(JSON.parse(String(vals['Shot list']))[0]).toEqual(['Opening', 'Sofa', 'Hi', '8'])
  })
  it('nobody named yet: left to be chosen, a stage that ends it finishes it', () => {
    const v = see({}, addStage(blankDoc(), 1, 'Design'))
    expect(v.stages.map(s => [s.name, s.who])).toEqual([['Stage 1', 'Choose later'], ['Design', 'Choose later']])
    expect(see({ at: 1 }, addStage(blankDoc(), 1)).go.says).toBe('Finish')
    // Passed to somebody else by name, to oneself without one.
    const two = setWho(addStage(blankDoc(), 1), 1, sampleStaff('Siti'))
    expect(see({}, two).go.says).toBe('Pass to Siti')
    expect(see({}, setWho(two, 0, sampleStaff('Siti'))).go.says).toBe('Next')
    expect(see({}, setYes(two, 0, 0, 'assign')).go.says).toBe('Send for approval')
    expect(see({}, setYes(two, 0, 0, 'pic')).go.says).toBe('Send to PIC')
  })
  it('one past an approval that was taken off since is whoever does it', () => {
    expect(see({ eye: 0 }, setYes(reels, 0, 0, null))).toMatchObject({ sent: false, act: 'do' })
    expect(see({ at: 40 })).toMatchObject({ at: 5, act: '' })
  })
  it('for a task it wears its name and its brief', () => {
    const v = previewDoc(reels, LOOK, nameOf, SAMPLE_TODAY, { name: 'CNY reels', brief: '30 seconds' })
    expect([v.name, v.brief]).toEqual(['CNY reels', '30 seconds'])
    expect(see().name).toBe('')
  })
  it('…and its own days, a stage nobody has written yet on the day it is due', () => {
    const d = addStage(reels, 5)
    const days = new Map(reels.stages.map((s, i) => [s.sid, `2027-01-2${i}`]))
    const v = previewDoc(d, LOOK, nameOf, SAMPLE_TODAY, { name: '', due: '2027-01-24', days })
    expect([v.stages.map(s => s.when), v.due]).toEqual([['20 Jan', '21 Jan', '22 Jan', '23 Jan', '24 Jan', '24 Jan'], '2027-01-24'])
  })
})
