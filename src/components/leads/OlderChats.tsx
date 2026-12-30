'use client'

import { useEffect, useRef } from 'react'

/** The end of a list of chats: seen, it brings the older ones; Meta or the line failing, it asks to be pressed. */
export default function OlderChats({ onMore, busy, failed, className, style }: {
  onMore: () => void
  busy: boolean
  failed: string | null
  className?: string
  style?: React.CSSProperties
}) {
  const ref = useRef<HTMLButtonElement>(null)
  const ask = useRef(onMore)
  useEffect(() => { ask.current = onMore })
  useEffect(() => {
    // Watched again after each batch: still in view, it asks for the next.
    if (busy || failed || !ref.current || typeof IntersectionObserver === 'undefined') return
    const seen = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) ask.current() })
    seen.observe(ref.current)
    return () => seen.disconnect()
  }, [busy, failed])
  return (
    <button ref={ref} type="button" className={className} style={style} disabled={busy} onClick={onMore}>
      {busy ? 'Loading…' : failed ? `${failed} Press to try again.` : 'Load older chats'}
    </button>
  )
}
