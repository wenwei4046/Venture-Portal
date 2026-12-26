'use client'

import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Icon } from '../frame/icons'
import f from '../frame/frame.module.css'
import { bitmap } from './pictures'
import s from './home.module.css'

// One's own picture for the frame (Marketing View v2, note 03 — picture 03i): eight colours, three brushes, undo, a new page.
// Closed half-way it is there again the next time one opens it, until it hangs.

export const PAGE = { w: 700, h: 540 } as const
const INKS = ['Black', 'Clay', 'Honey', 'Green', 'Teal', 'Blue', 'Pink', 'White'] as const
const NIBS = [['Thin', 6, 8], ['Medium', 12, 20], ['Thick', 22, 48]] as const
interface Stroke { c: string; w: number; p: [number, number][] }
/** What is on the page: the picture it began from (none: a new page), and each stroke since. */
export interface Sketch { src: string | null; log: Stroke[] }

function stroke(x: CanvasRenderingContext2D, { c, w, p }: Stroke) {
  x.strokeStyle = x.fillStyle = c
  x.lineWidth = w
  x.lineCap = x.lineJoin = 'round'
  x.beginPath()
  if (p.length < 2) {
    x.arc(p[0][0], p[0][1], w / 2, 0, 7)
    return x.fill()
  }
  x.moveTo(...p[0])
  for (let i = 1; i < p.length; i++) x.quadraticCurveTo(p[i - 1][0], p[i - 1][1], (p[i][0] + p[i - 1][0]) / 2, (p[i][1] + p[i - 1][1]) / 2)
  x.lineTo(...p[p.length - 1])
  x.stroke()
}

export default function Pad({ sketch, busy, onHang }: { sketch: Sketch; busy: boolean; onHang: (page: HTMLCanvasElement) => void }) {
  const page = useRef<HTMLCanvasElement>(null)
  const base = useRef<ImageBitmap | null>(null)
  const pen = useRef<Stroke | null>(null)
  const inks = useRef<HTMLDivElement>(null)
  const [ink, setInk] = useState(1)
  const [nib, setNib] = useState(1)
  const [n, setN] = useState(sketch.log.length)
  const [blank, setBlank] = useState(!sketch.src)

  const draw = () => {
    const x = page.current?.getContext('2d')
    if (!x) return
    x.fillStyle = 'white'
    x.fillRect(0, 0, PAGE.w, PAGE.h)
    if (base.current) x.drawImage(base.current, 0, 0, PAGE.w, PAGE.h)
    for (const l of sketch.log) stroke(x, l)
  }
  useEffect(() => {
    let on = true
    draw()
    if (sketch.src) void bitmap(sketch.src).then(b => { if (on && b) { base.current = b; draw() } })
    return () => { on = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as it opens
  }, [])

  const at = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = (page.current as HTMLCanvasElement).getBoundingClientRect()
    return [((e.clientX - r.left) / r.width) * PAGE.w, ((e.clientY - r.top) / r.height) * PAGE.h]
  }
  const down = (e: PointerEvent<HTMLElement>) => {
    if (e.button || busy) return
    e.currentTarget.setPointerCapture?.(e.pointerId)
    const on = inks.current?.children[ink]
    pen.current = { c: on ? getComputedStyle(on).backgroundColor : 'black', w: NIBS[nib][2], p: [at(e)] }
    sketch.log.push(pen.current)
    setN(sketch.log.length)
    draw()
  }
  const move = (e: PointerEvent<HTMLElement>) => {
    if (!pen.current) return
    const all = e.nativeEvent.getCoalescedEvents?.() ?? []
    for (const x of all.length ? all : [e]) pen.current.p.push(at(x))
    draw()
  }
  const up = () => { pen.current = null }
  const undo = () => { sketch.log.pop(); setN(sketch.log.length); draw() }
  const fresh = () => {
    base.current = null
    sketch.src = null
    sketch.log.length = 0
    setN(0)
    setBlank(true)
    draw()
  }
  return (
    <>
      <canvas className={s.paperPad} width={PAGE.w} height={PAGE.h} aria-label="Your picture" ref={page} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
      <div className={s.paints}>
        <div className={s.inks} role="group" aria-label="Colour" ref={inks}>
          {INKS.map((name, i) => <button key={name} type="button" title={name} aria-label={name} aria-pressed={ink === i} style={{ background: `var(--mv-hm-i${i + 1})` }} onClick={() => setInk(i)} />)}
        </div>
        <div className={s.nibs} role="group" aria-label="Brush">
          {NIBS.map(([name, w], i) => <button key={name} type="button" title={name} aria-label={name} aria-pressed={nib === i} onClick={() => setNib(i)}><i style={{ width: w, height: w }} /></button>)}
        </div>
      </div>
      <footer>
        <div>
          <button type="button" className={f.round} title="Undo" aria-label="Undo" disabled={!n || busy} onClick={undo}><Icon name="back" /></button>
          <button type="button" className={f.round} title="New page" aria-label="New page" disabled={(blank && !n) || busy} onClick={fresh}><Icon name="trash" /></button>
        </div>
        <button type="button" className={`${f.btn} ${s.main}`} disabled={busy} onClick={() => { if (page.current) onHang(page.current) }}>{busy ? 'Hanging it up' : 'Hang it up'}</button>
      </footer>
    </>
  )
}
