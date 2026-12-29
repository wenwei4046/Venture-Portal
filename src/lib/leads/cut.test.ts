import { describe, expect, it, vi } from 'vitest'
import { cutText } from './cut'
import { commentThreads, igCommentThreads } from './meta-comments'

vi.mock('server-only', () => ({}))

describe('cutText', () => {
  it('never leaves half an emoji', () => {
    expect(cutText('ab😀', 3)).toBe('ab')
    expect(cutText('ab😀', 4)).toBe('ab😀')
    expect(cutText('abcd', 3)).toBe('abc')
  })
  it('holds for a post whose 300th character is one', () => {
    const words = 'x'.repeat(299) + '😀 more', at = '2026-12-29T10:00:00+0000'
    const [fb] = commentThreads([{ id: '1_2', message: words, comments: { data: [{ id: '2_3', created_time: at, message: 'hi' }] } }], '1')
    const [ig] = igCommentThreads([{ id: '9', caption: words, comments: { data: [{ id: '10', timestamp: at, text: 'hi' }] } }])
    expect([fb.post, ig.post]).toEqual(['x'.repeat(299), 'x'.repeat(299)])
  })
})
