'use client'

import { useCallback, useEffect, useRef, useState, type ComponentProps } from 'react'
import Link from 'next/link'
import { canWarm } from '@/lib/nav-warm'
import { markWarmed } from '@/lib/route-freshen'

// A row of the menu: its page is drawn ahead while the pointer rests on it, and at no other time (speed.md). Next asks for the shape of
// a page first — no read of the database — and then for the page; that first answer is the rest: gone or pressed before it is here,
// nothing more is asked ahead, and the press asks for the page itself. Never two of one page (warmOnIntent, which the portal's menus
// have, cannot be called off once it has begun).

/** A pointer on its way over the menu. */
const REST_MS = 60
/** It has rested: the page is asked for by now, whatever the way to the server. */
const ASKED_MS = 450
/** It stands there and is not looked at: nothing is asked again for it when the page beside it is read again. */
const LEFT_MS = 3000

export default function MenuLink({ href, onClick, ...rest }: Omit<ComponentProps<typeof Link>, 'href' | 'prefetch' | 'onMouseEnter' | 'onMouseLeave' | 'onMouseDown'> & { href: string }) {
  const [near, setNear] = useState(false)
  const timers = useRef<number[]>([])
  /** Since when it was asked for ahead, as it was pressed. */
  const ahead = useRef<number | null>(null)
  const far = useCallback(() => {
    timers.current.forEach(t => window.clearTimeout(t))
    timers.current = []
    setNear(false)
  }, [])
  useEffect(() => () => timers.current.forEach(t => window.clearTimeout(t)), [])
  const come = () => {
    far()
    if (!canWarm(href, window.location.href)) return
    const at = performance.now()
    timers.current = [
      window.setTimeout(() => setNear(true), REST_MS),
      window.setTimeout(() => markWarmed(new URL(href, window.location.href).pathname, at), ASKED_MS),
      window.setTimeout(far, LEFT_MS),
    ]
  }
  const press = () => {
    ahead.current = near ? performance.now() : null
    far()
  }
  /** Once the router is on its way — it is asked how old the page is as it lands, and it is as old as the pointer's rest. */
  const known = (at: number) => window.setTimeout(() => markWarmed(new URL(href, window.location.href).pathname, at))
  return (
    <Link
      {...rest}
      href={href}
      prefetch={near}
      onMouseEnter={come}
      onMouseLeave={far}
      onMouseDown={press}
      onClick={e => {
        onClick?.(e)
        if (ahead.current !== null) known(ahead.current)
        ahead.current = null
      }}
    />
  )
}
