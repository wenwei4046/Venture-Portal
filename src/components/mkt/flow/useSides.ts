'use client'

import { useEffect, useRef, useState, type RefObject } from 'react'
import { useEscape } from '@/components/hrv/overlay'

/** On a narrow screen one side of the Builder gives its place to the other: it starts at its top, and the keys go with it — to the way
 * back, or to `home`, what stood under them on the left. The right one is a layer over the left there: Esc and the phone's Back
 * lead `back`. */
export function useSides(root: RefObject<HTMLElement | null>, seeing: boolean, home: string, back: () => void) {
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
  const [alone, setAlone] = useState(false)
  useEffect(() => {
    const left = root.current?.querySelector('section')
    setAlone(seeing && !!left && getComputedStyle(left).display === 'none')
  }, [root, seeing])
  useEscape(alone, back)
}
