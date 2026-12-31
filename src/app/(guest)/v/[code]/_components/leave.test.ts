import { afterEach, describe, expect, it, vi } from 'vitest'
import { leave } from './leave'

const field = () => {
  const box = document.createElement('div')
  box.innerHTML = '<div data-pick><button>Choose</button><div data-goes="shade"></div><div data-goes="panel"><label><input type="checkbox">Sofa</label></div></div>'
  document.body.append(box)
  return box
}
const gone = () => [...document.querySelectorAll('[data-gone]')]
const moves = () => { Element.prototype.animate = vi.fn() as never }

afterEach(() => { document.body.innerHTML = ''; delete (Element.prototype as { animate?: unknown }).animate; vi.unstubAllGlobals(); vi.useRealTimers() })

describe('a list that closes', () => {
  it('is seen going, by nobody pressed or read, and is then off the page', () => {
    vi.useFakeTimers()
    moves()
    leave(field())
    expect(gone().map(x => x.getAttribute('data-gone'))).toEqual(['shade', 'panel'])
    expect(gone().every(x => (x as HTMLElement).inert && x.getAttribute('aria-hidden') === 'true' && !x.hasAttribute('data-goes'))).toBe(true)
    gone()[0].dispatchEvent(new Event('animationend'))
    expect(gone()).toHaveLength(1)
    vi.advanceTimersByTime(600)
    expect(gone()).toHaveLength(0)
  })
  it('goes at once where less movement is asked for', () => {
    moves()
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    window.matchMedia = (() => ({ matches: true })) as never
    leave(field())
    expect(gone()).toHaveLength(0)
  })
})
