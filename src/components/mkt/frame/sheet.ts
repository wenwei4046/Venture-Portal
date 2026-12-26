'use client'

import { useLayoutEffect, type RefObject } from 'react'

// Lists, panels and small windows are sheets from below where the window is a phone's (note 18): as wide as a page folds at.

/** Asked as one opens; it stays what it opened as. */
export const onSheets = () => typeof window !== 'undefined' && !!window.matchMedia?.('(max-width: 700px)').matches

/** The phone's keys lie over the page: a sheet stands on them while they are up (`--keys`). */
export function useKeyboard(box: RefObject<HTMLElement | null>, on = true) {
  useLayoutEffect(() => {
    const seen = window.visualViewport
    const el = box.current
    if (!on || !el || !seen) return
    // Zoomed in by hand, the page's foot is out of sight too: that is no keyboard.
    const fit = () => el.style.setProperty('--keys', `${seen.scale > 1.01 ? 0 : Math.max(0, Math.round(window.innerHeight - seen.height - seen.offsetTop))}px`)
    fit()
    seen.addEventListener('resize', fit)
    seen.addEventListener('scroll', fit)
    return () => {
      seen.removeEventListener('resize', fit)
      seen.removeEventListener('scroll', fit)
    }
  }, [box, on])
}
