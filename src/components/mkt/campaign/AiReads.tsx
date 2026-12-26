'use client'

import { useEffect, useRef, useState } from 'react'
import { aiText, type AiRow } from '@/lib/marketing/campaigns'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import s from './campaign.module.css'

// What AI reads (note 10): the campaign's own fields, in plain words, and Copy. Where the page may not copy by itself, the words
// stand selected for the keys.

const SAID = 1800
const KEYS = 6000

export default function AiReads({ rows }: { rows: readonly AiRow[] }) {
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
