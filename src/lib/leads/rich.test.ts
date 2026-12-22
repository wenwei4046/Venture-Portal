import { describe, expect, it } from 'vitest'
import { richPieces, wrapMark } from './rich'

describe('bold and italic words (2026-10-29)', () => {
  it('reads *bold* and _italic_ as Messenger does', () => {
    expect(richPieces('Sofa *RM2,990* only, _this month_!')).toEqual([
      { text: 'Sofa ' }, { text: 'RM2,990', bold: true }, { text: ' only, ' }, { text: 'this month', italic: true }, { text: '!' },
    ])
    expect(richPieces('*全部* RM2990')).toEqual([{ text: '全部', bold: true }, { text: ' RM2990' }])
  })
  it('leaves links, sums and loose marks alone', () => {
    expect(richPieces('https://waze.com/ul/hw_2838nc1q_x')).toEqual([{ text: 'https://waze.com/ul/hw_2838nc1q_x', href: 'https://waze.com/ul/hw_2838nc1q_x' }])
    expect(richPieces('https://a.my/?q=_b_&c')).toEqual([{ text: 'https://a.my/?q=_b_&c', href: 'https://a.my/?q=_b_&c' }])
    expect(richPieces('2*3*4 = 24')).toEqual([{ text: '2*3*4 = 24' }])
    expect(richPieces('a * b * c')).toEqual([{ text: 'a * b * c' }])
    expect(richPieces('')).toEqual([])
  })
  it('draws web addresses as links, the sentence’s full stop left out (2026-12-14)', () => {
    expect(richPieces('See 👉 https://www.instagram.com/p/DgjySB_kpQU/. Or www.2990.my，谢谢')).toEqual([
      { text: 'See 👉 ' }, { text: 'https://www.instagram.com/p/DgjySB_kpQU/', href: 'https://www.instagram.com/p/DgjySB_kpQU/' },
      { text: '. Or ' }, { text: 'www.2990.my', href: 'https://www.2990.my' }, { text: '，谢谢' },
    ])
    expect(richPieces('*Go https://a.my/x now*')).toEqual([{ text: 'Go ', bold: true }, { text: 'https://a.my/x', bold: true, href: 'https://a.my/x' }, { text: ' now', bold: true }])
    expect(richPieces('javascript:alert(1) me@www.a.my')).toEqual([{ text: 'javascript:alert(1) me@www.a.my' }])
  })
  it('wraps the selection, spaces outside, or puts a pair at the cursor', () => {
    expect(wrapMark('Buy now', 0, 3, '*')).toEqual({ text: '*Buy* now', start: 0, end: 5 })
    expect(wrapMark('Buy now', 3, 7, '_')).toEqual({ text: 'Buy _now_', start: 4, end: 9 })
    expect(wrapMark('Hi ', 3, 3, '*')).toEqual({ text: 'Hi **', start: 4, end: 4 })
    // Again on the same words takes the marks off, picked with them or without.
    expect(wrapMark('*Buy* now', 0, 5, '*')).toEqual({ text: 'Buy now', start: 0, end: 3 })
    expect(wrapMark('*Buy* now', 1, 4, '*').text).toBe('Buy now')
    // Words between two marked ones are not marked themselves.
    expect(wrapMark('*A* or *B*', 4, 6, '*').text).toBe('*A* *or* *B*')
    // Line by line, blank lines left alone.
    expect(wrapMark('One\n\nTwo', 0, 8, '*').text).toBe('*One*\n\n*Two*')
    // Inside Chinese words, a space keeps the mark readable.
    const zh = wrapMark('我们专卖床垫、床架', 4, 6, '*').text
    expect(zh).toBe('我们专卖 *床垫*、床架')
    expect(richPieces(zh)[1]).toEqual({ text: '床垫', bold: true })
  })
})
