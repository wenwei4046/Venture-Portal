import { expect, it } from 'vitest'
import { PAUSED, startsAfter, whyNot, type WhyFacts } from './why'

// 2026-12-27 — "Task 没有按钮时写原因": what a task waits for, in a few words, where whoever looks can press nothing on it.

const [AINA, RACHEL, SITI] = [{ name: 'Aina', login: true }, { name: 'Rachel', login: true }, { name: 'Siti', login: false }]
const why = (x: Partial<WhyFacts>) => whyNot({ next: 'accept', who: [AINA], ...x })

it('whoever has it, and what they do next', () => {
  expect([why({}), why({ next: 'start' }), why({ next: 'work' }), why({ next: 'yes', who: [RACHEL] })])
    .toEqual(['Waiting for Aina to accept', 'Waiting for Aina to start', 'With Aina', 'With Rachel to approve'])
})
it('one of them says yes, or all of them', () => {
  expect([why({ next: 'yes', who: [RACHEL, AINA] }), why({ next: 'yes', who: [RACHEL, AINA], every: true })]).toEqual(['With Rachel or Aina to approve', 'With Rachel and Aina to approve'])
})
it('nobody of them can sign in to press it', () => {
  expect([why({ who: [SITI] }), why({ next: 'yes', who: [SITI, { name: 'Hana', login: false }] }), why({ next: 'yes', who: [SITI, RACHEL] })])
    .toEqual(['Siti has no login', 'Siti and Hana have no login', 'With Siti or Rachel to approve'])
})
it('it stands still; it is over; it is one’s own and may only be read', () => {
  expect([why({ still: PAUSED }), why({ next: null }), why({ mine: true }), why({ who: [] })]).toEqual(['Paused', '', 'View only', 'Nobody has it'])
})
it('seen as somebody who would have the button — but what stands still stands still for them too', () => {
  expect([why({ as: 'Aina' }), why({ as: 'Aina', still: PAUSED }), why({ as: 'Aina', next: null })]).toEqual(['Viewing as Aina', 'Paused', ''])
})
it('one’s own stage, still to come', () => expect(startsAfter('Design')).toBe('Starts after Design'))
