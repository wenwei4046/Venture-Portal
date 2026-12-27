'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Layer } from './Layer'
import s from './frame.module.css'

// What was just done, said at the foot of the window — and, where it can be, taken back: Undo stands six seconds. `foot`:
// higher up, where something of the page stands at its foot (px). `word`: what that button is called where it does something else.
// `stay`: it stands until that button is pressed, or something else is said.

/** No answer came. */
export const UNSAVED = 'It could not be saved. Please try again.'

export function useSay(foot?: number): { say: (text: string, undo?: () => void, word?: string, stay?: boolean) => void; said: ReactNode } {
  const [line, setLine] = useState<{ id: number; text: string; undo?: () => void; word?: string } | null>(null)
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const say = useCallback((text: string, undo?: () => void, word?: string, stay?: boolean) => {
    window.clearTimeout(timer.current)
    setLine(was => ({ id: (was?.id ?? 0) + 1, text, undo, word }))
    // A longer sentence stands longer.
    if (!stay) timer.current = window.setTimeout(() => setLine(null), Math.max(undo ? 6000 : 3200, text.length * 55))
  }, [])
  const said = line ? (
    <Layer>
      <div className={`${s.mv} ${s.said}`} style={foot ? { bottom: `calc(${foot}px + var(--mv-foot, 0px))` } : undefined} data-mv="">
        <div key={line.id} role="status">
          <span>{line.text}</span>
          {line.undo ? (
            <button type="button" onClick={() => { setLine(null); line.undo?.() }}>{line.word ?? 'Undo'}</button>
          ) : null}
        </div>
      </div>
    </Layer>
  ) : null
  return { say, said }
}
