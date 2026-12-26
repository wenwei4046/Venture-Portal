'use client'

import { useId, type ReactNode } from 'react'

// What has no photograph is drawn: a sofa from above, the way the POS draws one — every module in its place, a corner turns the
// row — and a mattress from the side, with a ball that stands on a firm one and sinks into a soft one (the prototype's own).

const BACK = 'var(--mv-cloth-back)', ARM = 'var(--mv-cloth-arm)', SEAT = 'var(--mv-cloth)', INK = 'var(--mv-cloth-ink)'

type Shape = [w: number, h: number, kind: '' | 'arm' | 'wide' | 'both' | 'corner' | 'bare' | 'wood', seats?: number]
/** A module's place on the floor, by the ERP's code without its side and its mechanism. */
const SHAPES: Record<string, Shape> = {
  '1A': [60, 70, 'arm'], '1NA': [47, 70, ''], '2A': [120, 70, 'arm', 2], '2NA': [108, 70, '', 2], L: [60, 105, 'arm'], '1B': [60, 70, 'wide'], '2B': [120, 70, 'wide', 2],
  '1S': [60, 70, 'both'], '2S': [120, 70, 'both', 2], '3S': [180, 70, 'both', 3], CNR: [60, 60, 'corner'], '7FT': [175, 70, 'bare', 6], CONSOLE: [28, 70, 'wood'], HEADREST: [50, 26, 'bare'],
}
const codeOf = (m: string) => m.trim().toUpperCase().replace(/\((P|R|L)\)$/, '')
/** Whether a layout can be drawn: every module of it is one the drawing knows. */
export const canDraw = (layout: string): boolean => layout.split(' + ').every(m => !!SHAPES[codeOf(m)])

function Module({ code, side, clip }: { code: string; side: string; clip: string }) {
  const [w, h, kind, seats = 1] = SHAPES[code]
  const thick = kind === 'wide' ? 22 : 11
  const from = side.includes('l') ? thick : 0
  const to = side.includes('r') ? w - thick : w
  const arm = kind === 'wide' ? BACK : ARM
  return (
    <>
      <clipPath id={clip}><rect width={w} height={h} rx="6" /></clipPath>
      <g clipPath={`url(#${clip})`}>
        <rect width={w} height={h} rx="6" fill={kind === 'wood' ? ARM : SEAT} />
        {kind !== 'bare' && kind !== 'wood' ? <rect width={w} height="11" fill={BACK} /> : null}
        {kind === 'corner' ? <rect x={w - 11} width="11" height={h} fill={BACK} /> : null}
        {from ? <rect width={thick} height={h} fill={arm} /> : null}
        {to < w ? <rect x={to} width={thick} height={h} fill={arm} /> : null}
        {Array.from({ length: seats - 1 }, (_, i) => {
          const x = from + ((to - from) / seats) * (i + 1)
          return <path key={i} d={`M${x} ${kind === 'bare' ? 4 : 13}V${h - 4}`} stroke={INK} strokeOpacity=".5" strokeWidth="1.2" strokeDasharray="4 4" />
        })}
      </g>
      <rect width={w} height={h} rx="6" fill="none" stroke={INK} strokeWidth="1.4" />
    </>
  )
}

/** A layout ("1A + 2A + CNR") in a room of `room` by `tall`: drawings beside each other in one room keep their sizes to each other. */
export function SofaPlan({ layout, room, tall, className, label }: { layout: string; room: number; tall: number; className?: string; label?: string }) {
  const id = useId()
  const all = layout.split(' + ').map(codeOf).filter(m => SHAPES[m])
  const kind = (m: string) => SHAPES[m][2]
  const arms = all.filter(m => (kind(m) === 'arm' || kind(m) === 'wide') && m !== 'L').sort((a, b) => SHAPES[b][0] - SHAPES[a][0])
  const ends = all.filter(m => m === 'L')
  const last = ends.pop() ?? (arms.length > 1 ? arms.pop() : undefined)
  const first = arms.shift() ?? ends.pop()
  const row: [string, string][] = [
    ...(first ? [[first, 'l'] as [string, string]] : []), ...all.filter(m => !kind(m) || kind(m) === 'wood').map((m): [string, string] => [m, '']), ...arms.map((m): [string, string] => [m, '']),
    ...all.filter(m => m === 'CNR').map((m): [string, string] => [m, '']), ...(last ? [[last, 'r'] as [string, string]] : []),
    ...all.filter(m => kind(m) === 'both' || kind(m) === 'bare').map((m): [string, string] => [m, 'lr']),
  ]
  let x = 0, y = 0, wide = 0, deep = 0, low = 0, down = false
  const parts: ReactNode[] = row.map(([code, side], i) => {
    const [w, h] = SHAPES[code]
    const drawn = <Module code={code} side={side} clip={`${id}${i}`} />
    if (down) {
      const at = `translate(${x} ${y}) rotate(90)`
      y += w
      deep = Math.max(deep, y)
      low = Math.min(low, x - h)
      return <g key={i} transform={at}>{drawn}</g>
    }
    if (x && side === 'lr') x += 8
    const at = `translate(${x} 0)`
    x += w
    wide = Math.max(wide, x)
    deep = Math.max(deep, h)
    if (code === 'CNR') {
      down = true
      y = h
    }
    return <g key={i} transform={at}>{drawn}</g>
  })
  return (
    <svg className={className} viewBox={`${low + (wide - low - room) / 2} ${(deep - tall) / 2} ${room} ${tall}`} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {parts}
    </svg>
  )
}

export function BedSide({ soft, className }: { soft: boolean; className?: string }) {
  return (
    <svg className={className} viewBox="0 -8 160 96" aria-hidden="true">
      <path d={`${soft ? 'M8 44q0-10 10-10h38c10 0 10 15 24 15s14-15 24-15h38q10 0 10 10' : 'M8 44q0-10 10-10h124q10 0 10 10'}v24q0 10-10 10H18q-10 0-10-10z`} fill={SEAT} stroke={INK} strokeWidth="1.6" />
      <path d="M9 58h142" stroke={ARM} strokeWidth="7" />
      <path d="M9 68h142" stroke={INK} strokeOpacity=".4" strokeWidth="1.2" strokeDasharray="4 4" />
      <circle cx="80" cy={soft ? 33 : 18} r="15" fill="var(--mv-fig)" />
    </svg>
  )
}
