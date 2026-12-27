'use client'

import { useEffect, useRef, type RefObject } from 'react'

/** On a narrow screen one side of the Builder gives its place to the other: it starts at its top, and the keys go with it — to the way
 * back, or to `home`, what stood under them on the left. */
export function useSides(root: RefObject<HTMLElement | null>, seeing: boolean, home: string) {
  const was = useRef(seeing)
  useEffect(() => {
    if (was.current === seeing) return
    was.current = seeing
    const gone = root.current?.querySelectorAll('section')[seeing ? 0 : 1]
    if (!gone || getComputedStyle(gone).display !== 'none') return
    const page = gone.closest<HTMLElement>('[data-mv-scroll]')
    if (page) page.scrollTop = 0
    if (document.activeElement !== document.body && !gone.contains(document.activeElement)) return
    root.current?.querySelector<HTMLElement>(seeing ? '[data-back]' : home)?.focus({ preventScroll: true })
  }, [root, seeing, home])
}
