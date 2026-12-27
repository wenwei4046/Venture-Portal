'use client'

import { rm } from '@/lib/marketing/bill-book'
import f from '../frame/frame.module.css'
import b from './billing.module.css'

/** Said before a month is submitted that Finance billed of that company by hand already (2026-12-27 — the user: "Submit 前提醒"): it goes only when that was read. */
export default function Already({ says, much, go, close }: { says: string; much: number; go: () => void; close: () => void }) {
  return (
    <div className={b.already}>
      <p>{says.replace(/RM (?=\d)/g, 'RM\u00a0')}</p>
      <div>
        <button type="button" data-opt="" className={f.btn} onClick={close}>Not now</button>
        <button type="button" data-opt="" className={`${f.btn} ${f.dark}`} onClick={go}>Submit {rm(much)}</button>
      </div>
    </div>
  )
}
