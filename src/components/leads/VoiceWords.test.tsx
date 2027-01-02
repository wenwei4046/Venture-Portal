import { act, createEvent, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { heardAt } from '@/lib/leads/voice/correct'
import VoiceFix from './VoiceFix'
import VoiceWords, { type Fix } from './VoiceWords'

const draw = (label: string, words = '') => render(<VoiceWords voice={{ label, words }} />).container
describe('a voice note’s words under it', () => {
  it('a word that was not heard for sure is marked, the rest is plain', () => {
    const c = draw('ok', '我要⟦两个⟧人坐的 sofa')
    expect(c.textContent).toBe('我要两个?人坐的 sofa')
    expect([...c.querySelectorAll('[title="Not heard for sure"]')].map(x => x.textContent)).toEqual(['两个?'])
  })
  it('one that is hard to hear as a whole, one with nothing in it, and one nobody could write down say so', () => {
    expect(draw('unclear', '⟦hm⟧').textContent).toBe('hm?Hard to hear')
    expect(draw('empty').textContent).toBe('Nothing said')
    expect(draw('failed').textContent).toBe('Not written down')
  })
  it('nothing is drawn while it is being written down, nor of one nobody has listened to', () => {
    for (const label of ['wait', 'busy']) expect(draw(label).innerHTML).toBe('')
    expect(render(<VoiceWords voice={null} />).container.innerHTML).toBe('')
  })
})

// ── Put right (the user: "for the 虚线, i want can right click then put correction") ──
const TEXT = 'a Queen ⟦Side⟧ bed, 2A+L'
/** The browser's own two answers, played: between which letters the pointer is, and where a letter stands (ten wide, in one line). */
function pointAt(el: Element, letter: number) {
  const node = el.firstChild as Text
  Object.assign(document, { caretPositionFromPoint: () => ({ offsetNode: node, offset: letter + 1 }) })
  vi.spyOn(Range.prototype, 'getClientRects').mockImplementation(function (this: Range) { const left = this.startOffset * 10; return [{ left, right: left + 9, top: 0, bottom: 10 }] as unknown as DOMRectList })
  return { clientX: letter * 10 + 5, clientY: 5 }
}
afterEach(() => { Object.assign(document, { caretPositionFromPoint: undefined }); window.getSelection()?.removeAllRanges(); vi.restoreAllMocks(); vi.useRealTimers() })
const asked = (onFix: ReturnType<typeof vi.fn>) => onFix.mock.calls.map(([f]) => heardAt((f as Fix).words, (f as Fix).span))

describe('a word pressed to be put right', () => {
  const open = () => { const onFix = vi.fn(); const c = render(<VoiceWords voice={{ label: 'ok', words: TEXT }} onFix={onFix} />).container; return { onFix, piece: (i: number) => c.querySelectorAll('[data-at]')[i] } }
  it('the right button on a doubtful word opens it, and not the browser’s own menu', () => {
    const { onFix, piece } = open(), press = createEvent.contextMenu(piece(1), { clientX: 30, clientY: 40 })
    fireEvent(piece(1), press)
    expect(asked(onFix)).toEqual(['Side'])
    expect(onFix.mock.calls[0][0].at).toEqual({ x: 30, y: 40 })
    expect(press.defaultPrevented).toBe(true)
  })
  it('on a plain word, the word under the pointer', () => {
    const { onFix, piece } = open()
    fireEvent.contextMenu(piece(0), pointAt(piece(0), 3))
    fireEvent.contextMenu(piece(2), pointAt(piece(2), 7))
    expect(asked(onFix)).toEqual(['Queen', '2A+L'])
  })
  it('on a space the browser’s own menu stays', () => {
    const { onFix, piece } = open(), press = createEvent.contextMenu(piece(0), pointAt(piece(0), 1))
    fireEvent(piece(0), press)
    expect(onFix).not.toHaveBeenCalled()
    expect(press.defaultPrevented).toBe(false)
  })
  it('on what was marked with the mouse, all of it', () => {
    const { onFix, piece } = open()
    window.getSelection()!.setBaseAndExtent(piece(0).firstChild!, 2, piece(1).firstChild!, 4)
    fireEvent.contextMenu(piece(1), { clientX: 1, clientY: 1 })
    expect(asked(onFix)).toEqual(['Queen Side'])
  })
  it('on a phone, held for half a second; not where the finger moves on', () => {
    vi.useFakeTimers()
    const { onFix, piece } = open(), finger = { touches: [{ clientX: 5, clientY: 5 }] }
    document.elementFromPoint = () => piece(1)
    fireEvent.touchStart(piece(1), finger); act(() => { vi.advanceTimersByTime(600) })
    expect(asked(onFix)).toEqual(['Side'])
    fireEvent.touchStart(piece(1), finger); fireEvent.touchMove(piece(1), { touches: [{ clientX: 5, clientY: 60 }] }); act(() => { vi.advanceTimersByTime(600) })
    expect(onFix).toHaveBeenCalledTimes(1)
  })
  it('nothing opens for whoever may only look', () => {
    const c = render(<VoiceWords voice={{ label: 'ok', words: TEXT }} />).container, press = createEvent.contextMenu(c.querySelectorAll('[data-at]')[1])
    fireEvent(c.querySelectorAll('[data-at]')[1], press)
    expect(press.defaultPrevented).toBe(false)
  })
})

describe('the small window to put it right', () => {
  const fix: Fix = { words: TEXT, span: { from: TEXT.indexOf('⟦'), to: TEXT.indexOf('⟧') + 1 }, at: { x: 0, y: 0 } }
  const show = (why: string | null = null) => { const onSave = vi.fn(async () => why), onClose = vi.fn(); render(<VoiceFix fix={fix} onSave={onSave} onClose={onClose} />); return { onSave, onClose, box: screen.getByRole('textbox', { name: 'What is said' }) as HTMLInputElement } }
  const save = () => act(async () => { fireEvent.submit(screen.getByRole('button', { name: 'Save' }).closest('form')!) })
  it('has what was heard in it, and keeps the whole text with that one word right', async () => {
    const { onSave, box } = show()
    expect(box.value).toBe('Side')
    fireEvent.change(box, { target: { value: 'size' } })
    await save()
    expect(onSave).toHaveBeenCalledWith('a Queen size bed, 2A+L', '')
  })
  it('saved as it is, the word was right', async () => {
    const { onSave } = show()
    await save()
    expect(onSave).toHaveBeenCalledWith('a Queen Side bed, 2A+L', '')
  })
  const ticked = (value: string) => { const r = show(), tick = screen.getByRole('checkbox', { name: 'Listen for it from now on' }) as HTMLInputElement; fireEvent.change(r.box, { target: { value: 'Meranti' } }); fireEvent.click(tick); fireEvent.change(r.box, { target: { value } }); return { ...r, tick } }
  it('ticked, ElevenLabs is to listen for it', async () => {
    const { onSave } = ticked('Meranti')
    await save()
    expect(onSave).toHaveBeenCalledWith('a Queen Meranti bed, 2A+L', 'Meranti')
  })
  it('not for a figure, though it was ticked before', async () => {
    const { onSave, tick } = ticked('2,990')
    expect([tick.disabled, tick.checked]).toEqual([true, false])
    await save()
    expect(onSave).toHaveBeenLastCalledWith('a Queen 2,990 bed, 2A+L', '')
  })
  it('nothing typed is nothing saved; why not is said, and it can be tried again; Escape closes', async () => {
    const { onSave, onClose, box } = show('Somebody put it right since you opened it.')
    fireEvent.change(box, { target: { value: ' ' } })
    await save()
    expect(onSave).not.toHaveBeenCalled()
    fireEvent.change(box, { target: { value: 'size' } })
    await save()
    expect(screen.getByRole('alert').textContent).toBe('Somebody put it right since you opened it.')
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(false)
    fireEvent.keyDown(box, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
