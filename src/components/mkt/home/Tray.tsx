'use client'

import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { fileRoute } from '@/lib/storage/browser'
import { FLOORS, PIECES, PIECE_KINDS, WALLS, pieceOf, type FloorKey, type PieceKind, type WallKey } from '@/lib/marketing/home/catalogue'
import { modelKey, type HomeModel, type Room } from '@/lib/marketing/home/room'
import { kitShot, modelShot, smallShot } from '@/lib/marketing/home/view'
import { useMenu } from '../frame/Drop'
import { Icon } from '../frame/icons'
import f from '../frame/frame.module.css'
import s from './home.module.css'

// Decorate (Marketing View v2, note 03 — picture 03b): every piece there is, those in the room ticked; one's own 3D models
// first, each with its bin, which asks once more; the walls and the floors. A right click on a model fetches its file again.

/** A second press sooner than this is a double click, or a key held down — no yes. */
const TWICE = 500

type Tab = 'floor' | 'wall' | 'colour'
const TABS: readonly (readonly [Tab, string])[] = [['floor', 'Furniture'], ['wall', 'Wall'], ['colour', 'Colours']]

export default function Tray({ room, models, style, onBring, onWall, onFloor, onUpload, onDelete, onDone }: {
  room: Room
  models: readonly HomeModel[]
  style?: CSSProperties
  onBring: (k: string) => void
  onWall: (w: WallKey) => void
  onFloor: (w: FloorKey) => void
  onUpload: () => void
  onDelete: (id: string) => void
  onDone: () => void
}) {
  const [tab, setTab] = useState<Tab>('floor')
  const [sure, setSure] = useState('')
  const timer = useRef(0)
  const asked = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const kill = (m: HomeModel) => {
    if (sure === m.id && Date.now() - asked.current < TWICE) return
    window.clearTimeout(timer.current)
    if (sure === m.id) { setSure(''); return onDelete(m.id) }
    asked.current = Date.now()
    setSure(m.id)
    timer.current = window.setTimeout(() => setSure(''), 2600)
  }
  const own = useMenu(el => {
    const on = el.closest<HTMLElement>('[data-model]')
    const m = on && models.find(x => x.id === on.dataset.model)
    const { file } = m ?? {}
    if (!on || !m || !file) return null
    const as = `${m.name}${file.slice(file.lastIndexOf('.'))}`
    return { el: on, list: { label: m.name, items: [{ name: 'Download', icon: 'dl', do: () => window.location.assign(fileRoute('marketing', file, as)) }] } }
  })
  const stock = (k: PieceKind) => {
    const on = !!room.has[k]
    return (
      <div key={k} className={`${s.stock}${on ? ` ${s.in}` : ''}`}>
        <button type="button" title={PIECES[k].name} aria-label={PIECES[k].name} aria-pressed={on} onClick={() => onBring(k)}><i className={s.sheet} style={smallShot(kitShot(k), 74, 58) as CSSProperties} /></button>
      </div>
    )
  }
  return (
    <div className={`${s.tray} ${s.glass}`} style={style} role="group" aria-label="Decorate" data-tray="">
      <div className={s.trayTop}>
        <div className={`${f.seg} ${f.words} ${s.tabs}`} role="group" aria-label="What">
          {TABS.map(([v, name]) => <button key={v} type="button" aria-pressed={tab === v} onClick={() => setTab(v)}>{name}</button>)}
        </div>
        <button type="button" className={`${f.btn} ${f.dark}`} onClick={onDone}>Done</button>
      </div>
      {tab === 'colour' ? (
        <div className={s.dyes}>
          <div role="group" aria-label="Wall">
            <span>Wall</span>
            {(Object.keys(WALLS) as WallKey[]).map(k => <button key={k} type="button" title={WALLS[k]} aria-label={WALLS[k]} aria-pressed={room.wall === k} style={{ background: `var(--mv-hm-${k})` }} onClick={() => onWall(k)} />)}
          </div>
          <div role="group" aria-label="Floor">
            <span>Floor</span>
            {(Object.keys(FLOORS) as FloorKey[]).map(k => <button key={k} type="button" className={s[k]} title={FLOORS[k]} aria-label={FLOORS[k]} aria-pressed={room.floor === k} onClick={() => onFloor(k)} />)}
          </div>
        </div>
      ) : (
        <div className={s.tiles} key={tab} {...own}>
          {tab === 'floor' ? <button type="button" className={s.add} onClick={onUpload}><Icon name="cube" /><span>Upload 3D</span></button> : null}
          {tab === 'floor' ? [...models].reverse().map(m => {
            const k = modelKey(m.id)
            const on = !!room.has[k]
            const says = sure === m.id ? `Delete ${m.name}, press again` : `Delete ${m.name}`
            return (
              <div key={m.id} className={`${s.stock}${on ? ` ${s.in}` : ''}`} data-model={m.id}>
                <button type="button" title={m.name} aria-label={m.name} aria-pressed={on} onClick={() => onBring(k)}>
                  <i style={{ ...(smallShot(modelShot(m, undefined), 78, 64) as CSSProperties), backgroundImage: `url("${fileRoute('marketing', m.sheet)}")` }} />
                </button>
                <button type="button" className={`${s.kill}${sure === m.id ? ` ${s.sure}` : ''}`} title={sure === m.id ? 'Press again to delete it' : 'Delete this model'} aria-label={says} onClick={() => kill(m)}><Icon name="trash" /></button>
              </div>
            )
          }) : null}
          {PIECE_KINDS.filter(k => !pieceOf(k)?.out && !!pieceOf(k)?.wall === (tab === 'wall')).map(stock)}
        </div>
      )}
    </div>
  )
}
