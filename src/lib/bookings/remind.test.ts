import { describe, expect, it } from 'vitest'
import { REMINDER_TIMES, TOLD, asksChange, buttonsOf, byHand, plainWords, reminderLines, reminderProblem, settingOf, whenIn, type Reminder } from './remind'

const shop = { name: '2990s PJ', address: '51, Jln Utara', mapUrl: 'https://maps.app.goo.gl/x' }, start = '2027-01-10T14:00:00+08:00', NOW = Date.parse('2027-01-09T10:05:00Z')
const r = (o: Partial<Reminder> = {}): Reminder => ({ kind: 'before', at: '2027-01-09T10:02:00Z', state: 'sent', hold: '', why: '', by: '', seenBy: '', answer: null, answeredAt: null, ...o })

describe('a showroom’s reminders', () => {
  const blank = settingOf({ shop: 'PJ', brandId: 'b', most: null, steps: null })
  it('are all off until somebody sets them, at six the evening before, ten that morning and noon the day after', () => {
    expect([blank.most, Object.values(blank.steps)]).toEqual([3, [{ on: false, days: 1, time: '18:00' }, { on: false, time: '10:00' }, { on: false, time: '12:00' }]])
    expect([REMINDER_TIMES[0], REMINDER_TIMES.at(-1), reminderProblem(blank)]).toEqual(['09:00', '20:30', null])
  })
  it('are not kept with a fourth message, at night, or eight days ahead', () => {
    const say = (o: object) => reminderProblem({ ...blank, ...o })
    expect([say({ most: 4 }), say({ steps: { ...blank.steps, day: { on: true, time: '21:00' } } }), say({ steps: { ...blank.steps, before: { on: true, days: 8, time: '18:00' } } })])
      .toEqual(['One to three messages a visit.', 'A reminder goes between 9 am and 8:30 pm.', 'One to seven days before.'])
  })
})

describe('the words code puts in', () => {
  it('say the day and the hour in each language', () => expect((['en', 'zh', 'ms'] as const).map(l => whenIn(start, l))).toEqual(['Sun 10 Jan, 2:00 pm', '礼拜日 10 Jan，2:00 pm', 'Ahad 10 Jan, 2:00 pm']))
  it('keep every button within Messenger’s twenty letters', () => expect((['before', 'day', 'missed'] as const).flatMap(k => (['en', 'zh', 'ms'] as const).flatMap(l => buttonsOf(k, l))).every(b => b.length <= 20)).toBe(true))
  it('are ready for somebody to send by hand where the agent wrote none', () => {
    expect(plainWords('before', { name: 'Mdm Lee', start }, shop)).toBe('Hi Mdm Lee, a reminder of your visit:\nSun 10 Jan, 2:00 pm\n2990s PJ · 51, Jln Utara\nhttps://maps.app.goo.gl/x\n\nWill you be coming?')
    expect(plainWords('day', { name: '陈小姐', start }, { ...shop, address: '', mapUrl: '' })).toBe('陈小姐 你好，提醒你约好的时间：\n礼拜日 10 Jan，2:00 pm\n2990s PJ\n\n会到吗？')
    expect(plainWords('missed', { name: 'Raj', start }, shop)).toBe('Hi Raj, we did not get to see you on Sun 10 Jan, 2:00 pm. Would you like another time?')
  })
  it('do not say that it is automatic where a person sends it', () => {
    for (const t of Object.values(TOLD)) expect(byHand(`Hi!\n\n${t}`)).toBe('Hi!')
    expect(byHand('')).toBe('')
  })
  it('say of one that goes by itself that it is automatic, and nothing of AI', () =>
    expect([/automatic/.test(TOLD.en), /自动/.test(TOLD.zh), /automatik/.test(TOLD.ms), /\bAI\b|assistant|助理|助手|机器人|pembantu/i.test(Object.values(TOLD).join(' '))]).toEqual([true, true, true, false]))
})

describe('how it reads on a visit', () => {
  it('says what went, what did not and why, and what they answered; not that one is being written', () => {
    expect(reminderLines({ reminders: [r({ answer: 'coming' }), r({ kind: 'day', state: 'open', hold: 'waiting', why: 'They asked about parking.' }), r({ state: 'by_hand', by: 'Mei Ling' }), r({ state: 'sending' }), r({ state: 'sending', at: '2027-01-09T09:00:00Z' }), r({ state: 'writing' }), r({ kind: 'closed', state: 'by_hand', by: 'Mei Ling' }), r({ state: 'not_needed', why: 'They wrote today that they are coming.' }), r({ state: 'not_needed', by: 'Mei Ling', hold: 'unsure', why: 'Her husband writes now.' }), r({ answer: 'words', seenBy: 'Mei Ling' })] }, NOW))
      .toEqual(['Sent Sat 9 Jan, 6:02 pm · will come', 'Not sent: They asked about parking.', 'By hand, Mei Ling · Sat 9 Jan, 6:02 pm', 'Sending · Sat 9 Jan, 6:02 pm', 'May not have gone · Sat 9 Jan, 5:00 pm', 'Closed then, seen to by Mei Ling · Sat 9 Jan, 6:02 pm',
        'Not needed: They wrote today that they are coming.', 'Chat read by Mei Ling · Sat 9 Jan, 6:02 pm', 'Sent Sat 9 Jan, 6:02 pm · wrote back, seen to by Mei Ling'])
    expect(reminderLines({}, NOW)).toEqual([])
  })
  it('asks for another time until somebody has seen to it', () => {
    const asks = (o: Partial<Reminder>, state: 'booked' | 'confirmed' = 'booked') => asksChange({ state, reminders: [r({ answer: 'change', ...o })] })
    expect([asks({}), asks({ seenBy: 'Mei Ling' }), asks({}, 'confirmed'), asks({ answer: 'coming' })]).toEqual([true, false, false, false])
  })
})
