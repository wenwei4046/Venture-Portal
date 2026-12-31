import { calm } from '@/lib/marketing/motion'

/** What enters also exits (DESIGN.md › Motion): a list or the calendar is off the page at once, and what is seen going is its picture,
 *  which nobody can press or read. `box` holds the shade and the panel. */
export function leave(box: HTMLElement | null) {
  const pick = box?.querySelector<HTMLElement>('[data-pick]')
  if (!pick || calm() || typeof pick.animate !== 'function') return
  for (const el of pick.querySelectorAll<HTMLElement>(':scope > [data-goes]')) {
    const copy = el.cloneNode(true) as HTMLElement
    copy.inert = true
    copy.setAttribute('aria-hidden', 'true')
    copy.removeAttribute('data-goes')
    copy.setAttribute('data-gone', el.dataset.goes ?? '')
    pick.append(copy)
    // Where its list stood.
    const lists = el.querySelectorAll('*')
    copy.querySelectorAll('*').forEach((c, i) => { if (lists[i].scrollTop) c.scrollTop = lists[i].scrollTop })
    copy.addEventListener('animationend', () => copy.remove(), { once: true })
    // An animation that never ran leaves nothing behind either.
    window.setTimeout(() => copy.remove(), 600)
  }
}
