import type { DragEvent as Taken } from 'react'

// A press that moves a little is still a press (27 Dec 2026 — the user, of a product's card: "它应该是可以跳进去 … 但是我发现它
// 跳不进去"). What can be dragged is pressed too, and no hand is quite still: four pixels on, the browser calls the press a drag
// and sends no click. So everywhere a card can be taken: let go before it left its own place, it was a press.

/** Let go, it leaves for nowhere and the end comes at once; later than this, it was out of the window. */
const OUT = 250

type Point = Pick<MouseEvent, 'clientX' | 'clientY' | 'ctrlKey' | 'metaKey' | 'shiftKey'>

export const isOn = (b: Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>, x: number, y: number) => x >= b.left && x <= b.right && y >= b.top && y <= b.bottom

/** The click the browser did not send, on what was pressed. */
export function clickOn(el: Element, { clientX, clientY, ctrlKey, metaKey, shiftKey }: Point) {
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, clientX, clientY, ctrlKey, metaKey, shiftKey }))
}

/** For the browser's own drag (`draggable`), asked as it begins: where it never leaves what is taken, the click comes after all.
 * A mouse's: a phone's finger that is held asks for the list (`useMenu`). */
export function pressIfStill(e: Taken<HTMLElement>) {
  const taken = e.target instanceof Element ? e.target.closest('[draggable="true"]') : null
  if (!taken || window.matchMedia?.('(hover: none)').matches) return
  const at: Point = { clientX: e.clientX, clientY: e.clientY, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey }
  const under = document.elementFromPoint?.(at.clientX, at.clientY)
  const pressed = under && taken.contains(under) ? under : taken
  const over = new AbortController()
  const { signal } = over
  let left = false
  let gone = 0
  window.addEventListener('dragover', v => {
    gone = 0
    if (!(v.target instanceof Node && taken.contains(v.target))) left = true
  }, { capture: true, signal })
  window.addEventListener('dragleave', v => { if (!v.relatedTarget) gone = v.timeStamp }, { capture: true, signal })
  // Heard after the page has let go of it.
  window.addEventListener('dragend', v => {
    over.abort()
    if (!left && !(gone && v.timeStamp - gone > OUT)) clickOn(pressed, at)
  }, { signal })
  // Gone from the page while it was held, it says no end: the next press is another one.
  window.addEventListener('pointerdown', () => over.abort(), { capture: true, signal })
}
