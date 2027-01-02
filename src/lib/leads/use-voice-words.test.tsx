import { act, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useVoiceWords } from './use-voice-words'

let say: (message: { payload?: unknown }) => void
function Screen({ open, read }: { open: string | null; read: (id: string) => void }) { say = useVoiceWords(open, read); return null }
const seen = (state: 'visible' | 'hidden') => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state }); document.dispatchEvent(new Event('visibilitychange')) }
afterEach(() => seen('visible'))

describe('a voice note’s words arrive', () => {
  it('the chat that is open is read again, and no other', () => {
    const read = vi.fn(), { rerender } = render(<Screen open="c1" read={read} />)
    act(() => say({ payload: { chats: ['c2'] } }))
    expect(read).not.toHaveBeenCalled()
    act(() => say({ payload: { chats: ['c2', 'c1'] } }))
    expect(read).toHaveBeenCalledWith('c1')
    rerender(<Screen open={null} read={read} />)
    act(() => say({ payload: { chats: ['c1'] } }))
    expect(read).toHaveBeenCalledTimes(1)
  })
  it('a screen nobody looks at waits until somebody does, for the chat open then', () => {
    const read = vi.fn(), { rerender } = render(<Screen open="c1" read={read} />)
    seen('hidden')
    act(() => say({ payload: { chats: ['c1'] } }))
    expect(read).not.toHaveBeenCalled()
    seen('visible')
    expect(read).toHaveBeenCalledTimes(1)
    seen('hidden')
    act(() => say({ payload: { chats: ['c1'] } }))
    rerender(<Screen open="c9" read={read} />)
    seen('visible')
    expect(read).toHaveBeenCalledTimes(1)
  })
  it('anything else said there is nothing to it', () => {
    const read = vi.fn()
    render(<Screen open="c1" read={read} />)
    for (const payload of [undefined, {}, { chats: 'c1' }, { chats: [1] }]) act(() => say({ payload }))
    expect(read).not.toHaveBeenCalled()
  })
})
