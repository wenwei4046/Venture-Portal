'use client'

import { useEffect, useRef, useState } from 'react'

// A screenshot pasted, a file let go, anywhere on the page: it is the page's. With a window open over it, it is the window's —
// whoever listened last. A field that takes files itself comes first, and a task opened in place, or the window of a comment,
// keeps to itself: what is pasted or let go in there is none of the campaign's.

const ears: symbol[] = []
const apart = (e: Event) => e.target instanceof Element && !!e.target.closest('[data-task], [data-talk-box]')

export function useFiles(take: ((files: File[]) => void) | null): boolean {
  const [over, setOver] = useState(false)
  const to = useRef(take)
  to.current = take
  const on = !!take
  useEffect(() => {
    if (!on) return
    const me = Symbol('files')
    ears.push(me)
    const mine = () => ears[ears.length - 1] === me
    const has = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files')
    const paste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])]
      if (!files.length || e.defaultPrevented || !mine() || apart(e)) return
      // Cells or words copied out of Excel or Word bring a picture of themselves along: in a field they are words.
      if (e.target instanceof Element && e.target.closest('input, textarea') && e.clipboardData?.getData('text/plain')) return
      e.preventDefault()
      to.current?.(files)
    }
    const drag = (e: DragEvent) => {
      if (!has(e)) return
      // The window over it answers: were this one to, the window would take the file for somebody else's (2026-12-27).
      if (!mine()) return setOver(false)
      setOver(!e.defaultPrevented && !apart(e))
      e.preventDefault()
    }
    const away = (e: DragEvent) => { if (!e.relatedTarget) setOver(false) }
    const drop = (e: DragEvent) => {
      setOver(false)
      if (!has(e) || !mine() || e.defaultPrevented) return
      e.preventDefault()
      if (!apart(e)) to.current?.([...(e.dataTransfer?.files ?? [])])
    }
    window.addEventListener('paste', paste)
    window.addEventListener('dragover', drag)
    window.addEventListener('dragleave', away)
    window.addEventListener('drop', drop)
    return () => {
      ears.splice(ears.indexOf(me), 1)
      window.removeEventListener('paste', paste)
      window.removeEventListener('dragover', drag)
      window.removeEventListener('dragleave', away)
      window.removeEventListener('drop', drop)
    }
  }, [on])
  return over && on
}
