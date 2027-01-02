import { describe, expect, it } from 'vitest'
import { OPEN, CLOSE, WORDS_MAX, bare, labelOf, mistaken, named, ownWords, piecesOf, refusedWords, wordsFor, written, type Spoken } from './words'

// Every sentence here is made up: none is a customer's.
const say = (...w: Array<string | [string, number]>): Spoken[] => w.map(x => (typeof x === 'string' ? { text: x, sure: 1 } : { text: x[0], sure: x[1] }))
const product = (name: string, kind = 'SOFA', code: string | null = null, on = true) => ({ name, kind, code, on })
const LIST = [product('TAMMAN', 'SOFA', '7218'), product('PASSIR', 'SOFA', '8212'), product('TANNAH'), product('LOBBI'), product('KABBIN'), product('2376'), product('AKKA-FIRM', 'MATTRESS'), product('ACECOOL', 'MATTRESS'), product('ARIA', 'BEDFRAME', 'aria'), product('OLDIE', 'SOFA', null, false), product('DINING CHAIR', 'DINING')]

describe('the words ElevenLabs is told to listen for', () => {
  const words = wordsFor('PJ, Meranti corner\nhalf leather', ['2990s Kelana Jaya'], LIST)
  it('ours first, then the trade’s, the showrooms’ and the product list’s', () => {
    expect(words.slice(0, 3)).toEqual(['PJ', 'Meranti corner', 'half leather'])
    for (const w of ['2A+L', 'tilam', '几多镭', 'queen size', '2990s Kelana Jaya', 'AKKA-FIRM', 'ACECOOL', 'ARIA']) expect(words).toContain(w)
  })
  it('never a sofa named after an everyday word, a number, one that is not sold, or no furniture we are asked about', () => {
    for (const w of ['TAMMAN', 'PASSIR', 'TANNAH', 'LOBBI', 'KABBIN', '2376', '7218', 'OLDIE', 'DINING CHAIR']) expect(words).not.toContain(w)
  })
  it('not even when its name is put on our own list: an address would be written with it', () => {
    const own = wordsFor('Tamman, TAMMAN corner\nMeranti', [], LIST)
    expect(own).not.toContain('Tamman')
    expect(own.slice(0, 2)).toEqual(['TAMMAN corner', 'Meranti'])
  })
  it('each once, a hundred at most: past that every voice costs as 20 seconds', () => {
    expect(new Set(words.map(w => w.toLowerCase())).size).toBe(words.length)
    expect(wordsFor('', [], Array.from({ length: 300 }, (_, i) => product(`Model ${i}x`, 'MATTRESS'))).length).toBe(WORDS_MAX)
  })
  it('leaves out what ElevenLabs refuses, and says which', () => {
    const typed = 'good word, a b c d e f, <b>x</b>\nx'
    expect(ownWords(typed)).toEqual(['good word', 'a b c d e f', '<b>x</b>', 'x'])
    expect(refusedWords(typed)).toEqual(['a b c d e f', '<b>x</b>', 'x'])
    expect(wordsFor(typed, [], [])).toContain('good word')
    expect(wordsFor(typed, [], []).some(w => /</.test(w))).toBe(false)
  })
})

describe('what was heard, written down', () => {
  it('marks a doubtful word, and a run of them once', () => {
    expect(written(say('I', ' ', 'want', ' ', ['queen', 0.3], ' ', ['size', 0.2], ' ', 'please', '.'))).toBe('I want ⟦queen size⟧ please.')
    expect(written(say('我', '要', ['滴', 0.1], '浪', '。'))).toBe('我要⟦滴⟧浪。')
  })
  it('never marks a comma or a stop, and keeps them', () => {
    expect(written(say('好', ['，', 0.1], '谢谢', ['。', 0.2]))).toBe('好，谢谢。')
    expect(written(say(['八', 0.2], '，', ['九', 0.2], '。'))).toBe('⟦八，九⟧。')
    expect(written(say('不用', ['，king', 0.2], ' ', 'size', ['，yes。', 0.1]))).toBe('不用，⟦king⟧ size，⟦yes⟧。')
  })
  it('shortens a long pause, and a mark somebody’s words brought along is no mark', () => {
    expect(written(say('呃', '......', '我', '要'))).toBe('呃…我要')
    expect(written(say('a⟦b⟧'))).toBe('ab')
  })
  it('comes apart again into what was heard and what was not', () => {
    expect(piecesOf('a ⟦b⟧ c')).toEqual([{ text: 'a ', unsure: false, at: 0 }, { text: 'b', unsure: true, at: 3 }, { text: ' c', unsure: false, at: 5 }])
    expect(bare(`${OPEN}x${CLOSE} y`)).toBe('x y')
  })
  it('says how it came out', () => {
    expect(labelOf('两个人坐的沙发', 0.99)).toBe('ok')
    expect(labelOf('两个人坐的⟦沙发⟧', 0.99)).toBe('ok')
    expect(labelOf('⟦两个人坐⟧的沙发', 0.99)).toBe('unclear')
    expect(labelOf('嗯嗯', 0.4)).toBe('unclear')
    expect(labelOf('…。', 0.9)).toBe('empty')
    expect(labelOf('', 0.9)).toBe('empty')
  })
  it('knows a language nobody spoke', () => {
    expect(mistaken('파란 소파')).toBe(true)
    expect(mistaken('あおいソファ')).toBe(true)
    expect(mistaken('a blue sofa, 蓝色沙发, sofa biru, নীল সোফা')).toBe(false)
  })
})

describe('our names, and the addresses that sound like them', () => {
  it.each([
    ['Taman sofa 多少钱', 'TAMMAN sofa 多少钱'], ['我要那个沙发 Taman', '我要那个沙发 TAMMAN'], ['the Pasir 3 seater', 'the PASSIR 3 seater'], ['taman 2A+L half leather', 'TAMMAN 2A+L half leather'],
    ['model Tanah ada?', 'model TANNAH ada?'], ['the lobby sofa', 'the LOBBI sofa'], ['sofa cabin', 'sofa KABBIN'], ['⟦Taman⟧ sofa', '⟦TAMMAN⟧ sofa'],
  ])('“%s” is the sofa', (from, to) => expect(named(from, LIST)).toBe(to))
  it.each([
    'Taman Maluri', '我住在 Taman Desa', 'Jalan Pasir, Cheras', 'Pasir Gudang 有送吗', 'sofa Taman Desa 送不送', 'tanah kosong', 'hotel lobby', 'dekat Taman', 'taman',
  ])('“%s” stays an address', words => expect(named(words, LIST)).toBe(words))
  it('a mattress said in Malay is written as it is, whatever it sounded like', () => expect(named('蓝色的⟦滴⟧浪，地浪和床', [])).toBe('蓝色的tilam，tilam和床'))
  it('with no such sofa on the list, nothing is touched', () => expect(named('Taman sofa', [product('ARIA')])).toBe('Taman sofa'))
  it('one that is not sold any more is not written', () => expect(named('Taman sofa', [product('TAMMAN', 'SOFA', null, false)])).toBe('Taman sofa'))
})
