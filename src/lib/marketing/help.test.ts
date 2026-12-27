import { describe, expect, it } from 'vitest'
import { backIn, helpIn, withHelp } from './help'

// 2026-12-27 — a manager works for a colleague: for whom stands in the address, and goes along from a task to a part of it and back.

const AINA = '11111111-1111-4111-8111-111111111111'
const SITI = '22222222-2222-4222-8222-222222222222'

describe('whom one works for, in the address', () => {
  it('is a person’s id, and nothing else', () => {
    expect([helpIn(AINA), helpIn('a b'), helpIn('<x>'), helpIn(''), helpIn(['x']), helpIn(null)]).toEqual([AINA, null, null, null, null, null])
  })
  it('is put in, changed and taken out; whatever else stands there stays', () => {
    expect(withHelp('/marketing/projects/TSK-1', AINA)).toBe(`/marketing/projects/TSK-1?for=${AINA}`)
    expect(withHelp(`/marketing?who=${AINA}&month=2027-01&for=${SITI}#now`, AINA)).toBe(`/marketing?who=${AINA}&month=2027-01&for=${AINA}#now`)
    expect(withHelp(`/marketing/projects/TSK-1?for=${AINA}#say=3`, null)).toBe('/marketing/projects/TSK-1#say=3')
    expect(withHelp('/marketing/projects/TSK-1#now', null)).toBe('/marketing/projects/TSK-1#now')
  })
})

describe('the way back from a task', () => {
  it('to a task it was opened from: worked on for the same person, or no more', () => {
    expect(backIn('/marketing/projects/TSK-1', AINA)).toBe(`/marketing/projects/TSK-1?for=${AINA}`)
    expect(backIn(`/marketing/projects/TSK-1?for=${AINA}`, null)).toBe('/marketing/projects/TSK-1')
  })
  it('to their space: worked in where the task still is theirs, looked at once it is somebody else’s or the work was stopped', () => {
    const space = `/marketing?who=${AINA}`
    expect([backIn(space, AINA), backIn(`${space}&for=${AINA}`, AINA)]).toEqual([`${space}&for=${AINA}`, `${space}&for=${AINA}`])
    expect([backIn(`${space}&for=${AINA}`, null), backIn(`${space}&for=${AINA}`, SITI)]).toEqual([space, space])
  })
  it('to any other page, and to one’s own space: as it was', () => {
    expect(['/marketing', '/marketing/projects?q=raya', '/marketing/campaigns/CMP-1'].map(h => backIn(h, AINA))).toEqual(['/marketing', '/marketing/projects?q=raya', '/marketing/campaigns/CMP-1'])
  })
})
