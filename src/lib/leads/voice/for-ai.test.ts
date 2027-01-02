import { describe, expect, it } from 'vitest'
import { VOICE_RULE, onItsWay, onlyHeard, saidIn, unmarked, voiceLine } from './for-ai'

// Every sentence here is made up: none is a customer's.
const V = '[Voice message]'
const voice = (words: string, label = 'ok') => ({ direction: 'in' as const, body: V, voice: { label, words } })
const typed = (body: string, direction: 'in' | 'out' = 'in') => ({ direction, body })
/** Put right by a person: as the machine had written it, and as it is now. */
const right = (heard: string, words: string, label = 'ok') => ({ direction: 'in' as const, body: V, voice: { label, words, heard } })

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

// The user, shown both ways by an example, a colleague who puts 9 feet right to 6: "Go with b".
describe('what a person put right counts as typed', () => {
  it.each([
    ['the figure, and nothing else in the same voice', 'my wall is 9 feet and my budget is 3,000', 'my wall is 6 feet and my budget is 3,000', 'my wall is 6 feet(checked) and my budget is 3,000(?)'],
    ['a doubtful one that was right as it stood', '⟦七⟧尺的沙发，两千块', '七尺的沙发，两千块', '七尺(checked)的沙发，两千(?)块'],
    ['words too', 'queen ⟦side⟧ ⟦tree⟧ pieces', 'queen size three pieces', 'queen size three(checked) pieces'],
    ['one doubtful word put right, the other not', 'queen ⟦side⟧ ⟦tree⟧ pieces', 'queen size ⟦tree⟧ pieces', 'queen size(checked) tree(?) pieces'],
    ['a figure by its unit', 'about 9 feet', 'about 9 inches', 'about 9 inches(checked)'],
    ['a figure by its unit, in Chinese', '我要六七的', '我要六尺的', '我要六尺(checked)的'],
    ['not a figure beside a word that was put right', 'Queen 6 feet', 'King 6 feet', 'King(checked) 6(?) feet'],
    ['a phone number whole, whichever digit it was', 'call 012-345 6780 ok', 'call 012-345 6789 ok', 'call 012-345 6789(checked) ok'],
    ['not what stays when a word beside it goes', 'not 6 feet', '6 feet', '6(?) feet'],
    ['each figure of a voice that was written anew', 'hm ⟦hm hm⟧', 'a 3 seater, about 2,000, near PJ', 'a 3 seater(checked), about 2,000(checked), near PJ(checked)'],
    ['nothing, put back as the machine had it', 'a 9 feet wall', 'a 9 feet wall', 'a 9(?) feet wall'],
  ])('%s', (_, heard, words, line) => expect(voiceLine({ label: 'ok', words, heard })).toBe(`[Voice note] ${line}`))
  it('so the reply may state it, and nothing else of that voice', () => {
    const chat = [right('9 feet, budget 3,000', '6 feet, budget 3,000')]
    expect([onlyHeard('A 6ft wall takes a 3 seater.', chat, ''), onlyHeard('6 尺没问题。', chat, ''), onlyHeard('6 feet, and RM3,000 is enough.', chat, '')]).toEqual([[], [], ['3000']])
    expect(onlyHeard('六尺可以。', [right('九尺', '六尺')], '')).toEqual([])
    expect(onlyHeard('6 feet is fine.', [right('9 feet', '⟦6⟧ feet')], '')).toEqual(['6'])
  })
  it('a phone number that was put right need not be typed', () => {
    expect(onlyHeard('Thank you, a colleague will call you soon.', [right('012-345 6780', '012-345 6789')], '')).toEqual([])
    expect(onlyHeard('Thank you, a colleague will call you soon.', [right('⟦hm⟧ 012-345 6789', 'yes 012-345 6789')], '')).toEqual(['0123456789'])
  })
  it('our own voice note that was put right is as good as a message of ours', () => expect(onlyHeard('It is RM2,990.', [voice('two nine nine zero, 2990'), { ...right('1990', '2990'), direction: 'out' as const }], '')).toEqual([]))
  it('so much of it new that nobody could say what is asked back', () => {
    const many = (w: string) => Array.from({ length: 1500 }, () => w).join(' ')
    expect(voiceLine({ label: 'ok', heard: many('a'), words: `${many('b')} 6 feet` })).toMatch(/b 6\(\?\) feet$/)
  })
  it('the AI is told what the two marks are, and neither reaches a customer', () => {
    expect(VOICE_RULE).toMatch(/\(checked\) stands behind what one of us listened to and put right: take it as if the customer had typed it/)
    expect(unmarked('6 feet(checked) is fine, and RM 3,000 (?) too')).toBe('6 feet is fine, and RM 3,000 too')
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
