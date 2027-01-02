import { describe, expect, it } from 'vitest'
import { onItsWay, onlyHeard, saidIn, voiceLine } from './for-ai'

// Every sentence here is made up: none is a customer's.
const V = '[Voice message]'
const voice = (words: string, label = 'ok') => ({ direction: 'in' as const, body: V, voice: { label, words } })
const typed = (body: string, direction: 'in' | 'out' = 'in') => ({ direction, body })

describe('a voice note as the AI reads it', () => {
  it('each figure and each doubtful word with (?)', () => {
    expect(voiceLine({ label: 'ok', words: 'My budget is 3,000, 7 feet, ⟦grey⟧ one' })).toBe('[Voice note] My budget is 3,000(?), 7(?) feet, grey(?) one')
    expect(voiceLine({ label: 'ok', words: '两千块可以吗，我一个人坐' })).toBe('[Voice note] 两千(?)块可以吗，我一个人坐')
    expect(voiceLine({ label: 'ok', words: 'call 012-345 6789' })).toBe('[Voice note] call 012-345 6789(?)')
  })
  it('one that is hard to hear says so, one that is not written down too', () => {
    expect(voiceLine({ label: 'unclear', words: '⟦hm hm⟧' })).toBe('[Voice note, hard to hear] hm hm(?)')
    for (const v of [null, { label: 'wait', words: '' }, { label: 'busy', words: '' }, { label: 'failed', words: '' }]) expect(voiceLine(v)).toMatch(/not written down/)
    expect(voiceLine({ label: 'empty', words: '' })).toMatch(/nothing is said/)
  })
  it('a typed message is as it was', () => expect([saidIn(typed('hello 3000')), saidIn({ ...typed('[Photo]') })]).toEqual(['hello 3000', '[Photo]']))
  it('worth waiting for while it is being written', () => {
    expect([onItsWay({ ...voice(''), voice: null }), onItsWay(voice('', 'wait')), onItsWay(voice('', 'busy'))]).toEqual([true, true, true])
    expect([onItsWay(voice('a')), onItsWay(voice('', 'failed')), onItsWay(typed('hi'))]).toEqual([false, false, false])
  })
})

describe('what was only heard is asked back, never stated', () => {
  const chat = [voice('My budget is 3,000 and the wall is 7 feet')]
  it.each([
    ['With your budget of RM3,000 we have a few.', ['3000']], ['A 7ft wall takes a 3 seater.', ['7']], ['RM 3k is enough!', ['3000']], ['你的预算三千块，没问题。', ['3000']],
    ['Noted: RM3,000.00 and 7 feet.', ['3000', '7']],
  ])('“%s” is stopped', (reply, figures) => expect(onlyHeard(reply, chat, '').sort()).toEqual([...figures].sort()))
  it.each(['Your budget is RM3,000, is that right?', '墙是 7 尺，对吗？', 'We will gladly help. May I know which showroom is near you?', 'RM3,000 betul ke'])('“%s” goes', reply => expect(onlyHeard(reply, chat, '')).toEqual([]))
  it('a figure somebody typed too, or that we gave, is known', () => {
    expect(onlyHeard('RM3,000 is fine.', [...chat, typed('budget 3000')], '')).toEqual([])
    expect(onlyHeard('It is RM3,000.', [typed('RM 3,000', 'out'), ...chat], '')).toEqual([])
    expect(onlyHeard('It is RM3,000.', chat, '<card>TAMMAN 3 seater RM3,000</card>')).toEqual([])
  })
  it('our own voice note is no proof either', () => expect(onlyHeard('It is RM3,000.', [...chat, { ...voice('it is 3000'), direction: 'out' as const }], '')).toEqual(['3000']))
  it('figures said the Chinese way are the same figures', () => {
    const c = [voice('两千五百块，十二尺')]
    expect([onlyHeard('RM2,500 可以。', c, ''), onlyHeard('12 尺的墙没问题。', c, '')]).toEqual([['2500'], ['12']])
    expect(onlyHeard('RM2,500 可以。', [voice('两千五百块'), typed('两千五百块')], '')).toEqual([])
    expect(onlyHeard('RM3,200.', [voice('三千二块')], '')).toEqual(['3200'])
  })
  it('a phone number that was only heard has to be typed', () => {
    const p = [voice('my number is 012 345 6789')]
    expect(onlyHeard('Thank you, a colleague will call you soon.', p, '')).toEqual(['0123456789'])
    expect(onlyHeard('Got it: 012-3456789.', p, '')).toEqual(['0123456789'])
    expect(onlyHeard('Could you type your number here so that we get it right?', p, '')).toEqual([])
    expect(onlyHeard('Please type your phone number here.', p, '')).toEqual([])
    expect(onlyHeard('Thank you, a colleague will call you soon.', [...p, typed('0123456789')], '')).toEqual([])
    expect(onlyHeard('Our sofas are in the showroom.', p, '')).toEqual([])
  })
  it('a chat with no voice note is never looked at', () => expect(onlyHeard('RM3,000.', [typed('hi')], '')).toEqual([]))
})
