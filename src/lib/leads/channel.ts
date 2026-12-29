import type { LeadChannel } from './types'

/** A channel as every screen names it, and the two letters a table has room for. */
export const CHANNEL_LABEL: Readonly<Record<LeadChannel, string>> = { messenger: 'Messenger', instagram: 'Instagram', whatsapp: 'WhatsApp', comment: 'Facebook comment' }
export const CHANNEL_SHORT: Readonly<Record<LeadChannel, string>> = { messenger: 'FB', instagram: 'IG', whatsapp: 'WA', comment: 'FB' }

/** What a chat with no name is called: Meta mostly does not say who wrote a comment. */
export function chatName(c: { name: string; channel: LeadChannel }, none = 'Customer'): string {
  return c.name || (c.channel === 'comment' ? CHANNEL_LABEL.comment : none)
}
