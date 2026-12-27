'use client'

import { useState } from 'react'
import { onSheets } from './onSheet'
import f from './frame.module.css'

/** No key says Enter: under a finger the keyboard has another word there. */
const bare = () => onSheets() || (typeof window !== 'undefined' && !!window.matchMedia?.('(hover: none)').matches)

/**
 * Enter takes what is typed (the user, 2026-12-27: "自己打字要提示按 Enter"): said at the end of its field, from the first letter
 * on. Pressed, it does the same — under a finger it is the button for it. The keys stay in the field.
 */
export default function EnterKey({ press }: { press: () => void }) {
  const [touch] = useState(bare)
  return <button type="button" tabIndex={-1} className={f.enter} data-touch={touch || undefined} title="Add" onMouseDown={e => e.preventDefault()} onClick={press}>{touch ? 'Add' : 'Enter'}</button>
}
