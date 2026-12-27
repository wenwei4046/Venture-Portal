'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import { useRouter } from 'next/navigation'
import type { SupabaseClient } from '@supabase/supabase-js'
import { newMinutesHref, partName, picksFromRow, type MinPick } from '@/lib/marketing/minutes-doc'
import { formIcon } from '@/lib/marketing/minutes-form'
import { createClient } from '@/lib/supabase/client'
import FormWindow from '../frame/FormWindow'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import Mini from './Mini'
import { closeNewMinutes, useNewMinutes, type NewMinPreset } from './open-new'
import s from './minutes.module.css'

// New Minutes (Marketing View v2, note 09, picture 09a): every template with its format drawn small; one pressed, the minutes open to be
// written — for the task or the campaign they were asked for. Nothing is kept until something is changed on them.

/** So many templates that a search stands over them. */
const MANY = 7

// Read in the browser each time the window opens, what was read before standing in it until then.
let picks: readonly MinPick[] | null = null
let going: Promise<void> | null = null
let missed = false
const ears = new Set<() => void>()
const hear = (e: () => void) => {
  ears.add(e)
  return () => { ears.delete(e) }
}
/** One read at a time. */
export function warmMinutes(): Promise<void> {
  going ??= (async () => (createClient() as unknown as SupabaseClient).rpc('mkt_minutes_picker'))()
    .then(({ data, error }) => {
      missed = !!error
      if (!error) picks = picksFromRow(data)
    }, () => { missed = true })
    .finally(() => {
      going = null
      ears.forEach(e => e())
    })
  return going
}
const state = () => (picks ? picks : missed ? 'missed' : null)

/** Stands in the shell: the window, while somebody asked for it. */
export default function NewMinutes() {
  const preset = useNewMinutes()
  return preset ? <Window preset={preset} /> : null
}

function Window({ preset }: { preset: NewMinPreset }) {
  const router = useRouter()
  const all = useSyncExternalStore(hear, state, () => null)
  const [q, setQ] = useState('')
  useEffect(() => { void warmMinutes() }, [])
  const typed = q.trim().toLowerCase()
  const list = Array.isArray(all) ? all as readonly MinPick[] : []
  const shown = list.filter(p => !typed || [p.name, ...p.parts.map(partName)].join(' ').toLowerCase().includes(typed))
  const start = (p: MinPick) => {
    closeNewMinutes()
    router.push(newMinutesHref(crypto.randomUUID(), p.id, { task: preset.task?.id, campaign: preset.campaign?.id, day: preset.day }))
  }
  return (
    <FormWindow label="New Minutes" className={s.new} onClose={closeNewMinutes}>
      <div className={s.newHead}>
        <h2>New Minutes</h2>
        <button type="button" className={f.round} title="Close" aria-label="Close" onClick={closeNewMinutes}><Icon name="x" /></button>
      </div>
      {preset.task || preset.campaign ? (
        <div className={s.newFor}>
          {preset.task ? <span title="Task"><Icon name="task" /><span>{preset.task.name}</span></span> : null}
          {preset.campaign ? <span title="Campaign"><Icon name="ads" /><span>{preset.campaign.name}</span></span> : null}
        </div>
      ) : null}
      <div className={s.newLine}>
        <span>Template</span>
        {list.length > MANY ? <label className={f.search}><Icon name="find" /><input type="search" placeholder="Search" aria-label="Search templates" value={q} onChange={e => setQ(e.target.value)} /></label> : null}
      </div>
      {shown.length ? (
        <div className={s.tiles}>
          {shown.map((p, i) => (
            <button key={p.id} type="button" className={s.tile} data-first={i ? undefined : ''} onClick={() => start(p)}>
              <span className={s.tileName}><Icon name={formIcon(p.icon, p.name)} /><b title={p.name}>{p.name}</b></span>
              <Mini parts={p.parts} />
            </button>
          ))}
        </div>
      ) : all === null ? <div className={s.tiles} aria-busy="true">{[0, 1, 2].map(i => <span key={i} className={`${s.tile} ${s.tileWait}`} />)}</div>
        : <p className={f.none}>{all === 'missed' ? 'They could not be read. Please open it again.' : typed ? 'No results' : 'No templates'}</p>}
    </FormWindow>
  )
}
