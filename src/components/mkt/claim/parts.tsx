import type { CSSProperties } from 'react'
import type { Stand } from '@/lib/marketing/claims'
import { standName } from '@/lib/marketing/claims'
import type { AttachedCo } from '@/lib/payment-requests/model'
import CoMark from '../frame/CoMark'
import { Icon } from '../frame/icons'
import s from './claim.module.css'

// What a line of the list and the window beside it are both made of: who, whose, how it stands.

/** Round, a person: their letter on their own tint. */
export function Who({ name, hue, small }: { name: string; hue: number; small?: boolean }) {
  return <b className={`${s.av}${small ? ` ${s.avSmall}` : ''}`} style={{ '--hue': hue } as CSSProperties} aria-hidden="true">{name.trim().charAt(0).toUpperCase() || '·'}</b>
}
/** Square, a shop: somebody else is paid. */
export const Shop = () => <i className={s.shop} aria-hidden="true"><Icon name="store" /></i>

/** A company's mark, or a dash for no company. */
export function Logo({ co, className = '' }: { co: Pick<AttachedCo, 'code' | 'name'> | null; className?: string }) {
  return co ? <CoMark co={co} className={`${s.logo} ${className}`} /> : <i className={`${s.logo} ${s.logoNone} ${className}`} aria-hidden="true" />
}

/** How it stands: its sign on a disc of its colour, over its list. */
export const Disc = ({ stand }: { stand: Stand }) => <i className={s.disc} data-stand={stand} aria-hidden="true"><Icon name={standName(stand).icon} /></i>
