'use client'

import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { editsFromRow, type Edit } from '@/lib/marketing/minutes-changes'
import type { MinPart } from '@/lib/marketing/minutes-doc'
import { stampWords } from '@/lib/marketing/work-list'
import { createClient } from '@/lib/supabase/client'
import { Face } from '../frame/Drop'
import f from '../frame/frame.module.css'
import type { Hands } from './Parts'
import s from './minutes.module.css'

/** When a part was changed, where that was not with the last of them: the clock alone on the same day. */
const itsOwn = (at: string, last: string) => {
  const [[day, time], [lastDay, lastTime]] = [at, last].map(x => stampWords(x).split(', '))
  return day !== lastDay ? `${day}, ${time}` : time !== lastTime ? time : ''
}
/** What was changed on minutes since they were done, the latest first: who, when, which section, the words that went and those that came.
 * Read each time it is opened. */
export default function Changes({ id, parts, hue }: { id: string; parts: readonly MinPart[]; /** The colour of whoever it was. */ hue: (staff: string | null, by: string) => ReturnType<Hands['who']>['hue'] }) {
  const [list, setList] = useState<readonly Edit[] | 'missed' | null>(null)
  useEffect(() => {
    let here = true
    void (async () => (createClient() as unknown as SupabaseClient).rpc('mkt_minutes_changed', { p_id: id }))()
      .then(({ data, error }) => (error ? 'missed' as const : editsFromRow(data, parts)), () => 'missed' as const)
      .then(got => { if (here) setList(got) })
    return () => { here = false }
  }, [id, parts])
  if (!list) return <p className={f.none} aria-busy="true">Reading</p>
  if (list === 'missed' || !list.length) return <p className={f.none}>{list === 'missed' ? 'It could not be read. Please open it again.' : 'Nothing changed'}</p>
  return (
    <ol className={s.edits}>
      {list.map(e => (
        <li key={e.id}>
          <div className={s.editBy}><Face letter={e.by.charAt(0)} hue={hue(e.staff, e.by)} /><b>{e.by}</b><time dateTime={e.at}>{stampWords(e.at)}</time></div>
          <dl>
            {e.parts.map(p => {
              const at = itsOwn(p.at, e.at)
              return (
                <div key={p.id}>
                  <dt>{p.name}{at ? <time dateTime={p.at}>{at}</time> : null}</dt>
                  <dd>
                    {p.lines.map((l, i) => (
                      <p key={i}>{l.says.map((w, n) => (w.is === 'gone' ? <del key={n}>{w.s}</del> : w.is === 'new' ? <ins key={n}>{w.s}</ins> : <span key={n}>{w.s}</span>))}</p>
                    ))}
                  </dd>
                </div>
              )
            })}
          </dl>
        </li>
      ))}
    </ol>
  )
}
