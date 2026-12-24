import type { MktSub } from '@/lib/marketing/board'
import type { CardHue, CardSign } from '@/lib/marketing/calendar-cards'
import s from './glass.module.css'

// The Calendar's small drawings: InHub's stage signs (js/look.js › ICONS) and its round logo of two letters.

const PATHS: Record<CardSign | 'check' | 'filter' | 'left' | 'right' | 'open' | 'undo', string[]> = {
  list: ['M3 4h10M3 8h10M3 12h6'],
  note: ['M4 2.2h5.4L12.5 5v8.8H4zM9.2 2.4V5.2h3M6.2 8.2h4M6.2 10.8h4'],
  camera: ['M2.5 5.5h2l1-2h5l1 2h2v7h-11z', 'M5.8 9a2.2 2.2 0 104.4 0 2.2 2.2 0 10-4.4 0'],
  scissors: ['M3 4.5a2 2 0 104 0 2 2 0 10-4 0', 'M3 11.5a2 2 0 104 0 2 2 0 10-4 0', 'M6.5 6l7 5M6.5 10l7-5'],
  video: ['M3.6 4.2h5a1.8 1.8 0 011.8 1.8v4a1.8 1.8 0 01-1.8 1.8h-5A1.8 1.8 0 011.8 10V6a1.8 1.8 0 011.8-1.8z', 'M10.4 7.2l3.8-2v5.6l-3.8-2'],
  picture: ['M4.5 2.5h7a2 2 0 012 2v7a2 2 0 01-2 2h-7a2 2 0 01-2-2v-7a2 2 0 012-2z', 'M3 12l3.5-3.5 2.5 2.5 2-2L13 12'],
  upload: ['M8 13V4M4 8l4-4 4 4M3 13h10'],
  flag: ['M4 14V2.6M4 3.2c3-1.6 5 1.6 8.4 0v6c-3.4 1.6-5.4-1.6-8.4 0'],
  check: ['M3 8.6l3.2 3.2L13 4.8'],
  calendar: ['M4.4 3.4h7.2a2 2 0 012 2v6a2 2 0 01-2 2H4.4a2 2 0 01-2-2v-6a2 2 0 012-2z', 'M2.6 6.8h10.8M5.4 1.9v2.6M10.6 1.9v2.6'],
  horn: ['M2.4 6.4v3.2h2.4l6.4 3V3.4l-6.4 3zM5.2 9.8l.8 3.6h1.6l-.6-2.8M13.4 6.6v2.8'],
  report: ['M3 13.2V8.6M8 13.2V3M13 13.2V6.2'],
  repeat: ['M3 7V6.2a2 2 0 012-2h7.4M10.4 2l2.2 2.2-2.2 2.2M13 9v.8a2 2 0 01-2 2H3.6M5.6 14l-2.2-2.2 2.2-2.2'],
  filter: ['M2.5 4.5h11M4.5 8h7M6.5 11.5h3'],
  left: ['M10 3.5L5.5 8l4.5 4.5'],
  right: ['M6 3.5L10.5 8 6 12.5'],
  open: ['M6 3.5L10.5 8 6 12.5'],
  undo: ['M5.6 3L2.8 5.8l2.8 2.8M3 5.8h6.4a3.6 3.6 0 010 7.2H6.2'],
}

export function Sign({ of }: { of: keyof typeof PATHS }) {
  return (
    <svg className={s.sign} viewBox="0 0 16 16" aria-hidden="true">
      {PATHS[of].map(d => <path key={d} d={d} />)}
    </svg>
  )
}

/** A subsidiary as InHub draws a brand without a logo: its first two letters on its own colour, darkened for the white. */
export function SubLogo({ sub }: { sub: MktSub | null }) {
  if (!sub) return null
  return (
    <span className={s.logo} style={{ background: `color-mix(in srgb, ${sub.dot} 62%, black)` }} title={sub.name} aria-hidden="true">
      {(sub.code || sub.name).slice(0, 2).toUpperCase()}
    </span>
  )
}

export const HUE: Record<CardHue, string> = { stage: s.hStage, post: s.hPost, shoot: s.hShoot, meet: s.hMeet, ads: s.hAds }
