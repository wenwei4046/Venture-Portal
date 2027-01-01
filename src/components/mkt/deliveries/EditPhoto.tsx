'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useEscape } from '@/components/hrv/overlay'
import { placeBetween, type Place, type Step } from '@/lib/marketing/photo-edit'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import { Focus, keepIn, Layer } from '../frame/Layer'
import s from './edit-photo.module.css'
import { pictureOf, withStep } from './picture'

// A driver's photo, changed by hand before it is put in use (2027-01-01 — Loo: "给 marketing 他们自己手动按 use 之前，他们可以按 edit 那个照片"): what is drawn over is covered with the colours round it —
// an address, a map —, or the photo is cut down to it; turned; each step taken back. The driver's own stays as it is, and can be gone back to.

/** What was done to it and not kept yet. `own`: on the driver's own photo, not on what it was changed to before. */
export interface Draft { own: boolean; steps: readonly Step[] }
type Tool = 'cover' | 'crop'
const TOOLS: readonly { v: Tool; name: string; icon: 'erase' | 'crop'; how: string }[] = [
  { v: 'cover', name: 'Cover', icon: 'erase', how: 'Draw over what to cover' },
  { v: 'crop', name: 'Crop', icon: 'crop', how: 'Draw over what to keep' },
]

/** What is being drawn, over the photo: dark is what goes. */
function shade(g: CanvasRenderingContext2D, [w, h]: readonly [number, number], p: Place, tool: Tool) {
  const box = [p.left, p.top, p.right - p.left, p.bottom - p.top] as const
  g.fillStyle = 'rgb(0 0 0 / .55)'
  g.beginPath()
  if (tool === 'crop') g.rect(0, 0, w, h)
  g.rect(...box)
  g.fill('evenodd')
  g.strokeStyle = 'white'
  g.lineWidth = Math.max(2, Math.max(w, h) / 500)
  g.strokeRect(...box)
}

export default function EditPhoto({ now, own, name, left, onDone, onClose }: {
  /** The photo as it stands, and the driver's own where that is another one. */
  now: string
  own?: string
  name: string
  /** What was left not kept, to go on from. */
  left?: Draft | null
  /** Keeps it — `null`: the driver's own again — and answers why it could not. */
  onDone: (pic: HTMLCanvasElement | null) => Promise<string | null>
  onClose: (left: Draft | null) => void
}) {
  const [{ own: onOwn, steps }, setDraft] = useState<Draft>(left ?? { own: false, steps: [] })
  const [pic, setPic] = useState<HTMLCanvasElement | null>(null)
  const [tool, setTool] = useState<Tool>('cover')
  const [draws, setDraws] = useState<Place | null>(null)
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const view = useRef<HTMLCanvasElement>(null)
  const held = useRef<{ id: number; from: readonly [number, number] } | null>(null)
  /** The photo nothing was done to yet, each of the two once. */
  const plain = useRef(new Map<string, HTMLCanvasElement>())

  const from = onOwn && own ? own : now
  const first = useRef(steps)
  useEffect(() => {
    let here = true
    const was = plain.current.get(from)
    const open = was ? Promise.resolve(was) : fetch(from, { cache: 'no-store' }).then(r => (r.ok ? r.blob() : null)).then(b => b && pictureOf(b)).catch(() => null)
    void open.then(p => {
      if (!here) return
      if (!p) { setWhy('The photo could not be opened'); return }
      plain.current.set(from, p)
      setPic(first.current.reduce(withStep, p))
      first.current = []
    })
    return () => { here = false }
  }, [from])

  useLayoutEffect(() => {
    const c = view.current
    const g = c?.getContext('2d')
    if (!c || !g || !pic) return
    if (c.width !== pic.width || c.height !== pic.height) { c.width = pic.width; c.height = pic.height }
    g.drawImage(pic, 0, 0)
    if (draws) shade(g, [pic.width, pic.height], draws, tool)
  }, [pic, draws, tool])

  const add = (step: Step) => {
    if (!pic || busy) return
    setWhy('')
    setPic(withStep(pic, step))
    setDraft(d => ({ ...d, steps: [...d.steps, step] }))
  }
  const undo = () => {
    const p = plain.current.get(from)
    if (!p || busy || !steps.length) return
    const less = steps.slice(0, -1)
    setWhy('')
    setPic(less.reduce(withStep, p))
    setDraft(d => ({ ...d, steps: less }))
  }
  const changed = steps.length > 0 || (onOwn && !!own)
  const close = useCallback(() => { if (!busy) onClose(changed ? { own: onOwn, steps } : null) }, [busy, changed, onClose, onOwn, steps])
  useEscape(true, close)
  const done = async () => {
    if (!pic || busy) return
    if (!changed) return onClose(null)
    setBusy(true)
    const no = await onDone(steps.length ? pic : null)
    setBusy(false)
    setWhy(no ?? '')
  }

  const at = (e: PointerEvent): readonly [number, number] => {
    const r = view.current!.getBoundingClientRect()
    return [((e.clientX - r.left) / (r.width || 1)) * pic!.width, ((e.clientY - r.top) / (r.height || 1)) * pic!.height]
  }
  const drawn = (e: PointerEvent) => (held.current?.id === e.pointerId && pic ? placeBetween(held.current.from, at(e), [pic.width, pic.height]) : null)
  const hands = {
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      if (!pic || busy || held.current || e.button) return
      e.preventDefault()
      e.currentTarget.setPointerCapture?.(e.pointerId)
      held.current = { id: e.pointerId, from: at(e) }
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => { if (held.current?.id === e.pointerId) setDraws(drawn(e)) },
    onPointerUp: (e: PointerEvent<HTMLDivElement>) => {
      if (held.current?.id !== e.pointerId) return
      const p = drawn(e)
      held.current = null
      setDraws(null)
      if (p) add({ do: tool, at: p })
    },
    onPointerCancel: () => { held.current = null; setDraws(null) },
  }
  const keys = (e: KeyboardEvent<HTMLElement>) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); undo() }
    keepIn(e)
  }

  return (
    <Layer>
      <div ref={box} className={`${f.mv} ${s.edit}`} data-mv="" role="dialog" aria-modal="true" aria-label={`Edit ${name}`} tabIndex={-1} onKeyDown={keys}>
        <header>
          <button type="button" className={s.x} title="Close" aria-label="Close" onClick={close}><Icon name="x" /></button>
          <p role="status">{why || (busy ? 'On its way' : steps.length ? '' : TOOLS.find(t => t.v === tool)!.how)}</p>
          <button type="button" className={s.done} disabled={!pic || busy} onClick={() => void done()}>Done</button>
        </header>
        <div className={s.stage} {...hands}>{pic ? <canvas ref={view} role="img" aria-label={name} /> : why ? null : <i className={s.wait} />}</div>
        <footer>
          {TOOLS.map(t => <button key={t.v} type="button" aria-pressed={tool === t.v} title={t.how} disabled={busy} onClick={() => setTool(t.v)}><Icon name={t.icon} />{t.name}</button>)}
          <button type="button" title="Turn a quarter" disabled={!pic || busy} onClick={() => add({ do: 'turn' })}><Icon name="turn" />Turn</button>
          <button type="button" disabled={!steps.length || busy} onClick={undo}><Icon name="back" />Undo</button>
          {own && !onOwn ? <button type="button" title="As the driver took it" disabled={busy} onClick={() => { setPic(null); setDraft({ own: true, steps: [] }) }}><Icon name="camera" />Original</button> : null}
        </footer>
      </div>
      <Focus box={box} />
    </Layer>
  )
}
