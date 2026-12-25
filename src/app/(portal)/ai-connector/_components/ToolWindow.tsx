'use client'

import { SecLabel } from '@/components/hrv/kit'
import { Drawer } from '@/components/hrv/overlay'
import type { ToolRow } from '@/lib/mcp/tool-list'
import s from './ai-connector.module.css'

/** One tool: what it answers and can be asked with, its pages, and whose AI has it. */
export default function ToolWindow({ tool, nameOf, onClose }: { tool: ToolRow; nameOf: ReadonlyMap<string, string>; onClose: () => void }) {
  return (
    <Drawer open onClose={onClose} width={460} eyebrow={tool.area} title={tool.title} sub={<span className={s.code}>{tool.name}</span>} bodyStyle={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <p className={s.answer}>{tool.about}</p>
      <section>
        <SecLabel>Asked with</SecLabel>
        {tool.asks.length ? (
          <dl className={s.asks}>
            {tool.asks.map(a => (
              <div key={a.name}>
                <dt><span className={s.code}>{a.name}</span>{a.needed ? <span className={s.sub}> · needed</span> : null}</dt>
                <dd className={s.about}>{a.about || '—'}</dd>
              </div>
            ))}
          </dl>
        ) : <p className={s.sub}>Nothing</p>}
      </section>
      {tool.pages.length ? (
        <section>
          <SecLabel>Pages</SecLabel>
          <p className={s.about}>{tool.pages.join(', ')}</p>
        </section>
      ) : null}
      <section>
        <SecLabel>Whose AI has it</SecLabel>
        {tool.who.length ? (
          <ul className={s.who}>
            {tool.who.map(id => {
              const times = tool.asked.find(a => a.person === id)?.times
              return <li key={id}><span>{nameOf.get(id) ?? '—'}</span><span className={s.figure}>{times ? `${times} in 30 days` : '—'}</span></li>
            })}
          </ul>
        ) : <p className={s.sub}>Nobody yet</p>}
      </section>
    </Drawer>
  )
}
