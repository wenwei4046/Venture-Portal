'use client'

import type { Home, ProductDoc } from '@/lib/marketing/stories'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import AddPhotos from './AddPhotos'
import { Pic } from './parts'
import type { CutOff, Put } from './StoryTab'
import s from './story.module.css'

// Photos out of customers' homes (note 15). *Customer agreed* is asked of each: without it nobody but Marketing sees the home,
// and no AI reads of it. One that came from the POS is agreed while the POS has it.

export default function HomesTab({ d, can, put, cut, onFiles, onLibrary, busy }: { d: ProductDoc; can: boolean; put: Put; cut: CutOff; onFiles: (files: File[]) => void; onLibrary: () => void; busy: boolean }) {
  const set = (id: string, to: Partial<Home>, typed = false) => put(now => ({ homes: now.homes.map(h => (h.id === id ? { ...h, ...to } : h)) }), typed)
  const field = (h: Home, k: 'area' | 'lay' | 'say', name: string, max: number) => (
    <input className={s.in} aria-label={name} placeholder={name} maxLength={max} readOnly={!can} value={h[k]} onChange={e => set(h.id, { [k]: e.target.value }, true)} />
  )
  return (
    <>
      <div className={s.switchRow}>
        <span id="mkt-homes-on">Show to customers</span>
        <button type="button" className={s.switch} role="switch" aria-checked={d.homesOn} aria-labelledby="mkt-homes-on" disabled={!can} onClick={() => put(now => ({ homesOn: !now.homesOn }))} />
      </div>
      {d.homes.map(h => (
        <div key={h.id} className={s.home}>
          <Pic shot={h} className={s.homePic} />
          <div className={s.homeIn}>
            {field(h, 'area', 'Area', 200)}
            {field(h, 'lay', 'Layout', 200)}
            {field(h, 'say', 'Customer’s own words', 1000)}
            <div className={s.homeFoot}>
              <button type="button" className={s.agree} role="checkbox" aria-checked={h.ok} disabled={!can || h.lost} onClick={() => set(h.id, { ok: !h.ok })}><i aria-hidden="true"><Icon name="check" /></i>{h.lost ? 'Taken back in the POS' : 'Customer agreed'}</button>
              {can ? <button type="button" className={`${f.round} ${s.quiet}`} title="Remove" aria-label="Remove this home" onClick={() => cut('The home is removed', now => ({ homes: now.homes.filter(x => x.id !== h.id) }))}><Icon name="trash" /></button> : null}
            </div>
          </div>
        </div>
      ))}
      {can ? <AddPhotos label="photos from customers’ homes" tablets={!d.typed} className={s.homeAdd} busy={busy} onFiles={onFiles} onLibrary={onLibrary}>Photos from customers’ homes</AddPhotos> : d.homes.length ? null : <p className={f.none}>No homes yet</p>}
    </>
  )
}
