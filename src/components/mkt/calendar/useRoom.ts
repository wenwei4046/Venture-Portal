'use client'

import { useLayoutEffect, useState, type RefObject } from 'react'

/** The page's own width and height, in its own measure: the text size chosen makes them smaller. */
export interface Room { w: number; h: number }

/** The room a page has, read before it is first seen and again whenever it changes; null on the server. */
export function useRoom(scroller: RefObject<HTMLElement | null>): Room | null {
  const [room, setRoom] = useState<Room | null>(null)
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    const read = () => {
      const now = { w: el.clientWidth, h: el.clientHeight }
      if (now.w && now.h) setRoom(was => (was && was.w === now.w && was.h === now.h ? was : now))
    }
    read()
    if (typeof ResizeObserver === 'undefined') return
    const eye = new ResizeObserver(read)
    eye.observe(el)
    return () => eye.disconnect()
  }, [scroller])
  return room
}
