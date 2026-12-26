'use client'

import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react'
import { tidyFileName } from '@/lib/marketing/library'
import type { Shots } from '@/lib/marketing/home/room'
import { reduced } from '@/lib/marketing/motion'
import { Icon } from '../frame/icons'
import f from '../frame/frame.module.css'
import Card from './Card'
import { pictureName, put, takeBack } from './pictures'
import type { Opened, Studio, Why } from './studio'
import s from './home.module.css'

// Upload 3D (Marketing View v2, note 03 — pictures 03c and 03d): a file dropped or chosen, turned by hand in the small studio,
// named, sized, and put in one's room. Eight pictures of it go where Marketing sees them; the file itself stays its owner's.

const TYPE = { glb: 'model/gltf-binary', gltf: 'model/gltf+json', obj: 'model/obj', stl: 'model/stl' } as const
const TAKES = '.glb,.gltf,.obj,.stl'
type Step = { at: 'ask'; why?: string } | { at: 'open' } | { at: 'show'; name: string; size: 0 | 1 | 2; wrong?: string } | { at: 'put'; name: string; size: 0 | 1 | 2 }

export default function Model({ file: first, phone, high, onClose, onPut }: {
  /** Dropped on the room: opened at once. */
  file: File | null
  phone: boolean
  /** How high the page is. */
  high: number
  onClose: () => void
  /** Kept and standing in the room: null, else why not. */
  onPut: (m: { name: string; sheet: string; shots: Shots; file: string }) => Promise<string | null>
}) {
  const [step, setStep] = useState<Step>(first ? { at: 'open' } : { at: 'ask' })
  const pick = useRef<HTMLInputElement>(null)
  const el = useRef<HTMLCanvasElement | null>(null)
  const lab = useRef<Studio | null>(null)
  const it = useRef<{ file: File; open: Opened; tip: number; yaw: number } | null>(null)
  const run = useRef(0)
  const raf = useRef(0)
  const turning = useRef<{ x: number; yaw: number } | null>(null)

  const look = useCallback(() => {
    cancelAnimationFrame(raf.current)
    raf.current = requestAnimationFrame(() => { if (el.current && it.current) lab.current?.look(el.current, it.current.yaw) })
  }, [])
  /** Once around, as it is brought in. */
  const enter = useCallback(() => {
    const m = it.current
    if (!m || !el.current) return
    if (reduced()) return look()
    const from = performance.now()
    const go = (now: number) => {
      if (it.current !== m || turning.current) return
      const k = Math.min(1, (now - from) / 1000)
      m.yaw = -0.5 - 1.7 * (1 - k) ** 3
      if (el.current) lab.current?.look(el.current, m.yaw)
      if (k < 1) raf.current = requestAnimationFrame(go)
    }
    raf.current = requestAnimationFrame(go)
  }, [look])

  const open = useCallback(async (file: File) => {
    const mine = ++run.current
    setStep({ at: 'open' })
    const { Studio: Lab, Refused, WHY, openModel } = await import('./studio')
    try {
      const made = await openModel(file)
      if (run.current !== mine) return
      lab.current ??= await Lab.open()
      if (run.current !== mine) return
      // An STL lies on its back: it was made for a printer.
      const tip = made.kind === 'stl' ? 3 : 0
      lab.current.stand(made.object, tip)
      it.current = { file, open: made, tip, yaw: -0.5 }
      setStep({ at: 'show', name: made.name, size: 1 })
    } catch (e) {
      if (run.current === mine) setStep({ at: 'ask', why: WHY[e instanceof Refused ? e.why : ('kind' satisfies Why)] })
    }
  }, [])
  useEffect(() => {
    if (first) void open(first)
    return () => {
      run.current++
      cancelAnimationFrame(raf.current)
      lab.current?.close()
      lab.current = null
      it.current = null
    }
  }, [first, open])
  const sample = async () => {
    setStep({ at: 'open' })
    try {
      const r = await fetch('/buddies/rocket.glb')
      if (!r.ok) throw new Error()
      await open(new File([await r.blob()], 'Rocket.glb', { type: TYPE.glb }))
    } catch {
      setStep({ at: 'ask', why: 'It could not be loaded. Check the internet, then try again' })
    }
  }
  const canvas = useCallback((c: HTMLCanvasElement | null) => {
    el.current = c
    if (c) enter()
  }, [enter])

  const down = (e: PointerEvent<HTMLElement>) => {
    if (e.button || !it.current) return
    e.currentTarget.setPointerCapture?.(e.pointerId)
    turning.current = { x: e.clientX, yaw: it.current.yaw }
  }
  const move = (e: PointerEvent<HTMLElement>) => {
    if (!turning.current || !it.current || !(e.buttons & 1)) return
    it.current.yaw = turning.current.yaw + (e.clientX - turning.current.x) * 0.011
    look()
  }
  const by = (a: number) => { if (it.current) { turning.current ??= { x: 0, yaw: 0 }; it.current.yaw += a; look() } }
  const tip = () => {
    const m = it.current
    if (!m || !lab.current) return
    m.tip = (m.tip + 1) % 4
    turning.current ??= { x: 0, yaw: 0 }
    lab.current.stand(m.open.object, m.tip)
    look()
  }
  const bring = async () => {
    const m = it.current
    if (step.at !== 'show' || !m || !lab.current) return
    const mine = ++run.current
    const { name, size } = step
    setStep({ at: 'put', name, size })
    // The words first, then the eight pictures.
    await new Promise(done => setTimeout(done, 30))
    const sent: string[] = []
    const wrong = async (why: string) => {
      void (sent.length && takeBack(sent))
      if (run.current === mine) setStep({ at: 'show', name, size, wrong: why })
    }
    try {
      const { sheet, shots } = await lab.current.eight(m.yaw, size)
      const stem = tidyFileName(name).replace(/\.\w+$/, '') || 'model'
      const [pics, own] = await Promise.all([put('space', pictureName(stem, sheet), sheet), put('mine', `${stem}.${m.open.kind}`, m.file, TYPE[m.open.kind])])
      if ('path' in pics) sent.push(pics.path)
      if ('path' in own) sent.push(own.path)
      if ('why' in pics) return await wrong(pics.why)
      if ('why' in own) return await wrong(own.why)
      // Closed meanwhile: not after all.
      if (run.current !== mine) return void takeBack(sent)
      const why = await onPut({ name: name.trim() || 'My model', sheet: pics.path, shots, file: own.path })
      if (why) await wrong(why)
    } catch {
      await wrong('Your model could not be put in your room. Please try again.')
    }
  }

  const shown = step.at === 'show' || step.at === 'put'
  const wide = shown ? Math.min(560, (high - (phone ? 300 : 246)) * 1.357) : 560
  return (
    <Card name="Your 3D model" width={wide} onClose={onClose}>
      <input
        type="file" className={s.hidden} accept={phone ? undefined : TAKES} aria-label="Your 3D model" tabIndex={-1} ref={pick}
        onChange={e => {
          const one = e.target.files?.[0]
          e.target.value = ''
          if (one) void open(one)
        }}
      />
      {step.at === 'ask' ? (
        <div className={s.ask}>
          <Icon name="cube" />
          <b>{step.why ? 'Not this one' : 'Drop it here'}</b>
          <span role={step.why ? 'alert' : undefined}>{step.why ?? 'GLB, GLTF, OBJ or STL'}</span>
          <button type="button" className={`${f.btn} ${s.main}`} onClick={() => pick.current?.click()}>Choose a file</button>
          <button type="button" className={f.btn} onClick={() => void sample()}>Try a sample</button>
        </div>
      ) : null}
      {step.at === 'open' ? <div className={s.ask} role="status"><i className={s.spin} /><b>Opening…</b></div> : null}
      {shown ? (
        <>
          <div className={s.turn}>
            <canvas
              width={760} height={560} aria-label="Your model, drag to turn it" tabIndex={0} ref={canvas} onPointerDown={down} onPointerMove={move}
              onKeyDown={e => { const a = { ArrowLeft: -0.2, ArrowRight: 0.2 }[e.key]; if (a) { e.preventDefault(); by(a) } }}
            />
            <button type="button" className={`${f.btn} ${f.glass}`} disabled={step.at === 'put'} onClick={tip}>Tip over</button>
          </div>
          <div className={s.modRow}>
            <input type="text" className={s.modName} aria-label="Name" maxLength={24} autoComplete="off" value={step.name} disabled={step.at === 'put'} onChange={e => setStep({ ...step, name: e.target.value })} />
            <div className={`${f.seg} ${f.words} ${s.tabs}`} role="group" aria-label="Size">
              {(['Small', 'Medium', 'Large'] as const).map((name, i) => <button key={name} type="button" aria-pressed={step.size === i} disabled={step.at === 'put'} onClick={() => setStep({ ...step, size: i as 0 | 1 | 2 })}>{name}</button>)}
            </div>
          </div>
          {step.at === 'show' && step.wrong ? <p className={s.wrong} role="alert">{step.wrong}</p> : null}
          <footer>
            <button type="button" className={f.btn} disabled={step.at === 'put'} onClick={() => pick.current?.click()}>Another file</button>
            <button type="button" className={`${f.btn} ${s.main}`} disabled={step.at === 'put'} onClick={() => void bring()}>{step.at === 'put' ? 'Putting it in your room' : 'Put in my room'}</button>
          </footer>
        </>
      ) : null}
    </Card>
  )
}
