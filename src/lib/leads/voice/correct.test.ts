import { describe, expect, it } from 'vitest'
import { between, corrected, heardAt, listenable, tidy, wordAt } from './correct'

// Every sentence here is made up.
const TEXT = '我要 Queen ⟦Side⟧ 的床，2A+L 的沙发呢？'
const at = (letters: string, text = TEXT) => text.indexOf(letters)
const word = (i: number, text = TEXT) => { const s = wordAt(text, i); return s && text.slice(s.from, s.to) }

describe('the word that was pressed', () => {
  it('a doubtful one whole, wherever in it, with its marks', () => {
    for (const i of [at('⟦'), at('Side'), at('ide'), at('⟧')]) expect(word(i)).toBe('⟦Side⟧')
    expect(heardAt(TEXT, wordAt(TEXT, at('Side'))!)).toBe('Side')
  })
  it('a plain one too: a word, a code with a plus in it, a figure, and of Chinese what belongs together', () => {
    expect([word(at('ueen')), word(at('A+L')), word(at('+L'))]).toEqual(['Queen', '2A+L', '2A+L'])
    expect(word(3, 'RM 2,990 ok')).toBe('2,990')
    expect(word(at('发'))).toBe('沙发')
  })
  it('a space, a comma or nothing is no word', () => {
    expect([word(at(' Queen')), word(at('，')), word(999), word(-1)]).toEqual([null, null, null, null])
  })
})

describe('what was marked with the mouse', () => {
  it('goes from the first letter to the last, a doubtful word whole', () => {
    const s = between(TEXT, at('Queen'), at('Side') + 1)!
    expect(TEXT.slice(s.from, s.to)).toBe('Queen ⟦Side⟧')
    expect(heardAt(TEXT, s)).toBe('Queen Side')
  })
  it('a space at either end is left out: a double click brings one along', () => {
    const s = between(TEXT, at(' Queen'), at('Queen') + 5)!
    expect(TEXT.slice(s.from, s.to)).toBe('Queen')
    expect(between('a  b', 1, 2)).toBeNull()
  })
})

describe('put right', () => {
  it('there and nowhere else, and it is not doubtful any more', () => {
    expect(corrected(TEXT, wordAt(TEXT, at('Side'))!, ' size ')).toBe('我要 Queen size 的床，2A+L 的沙发呢？')
    expect(corrected(TEXT, between(TEXT, at('Queen'), at('Side'))!, 'queen size')).toBe('我要 queen size 的床，2A+L 的沙发呢？')
  })
  it('left as it is, somebody has heard that it was right', () => {
    expect(corrected(TEXT, wordAt(TEXT, at('Side'))!, 'Side')).toBe('我要 Queen Side 的床，2A+L 的沙发呢？')
  })
  it('the other doubtful words stay so', () => {
    const two = '⟦a⟧ and ⟦b⟧'
    expect(corrected(two, wordAt(two, 1)!, 'x')).toBe('x and ⟦b⟧')
  })
  it('one line, and our own marks cannot be typed', () => {
    expect(tidy(' a⟦b⟧\n c ')).toBe('ab c')
  })
})

describe('worth listening for from now on', () => {
  it('a word of ours', () => {
    for (const w of ['Meranti', '2A+L', '2990s', 'half leather', '几多镭', 'PJ']) expect(listenable(w)).toBe(true)
  })
  it('not a figure, a price, a single letter, nor more than ElevenLabs takes', () => {
    for (const w of ['7', '2,990', 'RM2990', 'rm 3k', 'x', '', 'one two three four five six', 'a <b>']) expect(listenable(w)).toBe(false)
  })
})
