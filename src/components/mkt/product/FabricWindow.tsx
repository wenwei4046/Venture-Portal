'use client'

import type { Fabrics } from '@/lib/marketing/fabrics'
import type { Brand } from '@/lib/marketing/stories'
import type { Tell } from '../campaign/useTell'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import { MvWindow } from '../frame/Layer'
import { FABRIC_BOOK } from './books'
import FabricFeatures from './FabricFeatures'
import s from './shop.module.css'
import { useKept } from './useKept'

// What each fabric can do (2 Jan 2027): written once of a series, and read by Lead View's AI of every sofa and bed frame that comes in it.
// Kept as it is pressed and typed, as everything on this page.

export default function FabricWindow({ brand, fabrics, can, say, onSaved, onClose }: { brand: Brand; fabrics: Fabrics; can: boolean; say: Tell; onSaved: (w: Fabrics) => void; onClose: () => void }) {
  const { doc, now, dirty, put, flush } = useKept(FABRIC_BOOK[brand.id], fabrics, say, onSaved)
  return (
    <MvWindow label="Fabrics" look={s.cover} onClose={onClose}>
      <div className={s.winHead}>
        <h2><span>Fabrics</span></h2>
        {can ? <button type="button" className={`${f.btn} ${s.coverSave}`} disabled={!dirty} title={!dirty && doc.by ? `Last saved by ${doc.by}` : undefined} onClick={() => void flush()}>{dirty ? 'Save' : <><Icon name="check" />Saved</>}</button> : null}
        <button type="button" className={f.round} title="Close" aria-label="Close" onClick={onClose}><Icon name="x" /></button>
      </div>
      <div className={s.covers}><FabricFeatures series={fabrics.series} book={now} can={can} onPut={(key, to) => put(() => ({ [key]: to }), true)} /></div>
    </MvWindow>
  )
}
