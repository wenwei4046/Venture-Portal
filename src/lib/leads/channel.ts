import type { LeadChannel } from './types'

/** A channel as every screen names it, and the two letters a table has room for. */
export const CHANNEL_LABEL: Readonly<Record<LeadChannel, string>> = { messenger: 'Messenger', instagram: 'Instagram', whatsapp: 'WhatsApp' }
export const CHANNEL_SHORT: Readonly<Record<LeadChannel, string>> = { messenger: 'FB', instagram: 'IG', whatsapp: 'WA' }
