// Lead View › a message with several files (2027-01-02 — the user: "fix the missing photos issue also"). Five photos picked together are ONE
// message in Messenger, and a message here holds one file: the other four were dropped. Each is a row of its own now, called by its message's id
// and its place there ("m_…#2"). Pure.

import { fileNameOf, metaMediaUrl, type MsgInbound, type MsgKind } from '@/lib/messenger/webhook'

/** A file after the first: of which message, whose, and where Meta has it. */
export interface MoreFile { mid: string; in: boolean; body: string; mediaUrl: string }

export const fileMid = (mid: string, place: number) => `${mid}#${place}`
/** The message's own id: Meta knows no other, when one of its files is answered or reacted to. */
export const metaMid = (mid: string) => mid.replace(/#\d+$/, '')

const KIND: Record<string, [MsgKind, string]> = { image: ['image', '[Photo]'], video: ['video', '[Video]'], audio: ['audio', '[Voice message]'], file: ['document', '[File]'] }
/** The files after the first, as Meta's webhook tells them. A sticker comes as two attachments, and is one. */
export function moreIn(files: ReadonlyArray<{ type?: string; payload?: { url?: string; sticker_id?: number } }> | undefined): Array<{ place: number; kind: MsgKind; body: string; mediaUrl: string }> {
  return (files ?? []).flatMap((f, i) => {
    const is = KIND[f.type ?? ''], url = i > 0 && is && !f.payload?.sticker_id ? metaMediaUrl(f.payload?.url) : null
    return url ? [{ place: i + 1, kind: is[0], body: [is[1], f.type === 'file' && fileNameOf(url)].filter(Boolean).join(' '), mediaUrl: url }] : []
  })
}

interface Sent { entry?: Array<{ messaging?: Array<{ message?: { mid?: string; attachments?: Parameters<typeof moreIn>[0] } }> }> }
/**
 * The CRM's customers (2027-01-03 — the user, told that it dropped them too: "can"): each file after the first is a message of its own there, beside
 * the first and at its time, as WhatsApp sends them. Lead View keeps its own through `keepMore`.
 */
export function eachAlone(messages: readonly MsgInbound[], body: unknown): MsgInbound[] {
  const files = new Map(((body as Sent | null)?.entry ?? []).flatMap(e => e?.messaging ?? []).flatMap(e => (e?.message?.mid ? [[e.message.mid, e.message.attachments] as const] : [])))
  return messages.flatMap(m => [m, ...moreIn(files.get(m.externalId)).map((f): MsgInbound => ({
    externalId: fileMid(m.externalId, f.place), pageId: m.pageId, psid: m.psid, name: m.name, kind: f.kind, body: null, mediaUrl: f.mediaUrl, ...(f.kind === 'document' ? { fileName: fileNameOf(f.mediaUrl) } : {}), sentAt: m.sentAt, ad: null,
  }))])
}
