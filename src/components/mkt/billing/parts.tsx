import type { BillStand, BookCo, BookItem } from '@/lib/marketing/bill-book'
import { flowIcon } from '@/lib/marketing/flow-doc'
import CoMark, { CoNamed } from '../frame/CoMark'
import { Icon, type IconName } from '../frame/icons'
import b from './billing.module.css'

/** How money stands: a word and a sign. Marketing submits; Finance bills the company, and only then is there an invoice. */
export const STANDS: Record<BillStand, { name: string; icon: IconName }> = {
  open: { name: 'To submit', icon: 'bill' }, soon: { name: 'Coming', icon: 'cal' }, going: { name: 'Submitting', icon: 'sync' }, sub: { name: 'Submitted', icon: 'glass' }, sent: { name: 'Billed', icon: 'sent' }, paid: { name: 'Paid', icon: 'paid' },
}
/** A product's sign: that of the first workflow in it. */
export const signOf = (items: readonly BookItem[]): IconName => (items[0] ? flowIcon(items[0].icon, items[0].name) : 'pack')
export const Sign = ({ items }: { items: readonly BookItem[] }) => <span className={b.icon} aria-hidden="true"><Icon name={signOf(items)} /></span>
export const Mark = ({ co }: { co: BookCo }) => <CoMark co={co} className={b.logo} />
/** …on its tab, with its name where the mark does not say it. */
export const TabMark = ({ co }: { co: BookCo }) => <CoNamed co={co} look={b.logo} under />
