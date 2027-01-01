import { describe, expect, it } from 'vitest'
import { insertQuick, quickMatches, type Shortcut } from './quick'

const rows: Shortcut[] = [
  { id: '1', shortcut: '/instal', body: '0% for 12 months.' }, { id: '2', shortcut: '/kl', body: 'Our KL showroom.' }, { id: '3', shortcut: '/info', body: 'Brand info.' },
]

describe('the reply box’s "/"', () => {
  it('matches the word being typed', () => {
    expect(quickMatches('hello', rows)).toBeNull()
    expect(quickMatches('see /', rows)?.matches.map(r => r.id)).toEqual(['3', '1', '2'])
    expect(quickMatches('/k', rows)?.matches.map(r => r.id)).toEqual(['2'])
    expect(quickMatches('a/k', rows)).toBeNull()
  })
  it('swaps the typed word for the text', () => {
    expect(insertQuick('Sure! /ins', '/ins', '0% for 12 months.')).toBe('Sure! 0% for 12 months.')
  })
})
