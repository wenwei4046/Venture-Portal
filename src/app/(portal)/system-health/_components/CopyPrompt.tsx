'use client'

import { useState } from 'react'
import { btn } from '@/components/hrv/kit'
import { flash } from '@/components/hrv/toast'
import s from './system-health.module.css'

/** The prompt for a terminal, as the watch wrote it. A browser that will not copy shows it, picked, to be copied by hand. */
export default function CopyPrompt({ prompt, first = false }: {
  prompt: string
  /** The page's one primary button. */
  first?: boolean
}) {
  const [byHand, setByHand] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt)
      flash('Prompt copied')
    } catch {
      setByHand(true)
    }
  }
  return (
    <>
      <button type="button" className={btn(first ? 'primary' : 'outline')} onClick={copy}>Copy prompt</button>
      {byHand ? <textarea className={s.prompt} readOnly autoFocus onFocus={e => e.target.select()} value={prompt} aria-label="Prompt" /> : null}
    </>
  )
}
