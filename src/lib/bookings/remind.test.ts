import { describe, expect, it } from 'vitest'
import { REMINDER_TIMES, asksChange, blankSetting, fillWords, reminderLines, reminderProblem, type Reminder, type ReminderSetting } from './remind'

const pj = { name: '2990s PJ', address: '51, Jln Utara', mapUrl: 'https://maps.app.goo.gl/x' }, lee = { name: 'Mdm Lee', start: '2027-01-09T14:00:00+08:00' }
const blank = blankSetting('PJ', 'b')
const on = (o: Partial<ReminderSetting['steps']> = {}): ReminderSetting => ({ ...blank, steps: { ...blank.steps, before: { ...blank.steps.before, on: true }, ...o } })

describe('a showroom’s reminders', () => {
  it('begin off, at the hours the owner said, and would be kept as they are', () => {
    expect(Object.values(blank.steps).map(s => [s.on, s.time])).toEqual([[false, '18:00'], [false, '10:00'], [false, '12:00']])
    const all = { ...blank, steps: { before: { ...blank.steps.before, on: true }, day: { ...blank.steps.day, on: true }, missed: { ...blank.steps.missed, on: true } } }
    expect([reminderProblem(blank), reminderProblem(all)]).toEqual([null, null])
  })
  it('go at no hour of the night', () => {
    expect([REMINDER_TIMES[0], REMINDER_TIMES.at(-1), REMINDER_TIMES.length]).toEqual(['09:00', '20:30', 24])
    expect(reminderProblem(on({ day: { ...blank.steps.day, time: '21:00' } }))).toMatch(/between 9 am/)
  })
  it('say what stops them, in the database’s words', () => {
    expect([
      reminderProblem({ ...blank, most: 4 }), reminderProblem(on({ before: { ...blank.steps.before, on: true, days: 8 } })), reminderProblem(on({ before: { ...blank.steps.before, on: true, zh: ' ' } })),
      reminderProblem(on({ before: { ...blank.steps.before, on: true, en: 'See you!' } })), reminderProblem({ ...blank, answers: { ...blank.answers, no: { en: 'x'.repeat(301), zh: '' } } }),
    ]).toEqual(['One to three messages a visit.', 'One to seven days before.', 'Write both, the English and the Chinese.', 'Say when: put {when} in the words, the English and the Chinese.', 'An answer is too long (300 characters at most).'])
    // One that is off needs no words.
    expect(reminderProblem({ ...blank, steps: { ...blank.steps, day: { ...blank.steps.day, en: '', zh: '' } } })).toBeNull()
  })
})

describe('the words', () => {
  it('have the time and the place in them, in the customer’s language', () => {
    expect(fillWords('Hi {name}:\n{when}\n{where}', 'en', lee, pj)).toBe('Hi Mdm Lee:\nSat 9 Jan, 2:00 pm\n2990s PJ · 51, Jln Utara\nhttps://maps.app.goo.gl/x')
    expect(fillWords('{name} 你好：{when}\n{where}', 'zh', lee, { ...pj, address: '', mapUrl: '' })).toBe('Mdm Lee 你好：礼拜六 9 Jan，2:00 pm\n2990s PJ')
  })
})

describe('on a visit', () => {
  const now = Date.parse('2027-01-08T10:05:00Z')
  const r = (o: Partial<Reminder>): Reminder => ({ kind: 'before', at: '2027-01-08T10:02:00Z', state: 'sent', why: '', by: '', answer: null, answeredAt: null, ...o })
  it('say what went, what did not and why, who did it by hand, and the answer', () => {
    expect(reminderLines({ reminders: [r({ answer: 'coming' }), r({ kind: 'day', state: 'failed', why: 'No token.' }), r({ state: 'by_hand', by: 'Wei Lam' }), r({ kind: 'closed', state: 'by_hand', by: 'Wei Lam' })] }, now))
      .toEqual(['Sent Fri 8 Jan, 6:02 pm · will come', 'Not sent: No token.', 'By hand, Wei Lam · Fri 8 Jan, 6:02 pm', 'Closed then, seen to by Wei Lam · Fri 8 Jan, 6:02 pm'])
    expect([reminderLines({}, now), reminderLines({ reminders: [r({ state: 'sending' })] }, now), reminderLines({ reminders: [r({ state: 'sending' })] }, now + 15 * 60_000)]).toEqual([[], ['Sending · Fri 8 Jan, 6:02 pm'], ['May not have gone · Fri 8 Jan, 6:02 pm']])
  })
  it('ask for another time until somebody has seen to it', () => {
    expect([asksChange({ state: 'booked', reminders: [r({ answer: 'change' })] }), asksChange({ state: 'booked', reminders: [r({ answer: 'change', by: 'Wei Lam' })] }), asksChange({ state: 'cancelled', reminders: [r({ answer: 'change' })] })]).toEqual([true, false, false])
    // Said since that they will come, or come: they ask no more. Whoever missed it still does.
    expect((['confirmed', 'came', 'no_show'] as const).map(state => asksChange({ state, reminders: [r({ answer: 'change' })] }))).toEqual([false, false, true])
  })
})
