'use client'

import { useEffect, useRef, useState } from 'react'
import { aiText, type AiRow } from '@/lib/marketing/campaigns'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import s from './campaign.module.css'

// What AI reads (note 10): the campaign's own fields, in plain words, and Copy. Where the page may not copy by itself, the words
// stand selected for the keys. Over them, whether Lead View's AI may tell customers of it (2027-01-02): off until it is switched on here;
// it says the name, the theme, the products and the days, never what the campaign gives: that is the POS's to say.

const SAID = 1800
const KEYS = 6000

export default function AiReads({ rows, told, onTold }: { rows: readonly AiRow[]; told: boolean; onTold: ((on: boolean) => void) | null }) {
  // Its own while the box is open: the box is drawn as it was opened.
  const [on, setOn] = useState(told)
  const [copied, setCopied] = useState<'' | 'yes' | 'keys'>('')
  const list = useRef<HTMLDListElement>(null)
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const tell = (how: 'yes' | 'keys') => {
    setCopied(how)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setCopied(''), how === 'yes' ? SAID : KEYS)
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(aiText(rows))
      tell('yes')
    } catch {
      if (list.current) getSelection()?.selectAllChildren(list.current)
      tell('keys')
    }
  }
  const mac = typeof navigator !== 'undefined' && /Mac|iP(hone|ad)/.test(navigator.platform)
  return (
    <>
      <div className={s.aiHead}>
        <b>What AI reads</b>
        <button type="button" data-opt="" className={f.btn} onClick={() => void copy()}>
          <Icon name={copied === 'yes' ? 'check' : 'copy'} />{copied === 'yes' ? 'Copied' : copied ? (mac ? '⌘ C' : 'Ctrl C') : 'Copy'}
        </button>
      </div>
      <div className={s.aiTold}>
        <span id="mkt-camp-told">The AI may tell customers</span>
        <button type="button" role="switch" className={s.switch} aria-checked={on} aria-labelledby="mkt-camp-told" disabled={!onTold} onClick={() => { setOn(!on); onTold?.(!on) }} />
      </div>
      <dl className={s.read} ref={list}>
        {rows.map(r => (
          <div key={r.k} className="contents">
            <dt>{r.k}</dt>
            <dd>{r.lines.length ? r.lines.map((x, i) => <span key={i}>{x}</span>) : <span className={s.dash}>–</span>}</dd>
          </div>
        ))}
      </dl>
    </>
  )
}
