import { describe, expect, it } from 'vitest'
import { fileLabel, markAt, markBits, marksIn, type WorkMark } from './marks'

// 2026-12-31 — @ in what is written on a task: a person of the team, or a file of the Library.
const MEI: WorkMark = { k: 'person', id: 's1', as: 'Mei' }
const POSTER: WorkMark = { k: 'file', id: 'f1', as: 'Raya poster.jpg' }

describe('@ while one types', () => {
  it('begins at the @, a name of several words too; not in an address, nor behind a name that is whole', () => {
    const at = (text: string, taken: string[] = ['Mei', 'Wei', 'Wei Lun']) => markAt(text, text.length, taken)
    expect(at('Ask @')).toEqual({ from: 4, q: '' })
    expect(at('请@me')).toEqual({ from: 1, q: 'me' })
    expect(at('@Raya po')).toEqual({ from: 0, q: 'Raya po' })
    expect(at('mail me@home')).toBeNull()
    expect(at('@Mei please')).toBeNull()
    expect(at('@ 5 pm')).toBeNull()
    // Wei is whole, but Wei Lun begins so.
    expect(at('@Wei L')).toEqual({ from: 0, q: 'Wei L' })
    expect(at('@Wei la')).toBeNull()
  })
  it('two files of one name are told apart, the same one is the same', () => {
    expect(fileLabel({ id: 'f2', name: 'Raya  poster.jpg' }, [POSTER])).toBe('Raya poster.jpg 2')
    expect(fileLabel({ id: 'f1', name: 'Raya poster.jpg' }, [POSTER])).toBe('Raya poster.jpg')
    expect(fileLabel({ id: 'f3', name: 'a#1 @b.png' }, [])).toBe('a 1 b.png')
  })
})

describe('@ in words that are read', () => {
  it('what is named is told apart, whatever its case; a longer word is none', () => {
    expect(markBits('@mei: @Raya poster.jpg, not @Meiling', [MEI, POSTER])).toEqual([
      { v: '@mei', mark: MEI }, { v: ': ' }, { v: '@Raya poster.jpg', mark: POSTER }, { v: ', not @Meiling' },
    ])
    expect(marksIn('@Mei and @Mei', [MEI, POSTER])).toEqual([MEI])
    expect(markBits('plain', [MEI])).toEqual([{ v: 'plain' }])
  })
})
