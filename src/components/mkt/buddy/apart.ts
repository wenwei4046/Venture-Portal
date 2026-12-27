import { stay, type Call } from '@/lib/marketing/buddy/calls'
import type { ApartEnd } from '@/lib/marketing/buddy/engine'
import { smallOf } from '@/lib/marketing/buddy/figure'
import type { BuddyKind } from '@/lib/marketing/buddy/rules'
import type { Box, Corner } from './corner'

// What a colleague wrote, said where the Working Buddies cannot say it (Marketing View v3, 27 Dec 2026): on the pages whose bottom right
// is something to press down to the last row, nobody would ever come over. So its picture says it on a place of the page where nothing
// is — down the right edge from under the bar, else in the menu's blank — and goes. The moment something to read or press comes to lie
// under it, or a window opens, it is gone, and comes with the same again (engine.ts). Outside React, as the engine is.

const EVERY = 700

/** Puts it there and hands back what takes it away; null: there is no such place now. */
export function apart({ nook, empty }: Pick<Corner, 'nook' | 'empty'>, call: Call, kind: BuddyKind, open: string, end: (how: ApartEnd) => void): (() => void) | null {
  const card = document.createElement('div')
  card.className = 'bd-skin bd-apart'
  card.setAttribute('role', 'status')
  const face = document.createElement('img')
  face.alt = ''
  const said = document.createElement('div')
  const from = document.createElement('small')
  from.textContent = call.from
  const go = document.createElement('button')
  go.type = 'button'
  go.textContent = open
  said.append(from, call.words, go)
  const x = document.createElement('button')
  x.type = 'button'
  x.className = 'bd-shut'
  x.setAttribute('aria-label', 'Close')
  card.append(face, said, x)
  // Measured unseen: beside its picture the words are wide, in the menu they stand under it.
  document.body.append(card)
  let at: Box | null = null
  for (const where of ['edge', 'menu'] as const) {
    card.dataset.at = where
    at = nook(where, { w: card.offsetWidth, h: card.offsetHeight })
    if (at) break
  }
  if (!at) {
    card.remove()
    return null
  }
  const box = at
  face.src = smallOf(kind)
  card.style.left = `${box.left}px`
  card.style.top = `${box.top}px`
  card.classList.add('show')

  const over = new AbortController()
  const shut = () => {
    over.abort()
    clearInterval(eye)
    clearTimeout(read)
    card.remove()
  }
  const done = (how: ApartEnd) => {
    if (over.signal.aborted) return
    shut()
    end(how)
  }
  const look = () => { if (!empty(box)) done('away') }
  const eye = setInterval(look, EVERY)
  // Nobody looked at the page: it was not read.
  const read = setTimeout(() => done(document.hidden ? 'away' : 'read'), stay(call.words))
  const on = { capture: true, passive: true, signal: over.signal }
  card.addEventListener('click', e => done(e.target === x ? 'read' : 'open'), { signal: over.signal })
  window.addEventListener('scroll', look, on)
  // The window changed its size: what stood at its edge does no more.
  window.addEventListener('resize', () => done('away'), on)
  window.addEventListener('pointerup', () => setTimeout(look, 90), on)
  return shut
}
