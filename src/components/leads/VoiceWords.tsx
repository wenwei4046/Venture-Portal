'use client'

import { useRef, type MouseEvent } from 'react'
import { longPress } from '@/components/mkt/workflows/longPress'
import { between, wordAt, type Span } from '@/lib/leads/voice/correct'
import type { VoiceWords as Voice } from '@/lib/leads/voice/for-ai'
import { piecesOf } from '@/lib/leads/voice/words'
import s from './voice-words.module.css'

/** What is to be put right, and where the window for it opens. */
export interface Fix { words: string; span: Span; at: { x: number; y: number } }

/**
 * What a voice note says, under its player, on the computer and the phone (2027-01-02, mig 20270109100000; the user: "Inbox 语音下面看得到字", "听不清楚就
 * 标出来"). A word not heard for sure has a dotted line under it and a "?". Nothing while it is still being written down.
 *
 * `onFix`: for whoever may put a word right ("for the 虚线, i want can right click then put correction"): the right button on it, on a phone a long
 * press; or some of it marked with the mouse first.
 */
export default function VoiceWords({ voice, onFix }: { voice?: Voice | null; onFix?: (fix: Fix) => void }) {
  const box = useRef<HTMLParagraphElement>(null)
  if (!voice || voice.label === 'wait' || voice.label === 'busy') return null
  const { words } = voice
  const state = voice.label === 'unclear' ? 'Hard to hear' : voice.label === 'empty' ? 'Nothing said' : voice.label === 'failed' ? 'Not written down' : ''
  const open = (target: EventTarget | null, x: number, y: number) => {
    const span = onFix && box.current ? pressed(box.current, words, target, x, y) : null
    if (span) onFix!({ words, span, at: { x, y } })
    return span !== null
  }
  const press = onFix ? { onContextMenu: (e: MouseEvent) => { if (open(e.target, e.clientX, e.clientY)) e.preventDefault() }, ...longPress((x, y) => { open(document.elementFromPoint(x, y), x, y) }) } : {}
  return (
    <div className={s.words}>
      {words ? (
        <p ref={box} className={s.text} data-fix={onFix ? '' : undefined} {...press}>
          {piecesOf(words).map(p => (p.unsure
            ? <span key={p.at} data-at={p.at} className={s.unsure} title={onFix ? 'Not heard for sure. Right-click to correct it' : 'Not heard for sure'}>{p.text}<sup>?</sup></span>
            : <span key={p.at} data-at={p.at}>{p.text}</span>))}
        </p>
      ) : null}
      {state ? <span className={s.state}>{state}</span> : null}
    </div>
  )
}

/** Where a place on the page stands in the stored text. */
function placeOf(box: HTMLElement, node: Node, offset: number): number | null {
  const el = node.nodeType === Node.TEXT_NODE ? node.parentElement?.closest<HTMLElement>('[data-at]') : null
  if (!el || !box.contains(el)) return null
  // The "?" behind a doubtful word is its end.
  return Number(el.dataset.at) + (node === el.firstChild ? offset : (el.firstChild?.textContent ?? '').length)
}
/** The letter under the pointer. The browser says between which two it is. */
function letterUnder(box: HTMLElement, target: EventTarget | null, x: number, y: number): number | null {
  const el = target instanceof Element ? target.closest<HTMLElement>('[data-at]') : null
  if (!el || !box.contains(el)) return null
  if (el.querySelector('sup')) return Number(el.dataset.at)
  const p = document.caretPositionFromPoint?.(x, y), r = p ? null : document.caretRangeFromPoint?.(x, y)
  const node = p?.offsetNode ?? r?.startContainer, offset = p?.offset ?? r?.startOffset ?? 0
  if (!(node instanceof Text) || node.parentElement !== el) return null
  for (const i of [offset, offset - 1]) {
    if (i < 0 || i >= node.length) continue
    const letter = document.createRange()
    letter.setStart(node, i)
    letter.setEnd(node, i + 1)
    for (const b of letter.getClientRects()) if (x >= b.left && x <= b.right && y >= b.top && y <= b.bottom) return Number(el.dataset.at) + i
  }
  return null
}
/** What was pressed: what is marked, where the press was on it; else the word there. */
function pressed(box: HTMLElement, words: string, target: EventTarget | null, x: number, y: number): Span | null {
  const letter = letterUnder(box, target, x, y)
  if (letter === null) return null
  const marked = window.getSelection()
  if (marked?.rangeCount && !marked.isCollapsed) {
    const r = marked.getRangeAt(0), from = placeOf(box, r.startContainer, r.startOffset), to = placeOf(box, r.endContainer, r.endOffset)
    if (from !== null && to !== null && letter >= from && letter < to) return between(words, from, to - 1)
  }
  return wordAt(words, letter)
}
