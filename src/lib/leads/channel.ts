import type { LeadChannel } from './types'

/** A chat's channel as the screens tell it apart: a comment is Facebook's or Instagram's (mig 20261230020000). */
export type ChannelKey = LeadChannel | 'ig_comment'
export const CHANNEL_KEYS: readonly ChannelKey[] = ['messenger', 'instagram', 'comment', 'ig_comment', 'whatsapp']

export function channelOf(c: { channel: LeadChannel; commentIg?: boolean }): ChannelKey {
  return c.channel === 'comment' && c.commentIg ? 'ig_comment' : c.channel
}

/** A channel as every screen names it, what a list's row has room for, and the two letters of a table. */
export const CHANNEL_LABEL: Readonly<Record<ChannelKey, string>> = { messenger: 'Messenger', instagram: 'Instagram', whatsapp: 'WhatsApp', comment: 'Facebook comment', ig_comment: 'Instagram comment' }
export const CHANNEL_TAG: Readonly<Record<ChannelKey, string>> = { ...CHANNEL_LABEL, comment: 'FB comment', ig_comment: 'IG comment' }
export const CHANNEL_SHORT: Readonly<Record<ChannelKey, string>> = { messenger: 'FB', instagram: 'IG', whatsapp: 'WA', comment: 'FB', ig_comment: 'IG' }

/** The channels a list has, in order, each with its chats. */
export function channelMenu(rows: Array<{ key: ChannelKey; n: number }>): Array<{ key: ChannelKey; n: number }> {
  return CHANNEL_KEYS.map(key => ({ key, n: rows.reduce((sum, r) => sum + (r.key === key ? r.n : 0), 0) })).filter(r => r.n > 0)
}

/** What a chat with no name is called: Meta mostly does not say who wrote a comment. */
export function chatName(c: { name: string; channel: LeadChannel; commentIg?: boolean }, none = 'Customer'): string {
  return c.name || (c.channel === 'comment' ? CHANNEL_LABEL[channelOf(c)] : none)
}
