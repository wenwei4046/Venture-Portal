'use client'

import { memo, useCallback, useLayoutEffect, useRef, type CSSProperties, type PointerEvent, type RefObject } from 'react'
import { sheetOf } from '@/lib/marketing/buddy/figure'
import { FOODS, type FoodKind } from '@/lib/marketing/buddy/rules'
import type { Drop } from '@/lib/marketing/home/life'
import { ME } from '@/lib/marketing/home/room'
import { level, type Size } from '@/lib/marketing/home/size'
import { kitShot, petBox, petPic, smallShot } from '@/lib/marketing/home/view'
import type { Loop, View } from './loop'
import s from './home.module.css'

// Who is in the room (Marketing View v2, note 03): each a button — pressed it is patted, dragged it hangs from the hand — with
// its owner's name when it is a colleague's; what they say; the ball, the snacks on the floor, the hearts. Where each stands is
// written by the loop (loop.ts), picture by picture.

const css = (o: Record<string, string | number>) => o as CSSProperties
/** A snack of the row of pictures, `w` px wide. */
export const foodAt = (f: FoodKind, w?: number): CSSProperties => ({ ...(w ? { width: w, height: w } : {}), backgroundPosition: `${((FOODS.indexOf(f) / 6) * 100).toFixed(3)}% 0` })
/** What one unit of the page is on the screen (its text size zooms it). */
export const zoomOf = (el: HTMLElement) => el.getBoundingClientRect().width / el.offsetWidth || 1

export const Crew = memo(function Crew({ view, loop, size, room, nameOf, whose, free }: {
  view: View
  loop: Loop
  size: Size
  /** The room's middle: the zero of every place. */
  room: RefObject<HTMLElement | null>
  nameOf: (kind: View['crew'][number]['kind'], who: string) => string
  whose: (who: string) => string
  /** May be taken by hand. */
  free: boolean
}) {
  const { u } = size
  const refs = useRef(new Map<string, (el: HTMLElement | null) => void>())
  const ref = (id: string) => {
    let f = refs.current.get(id)
    if (!f) refs.current.set(id, f = el => {
      if (!el) return void loop.els.delete(id)
      loop.els.set(id, el)
      loop.place(id, el)
    })
    return f
  }
  // Drawn at once at another size, before the next picture.
  useLayoutEffect(() => loop.draw(), [loop, size, view])

  const hand = useRef<{ id: string; x: number; y: number; bx: number; far: boolean } | null>(null)
  const down = (e: PointerEvent<HTMLElement>, id: string) => {
    const b = loop.life.pets.get(id)
    if (e.button || !b || b.gone) return
    e.stopPropagation()
    e.currentTarget.setPointerCapture?.(e.pointerId)
    hand.current = { id, x: e.clientX, y: e.clientY, bx: b.x, far: false }
  }
  const move = (e: PointerEvent<HTMLElement>) => {
    const h = hand.current
    const b = h && loop.life.pets.get(h.id)
    const box = room.current
    if (!h || !b || !box || !free) return
    const k = zoomOf(e.currentTarget)
    if (!h.far) {
      if (Math.hypot(e.clientX - h.x, e.clientY - h.y) < 6 * k) return
      h.far = true
      loop.life.lift(b)
    }
    loop.life.hang(b, h.bx + (e.clientX - h.x) / k / u, (e.clientY - box.getBoundingClientRect().top) / k)
    loop.go()
    if (loop.life.scene.calm) loop.draw()
  }
  const up = (e: PointerEvent<HTMLElement>, off = false) => {
    const h = hand.current
    const b = h && loop.life.pets.get(h.id)
    hand.current = null
    if (!h || !b) return
    if (h.far) loop.life.drop(b)
    else if (!off) loop.life.pat(b)
    loop.go()
  }

  return (
    <>
      {view.crew.map(b => {
        const theirs = b.who !== ME
        const name = nameOf(b.kind, b.who)
        const says = theirs ? `${name}, ${whose(b.who)}’s` : name
        return (
          <button
            key={b.id} type="button" className={`${s.pet}${b.nap ? ` ${s.nap}` : ''}`} style={css(petBox(b.kind, u))} title={says} aria-label={says} data-pet={b.id} ref={ref(b.id)}
            onPointerDown={e => down(e, b.id)} onPointerMove={move} onPointerUp={up} onPointerCancel={e => up(e, true)}
            onKeyDown={e => {
              if (e.key !== 'Enter' && e.key !== ' ') return
              e.preventDefault()
              const pet = loop.life.pets.get(b.id)
              if (!e.repeat && pet) { loop.life.pat(pet); loop.go() }
            }}
          >
            <i className={s.fig} style={{ ...css(petPic(u)), backgroundImage: `url(${sheetOf(b.kind)})` }} />
            {theirs && !b.inside ? <small>{whose(b.who)}</small> : null}
          </button>
        )
      })}
      {view.ball ? <BallOf loop={loop} u={u} /> : null}
      {view.drops.map(d => <DropOf key={`${d.id}${d.by ?? ''}`} d={d} loop={loop} size={size} />)}
      {view.bits.map(b => <i key={b.id} className={`${s.bit} ${s[b.look]}`} style={css(b.style)}>{b.text}</i>)}
      <div aria-live="polite">
        {view.says.map(x => <Bubble key={x.id} id={x.id} text={x.text} loop={loop} />)}
      </div>
    </>
  )
})

function Bubble({ id, text, loop }: { id: number; text: string; loop: Loop }) {
  const ref = useCallback((el: HTMLElement | null) => {
    if (!el) return void loop.says.delete(id)
    loop.says.set(id, el)
    loop.follow()
  }, [id, loop])
  return <div className={s.say} ref={ref}><p>{text}</p></div>
}

function BallOf({ loop, u }: { loop: Loop; u: number }) {
  const ref = useCallback((el: HTMLElement | null) => { loop.ball = el; loop.drawBall() }, [loop])
  const kick = (vx: number, vy: number, vz: number) => {
    const { life } = loop
    if (life.ball) life.ball.till = life.clock + 16
    life.kick(vx, vy, vz)
    loop.go()
  }
  return (
    <button
      type="button" className={s.ball} style={{ width: 1.44 * u, height: 1.44 * u }} title="Kick" aria-label="Kick the ball" ref={ref}
      onPointerDown={e => {
        e.stopPropagation()
        const box = e.currentTarget.getBoundingClientRect()
        const { life } = loop
        kick((e.clientX > box.left + box.width / 2 ? -1 : 1) * life.between(6, 10), life.between(6, 9), life.between(-3, 3))
      }}
      onKeyDown={e => {
        if (e.key !== 'Enter' && e.key !== ' ') return
        e.preventDefault()
        if (!e.repeat) kick(loop.life.between(-9, 9), 8, 0)
      }}
    >
      <i className={s.sheet} style={css(smallShot(kitShot('toy'), 1.6 * u, 1.6 * u))} />
      <b />
    </button>
  )
}

/** A snack on the floor falls there; at somebody's mouth it goes bite by bite. */
function DropOf({ d, loop, size: z }: { d: Drop; loop: Loop; size: Size }) {
  const w = ((z.u * 1.35) / 0.92) * 0.78
  const ref = useCallback((el: HTMLElement | null) => {
    if (!el) return
    const { calm } = loop.life.scene
    const b = d.by ? loop.life.pets.get(d.by) : null
    if (b) {
      const { x, y } = loop.mouth(b)
      const at = `translate(${(x - w / 2).toFixed(1)}px,${(y - w / 2).toFixed(1)}px)`
      el.style.zIndex = '4100'
      el.style.transform = at
      const when = [0, 0.2, 0.24, 0.5, 0.54, 0.8, 0.85, 1]
      el.animate?.([1, 1, 0.68, 0.68, 0.42, 0.42, 0, 0].map((v, i) => ({ transform: `${at} scale(${v})`, offset: when[i] })), { duration: calm ? 1 : 1800, fill: 'both' })
      return
    }
    const at = `translate(${(d.x * z.u - w / 2).toFixed(1)}px,${(z.yf + d.z * z.K - w * 0.86).toFixed(1)}px)`
    el.style.zIndex = String(level(d.z, z) + 2)
    el.style.transform = at
    if (calm) return
    el.animate?.([
      { transform: `${at} translateY(${(-5 * z.u).toFixed(1)}px)`, easing: 'cubic-bezier(.5, 0, .9, .6)' }, { transform: at, offset: 0.55, easing: 'ease-out' },
      { transform: `${at} translateY(${(-0.7 * z.u).toFixed(1)}px)`, offset: 0.75, easing: 'ease-in' }, { transform: at },
    ], { duration: 620 })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once as it lands, and again only in another room's size
  }, [d.id, d.by, loop, z])
  return <i className={`${s.food} ${s.drop}`} style={foodAt(d.food, w)} ref={ref} data-snack={d.food} />
}
